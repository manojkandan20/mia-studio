package expo.modules.puppetrenderer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import java.io.File
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Turns a VideoSpec into a finished MP4: voices -> timeline -> streamed music/voice mix -> frames.
 * Styles: "cartoon" (optionally a puppet theatre with storyteller hosts) and "faceless".
 * Memory stays flat for long (30 min) videos: voices are kept as 16-bit, music comes from short loops,
 * and the mix is produced chunk by chunk while encoding.
 */
class Renderer(private val ctx: Context, private val spec: VideoSpec, private val progress: (String, Double) -> Unit) {
  @Volatile var cancelled = false

  /** Accepts a plain path, a file:// or content:// URI, or an Android resource name (release-build bundled assets). */
  private fun loadImage(src: String, reqW: Int = 0, reqH: Int = 0): Bitmap? {
    try {
      if (src.startsWith("content:") || src.startsWith("android.resource:")) {
        return ctx.contentResolver.openInputStream(android.net.Uri.parse(src))?.use { BitmapFactory.decodeStream(it) }
      }
      if (src.startsWith("file:///android_asset/")) {
        return ctx.assets.open(src.removePrefix("file:///android_asset/")).use { BitmapFactory.decodeStream(it) }
      }
      val path = if (src.startsWith("file:")) (android.net.Uri.parse(src).path ?: src.removePrefix("file://")) else src
      val opts = BitmapFactory.Options()
      if (reqW > 0 && reqH > 0) {
        opts.inJustDecodeBounds = true; BitmapFactory.decodeFile(path, opts); opts.inJustDecodeBounds = false
        var ss = 1
        while (opts.outWidth / (ss * 2) >= reqW && opts.outHeight / (ss * 2) >= reqH) ss *= 2
        opts.inSampleSize = ss
      }
      BitmapFactory.decodeFile(path, opts)?.let { return it }
      // bare resource name like "assets_characters_mia"
      val name = path.substringAfterLast('/').substringBeforeLast('.')
      for (type in arrayOf("drawable", "raw")) {
        val id = ctx.resources.getIdentifier(name, type, ctx.packageName)
        if (id != 0) ctx.resources.openRawResource(id).use { s -> BitmapFactory.decodeStream(s)?.let { return it } }
      }
    } catch (e: Exception) {
      android.util.Log.w("PuppetRenderer", "loadImage failed for $src", e)
    }
    return null
  }

  /** Loads a picture no bigger than needed for a w x h frame (saves memory on low-end phones). */
  private fun loadScaled(src: String, w: Int, h: Int): Bitmap? {
    val full = loadImage(src, w, h) ?: return null
    val k = max(w / full.width.toFloat(), h / full.height.toFloat()) * 1.25f
    if (k >= 1f) return full
    val out = Bitmap.createScaledBitmap(full, (full.width * k).toInt().coerceAtLeast(1), (full.height * k).toInt().coerceAtLeast(1), true)
    if (out !== full) full.recycle()
    return out
  }

  private class Beat(val scene: Int, val indexInScene: Int, val spec: BeatSpec, val voice: ShortArray, val start: Double, val dur: Double) {
    val voiceSec get() = voice.size / Tts.SR.toDouble()
  }

  private val NAME_COLORS = intArrayOf(Color.rgb(255, 214, 10), Color.rgb(120, 200, 255), Color.rgb(150, 240, 140),
    Color.rgb(255, 150, 200), Color.rgb(255, 170, 90), Color.rgb(200, 160, 255))

  fun run(): String {
    val W = spec.width; val H = spec.height; val fps = spec.fps
    val faceless = spec.style == "faceless"
    val theatre = !faceless && spec.theatre
    val boldCaptions = faceless || spec.captionStyle == "bold"
    val cache = File(ctx.cacheDir, "puppet").apply { mkdirs() }
    val charIndex = spec.chars.withIndex().associate { it.value.id to it.index }
    val hosts = if (theatre) spec.hosts.filter { it in charIndex }.take(2) else emptyList()

    // ---- 1. voices (kept as 16-bit to halve memory)
    progress("voices", 0.0)
    val tts = Tts(ctx, spec.language)
    val beats = ArrayList<Beat>()
    val flat = spec.scenes.withIndex().flatMap { (si, sc) -> sc.beats.withIndex().map { (bi, b) -> Triple(si, bi, b) } }
    var t = 0.0
    var voicePeak = 1e-4f
    try {
      flat.forEachIndexed { k, (si, bi, b) ->
        if (cancelled) throw InterruptedException("cancelled")
        val v = spec.chars.firstOrNull { it.id == b.speaker }?.voice ?: spec.narrator
        val pcm = tts.synth(b.text, v, cache, "b$k")
        for (x in pcm) voicePeak = max(voicePeak, abs(x))
        val voice = ShortArray(pcm.size) { (pcm[it].coerceIn(-1f, 1f) * 32767).toInt().toShort() }
        var lead = if (faceless) 0.12 else 0.35
        if (k == 0 && !faceless) lead += 2.2                    // opening title
        if (bi == 0 && spec.scenes[si].title != null && k != 0 && !faceless) lead += 1.6
        val actionTime = if (!faceless && b.actions.values.any { it == "walk_in" || it == "walk_out" || it == "fall" }) 2.4 else 0.0
        val tail = if (faceless) 0.25 else 0.45
        var dur = max(lead + voice.size / Tts.SR.toDouble() + tail, max(if (faceless) 1.2 else 2.2, lead + actionTime))
        if (k == flat.size - 1) dur += if (faceless) 1.0 else 2.0
        beats.add(Beat(si, bi, b, voice, t + lead, dur))
        t += dur
        progress("voices", (k + 1.0) / flat.size)
      }
    } finally { tts.shutdown() }
    if (beats.isEmpty()) throw IllegalArgumentException("The story has no lines.")
    val total = t
    val beatStarts = DoubleArray(beats.size); var acc = 0.0
    beats.forEachIndexed { i, b -> beatStarts[i] = acc; acc += b.dur }
    val sceneStart = DoubleArray(spec.scenes.size) { si -> beatStarts[beats.indexOfFirst { it.scene == si }.coerceAtLeast(0)] }

    // ---- 2. soundtrack, streamed: voice + looped music ducked under speech
    progress("music", 0.0)
    val loop = Music.loop(spec.musicMood)
    val n = (total * Tts.SR).toInt() + 1
    val voiceGain = 0.92f / voicePeak / 32767f
    val fadeLen = min(n, (0.8 * Tts.SR).toInt())
    var env = 0f; var duck = 0.22f * spec.musicVolume
    var firstBeat = 0
    val enc = Encoder(spec.output, W, H, fps)
    try {
      enc.encodeAudioStream(n) { start, out, len ->
        java.util.Arrays.fill(out, 0, len, 0f)
        while (firstBeat < beats.size && ((beats[firstBeat].start * Tts.SR).toInt() + beats[firstBeat].voice.size) < start) firstBeat++
        var bi = firstBeat
        while (bi < beats.size) {
          val b = beats[bi]; val s0 = (b.start * Tts.SR).toInt()
          if (s0 >= start + len) break
          val from = max(start, s0); val to = min(start + len, s0 + b.voice.size)
          for (i in from until to) out[i - start] += b.voice[i - s0] * voiceGain
          bi++
        }
        for (i in 0 until len) {
          val v = out[i]
          env = max(abs(v), env * 0.9995f)
          val target = (if (env > 0.03f) 0.09f else 0.22f) * spec.musicVolume
          duck += (target - duck) * 0.0004f
          var mix = v + loop[(start + i) % loop.size] * duck
          val left = n - 1 - (start + i)
          if (left < fadeLen) mix *= left / fadeLen.toFloat()
          out[i] = mix
        }
      }

      // ---- 3. pictures
      progress("frames", 0.0)
      val stage = Stage(W, H)
      val portrait = H > W
      val sprites = if (faceless) emptyList() else spec.chars.map { ch ->
        val critter = { Imaging.drawCritter(ch.builtin ?: "bear", ch.color, File(cache, "critter_${ch.id}.png").path) }
        val bmp = ch.image?.let { loadScaled(it, W, H) } ?: BitmapFactory.decodeFile(critter())
        if (bmp == null) android.util.Log.w("PuppetRenderer", "could not load picture for ${ch.id}: ${ch.image}")
        bmp ?: Bitmap.createBitmap(10, 10, Bitmap.Config.ARGB_8888)
      }
      val bgCache = HashMap<Int, Bitmap>()
      val frame = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(frame)
      // who acts in each scene (hosts stand apart, in front of the stage)
      val cast = spec.scenes.map { sc ->
        val ids = LinkedHashSet<String>()
        sc.beats.forEach { b -> if (b.speaker in charIndex) ids.add(b.speaker); b.actions.keys.filter { it in charIndex }.forEach { ids.add(it) } }
        ids.removeAll(hosts.toSet())
        if (ids.isEmpty() && hosts.isEmpty()) spec.chars.map { it.id } else ids.toList()
      }
      // long videos: a little lower bitrate keeps files a sensible size
      val pixels = W * H
      val bitrate = when {
        total > 600 -> if (pixels >= 1920 * 1080) 5_000_000 else 2_500_000
        else -> if (pixels >= 1920 * 1080) 8_000_000 else 4_500_000
      }
      enc.startVideo(bitrate)
      val frames = (total * fps).toInt()
      var bi = 0
      val captions = Captions(W, H)
      val facelessStage = Faceless(W, H)
      var curPic: Bitmap? = null; var prevPic: Bitmap? = null; var picIndex = -1
      for (f in 0 until frames) {
        if (cancelled) throw InterruptedException("cancelled")
        val tm = f / fps.toDouble()
        while (bi < beats.size - 1 && tm >= beatStarts[bi + 1]) bi++
        val beat = beats[bi]; val sc = spec.scenes[beat.scene]
        val lt = (tm - beatStarts[bi]).toFloat()
        val speaking = tm >= beat.start && tm <= beat.start + beat.voiceSec
        val spoken = ((tm - beat.start) / max(0.3, beat.voiceSec)).toFloat()
        if (faceless) {
          if (picIndex != bi) { prevPic?.recycle(); prevPic = curPic; curPic = beat.spec.image?.let { loadScaled(it, W, H) }; picIndex = bi }
          facelessStage.draw(canvas, curPic, prevPic, bi, lt, beat.dur.toFloat(), tm.toFloat())
          stage.effect(canvas, beat.spec.effect, lt)
          if (spec.subtitles && tm >= beat.start - 0.05) captions.bold(canvas, beat.spec.text, spoken, spec.accent)
          if (tm < 2.6) captions.headline(canvas, spec.title, spec.accent, min(1f, (tm / 0.3).toFloat()) * min(1f, ((2.6 - tm) / 0.4).toFloat()))
          val endFade = total - tm
          if (endFade < 0.5) canvas.drawColor(Color.argb((255 * (1 - endFade / 0.5)).toInt().coerceIn(0, 255), 0, 0, 0))
          enc.addFrame(frame)
          if (f % fps == 0) progress("frames", f / frames.toDouble())
          continue
        }
        if (bgCache.size > 3 && !bgCache.containsKey(beat.scene)) { bgCache.values.forEach { it.recycle() }; bgCache.clear() }
        val bg = bgCache.getOrPut(beat.scene) { stage.background(sc.background, sc.bgImage) }
        if (theatre) stage.theatreBack(canvas, bg, sc.background, tm.toFloat())
        else { canvas.drawBitmap(bg, 0f, 0f, null); stage.liveLayer(canvas, sc.background, tm.toFloat()) }

        fun actionFor(id: String): String? {
          var action = beat.spec.actions[id]
          if (action == null) {   // carry over "gone" / "asleep" states from earlier beats in this scene
            for (k in bi - 1 downTo 0) {
              if (beats[k].scene != beat.scene) break
              val a = beats[k].spec.actions[id] ?: continue
              action = when (a) { "walk_out", "hidden", "offstage" -> "hidden"; "sleep" -> "sleep"; else -> "idle" }; break
            }
          }
          return action
        }

        // story characters (on the puppet stage, or on the full scene)
        val ids = cast[beat.scene]
        if (theatre) { canvas.save(); canvas.clipRect(stage.stageRect) }
        ids.forEachIndexed { slot, id ->
          val ci = charIndex[id] ?: return@forEachIndexed
          val ch = spec.chars[ci]
          val (x, h, ground) = if (theatre) {
            val r = stage.stageRect
            Triple(r.left + r.width() * (slot + 1f) / (ids.size + 1f),
              r.height() * (if (portrait) 0.62f else 0.66f) * ch.scale * (if (ids.size >= 4) 0.85f else 1f),
              stage.stageGround)
          } else Triple(W * (slot + 1f) / (ids.size + 1f),
            H * (if (portrait) 0.40f else 0.55f) * ch.scale * (if (ids.size >= 4) 0.85f else 1f), stage.ground)
          val pose = stage.pose(actionFor(id) ?: "idle", lt, beat.dur.toFloat(), tm.toFloat(), speaking && beat.spec.speaker == id, h, slot < ids.size / 2f, ci * 0.7f)
          stage.drawCharacter(canvas, sprites[ci], x, h, pose, ground, shadow = !theatre)
        }
        if (theatre) { canvas.restore(); stage.effect(canvas, beat.spec.effect, lt); stage.theatreFront(canvas, tm.toFloat()) }
        else stage.effect(canvas, beat.spec.effect, lt)

        // storyteller hosts, in front of the stage, always present
        hosts.forEachIndexed { i, id ->
          val ci = charIndex[id] ?: return@forEachIndexed
          val (x, h, ground) = stage.hostSpot(i)
          var a = actionFor(id) ?: "idle"
          if (a in listOf("walk_in", "walk_out", "hidden", "offstage", "run", "fall")) a = "idle"
          val pose = stage.pose(a, lt, beat.dur.toFloat(), tm.toFloat(), speaking && beat.spec.speaker == id, h, i == 0, ci * 0.9f + 0.4f)
          stage.drawCharacter(canvas, sprites[ci], x, h, pose.copy(rot = pose.rot + if (i == 0) 2f else -2f), ground, shadow = false)
        }
        if (theatre && hosts.isNotEmpty()) stage.boothFront(canvas)

        // texts
        if (spec.subtitles && boldCaptions && tm >= beat.start - 0.05) {
          captions.bold(canvas, beat.spec.text, spoken, spec.accent, if (theatre) (if (portrait) 0.56f else 0.74f) else (if (portrait) 0.66f else 0.80f))
        } else if (spec.subtitles && tm >= beat.start - 0.1) {
          val sp = spec.chars.firstOrNull { it.id == beat.spec.speaker }
          val col = sp?.let { NAME_COLORS[(charIndex[it.id] ?: 0) % NAME_COLORS.size] } ?: Color.WHITE
          val fadeIn = ((tm - beat.start + 0.1) / 0.25).toFloat()
          stage.caption(canvas, sp?.name, beat.spec.text, col, min(fadeIn, 1f))
        }
        if (tm < 3.0) stage.title(canvas, spec.title, H * (if (portrait) 0.10f else 0.12f), if (portrait) 96f else 84f, Color.rgb(255, 214, 10), min(1f, (tm / 0.5).toFloat()) * min(1f, ((3.0 - tm) / 0.5).toFloat()))
        if (beat.indexInScene == 0 && sc.title != null && bi != 0 && lt < 2.2f)
          stage.title(canvas, sc.title, H * (if (portrait) 0.10f else 0.12f), 78f, Color.WHITE, min(1f, lt / 0.4f) * min(1f, (2.2f - lt) / 0.4f))
        // fade from/to black at scene changes and at the ends
        val nextScene = beats.indexOfFirst { it.scene == beat.scene + 1 }
        val edge = min(min(tm - sceneStart[beat.scene], total - tm), (if (nextScene >= 0) beatStarts[nextScene] else total) - tm)
        if (edge < 0.35) canvas.drawColor(Color.argb((255 * (1 - edge / 0.35)).toInt().coerceIn(0, 255), 0, 0, 0))
        enc.addFrame(frame)
        if (f % fps == 0) progress("frames", f / frames.toDouble())
      }
      enc.finish()
    } catch (e: Throwable) {
      enc.abort(); File(spec.output).delete(); throw e
    }
    progress("done", 1.0)
    return spec.output
  }
}
