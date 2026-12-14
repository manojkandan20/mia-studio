package expo.modules.puppetrenderer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.AudioFormat
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import org.json.JSONObject
import java.io.File
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * "Edit my clips": trims and joins the user's own videos into one MP4 at the chosen
 * aspect ratio, keeps their sound, adds captions per clip, an optional headline and music.
 * Frames are decoded sequentially with MediaCodec (fast even on low-end phones).
 */
class ClipRenderer(private val ctx: Context, json: String, private val progress: (String, Double) -> Unit) {
  @Volatile var cancelled = false

  private class Clip(val src: String, var start: Double, var end: Double, val text: String, val volume: Float)

  private val o = JSONObject(json)
  private val W = o.optInt("width", 720)
  private val H = o.optInt("height", 1280)
  private val fps = o.optInt("fps", 30)
  private val output = o.getString("output")
  private val fit = o.optString("fit", "cover")
  private val title = o.optString("title", "")
  private val subtitles = o.optBoolean("subtitles", true)
  private val mood = o.optString("music", "none")
  private val musicVolume = o.optDouble("musicVolume", 0.6).toFloat().coerceIn(0f, 2f)
  private val accent = try { Color.parseColor(o.optString("accent", "#FFD60A")) } catch (e: Exception) { Color.YELLOW }
  private val clips = o.getJSONArray("clips").let { a ->
    (0 until a.length()).map { i ->
      val c = a.getJSONObject(i)
      Clip(c.getString("path"), c.optDouble("start", 0.0), c.optDouble("end", -1.0), c.optString("text", ""),
        c.optDouble("volume", 1.0).toFloat().coerceIn(0f, 2f))
    }
  }

  private fun extractor(src: String) = MediaExtractor().apply {
    if (src.startsWith("content:")) setDataSource(ctx, Uri.parse(src), null)
    else setDataSource(src.removePrefix("file://"))
  }

  private fun track(ex: MediaExtractor, prefix: String): Int {
    for (i in 0 until ex.trackCount) if (ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME)?.startsWith(prefix) == true) return i
    return -1
  }

  fun run(): String {
    // durations
    for (c in clips) {
      val ex = extractor(c.src)
      try {
        val vt = track(ex, "video/")
        require(vt >= 0) { "One of the clips has no video." }
        val durUs = ex.getTrackFormat(vt).let { if (it.containsKey(MediaFormat.KEY_DURATION)) it.getLong(MediaFormat.KEY_DURATION) else 0L }
        val full = durUs / 1e6
        c.start = c.start.coerceIn(0.0, max(0.0, full - 0.3))
        c.end = if (c.end <= 0 || c.end > full) full else c.end
        if (c.end - c.start < 0.3) c.end = min(full, c.start + 0.3)
      } finally { ex.release() }
    }
    val total = clips.sumOf { it.end - it.start }

    // ---- sound
    progress("voices", 0.0)
    val n = (total * Tts.SR).toInt() + 1
    val mix = FloatArray(n)
    var off = 0
    clips.forEachIndexed { i, c ->
      if (cancelled) throw InterruptedException("cancelled")
      val pcm = decodeAudio(c)
      val len = ((c.end - c.start) * Tts.SR).toInt()
      for (k in 0 until min(len, pcm.size)) if (off + k < n) mix[off + k] += pcm[k] * c.volume
      off += len
      progress("voices", (i + 1.0) / clips.size)
    }
    progress("music", 0.0)
    if (mood != "none" && musicVolume > 0f) {
      val music = Music.render(total, listOf(0.0 to mood))
      for (i in 0 until min(n, music.size)) mix[i] += music[i] * 0.35f * musicVolume
    }
    var peak = 1e-6f; for (v in mix) peak = max(peak, abs(v))
    if (peak > 0.98f) for (i in mix.indices) mix[i] = mix[i] / peak * 0.95f
    val fade = min(n, (0.6 * Tts.SR).toInt()); for (i in 0 until fade) mix[n - 1 - i] *= i / fade.toFloat()

    // ---- pictures
    val enc = Encoder(output, W, H, fps)
    try {
      enc.encodeAudio(mix)
      enc.startVideo(if (W * H >= 1920 * 1080) 10_000_000 else 5_000_000)
      val frame = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(frame)
      val captions = Captions(W, H)
      val totalFrames = (total * fps).roundToInt()
      var written = 0
      var clipStartT = 0.0
      clips.forEach { c ->
        val dur = c.end - c.start
        val count = (dur * fps).roundToInt()
        decodeVideo(c, count) { idx, bmp, rot ->
          if (cancelled) throw InterruptedException("cancelled")
          drawSource(canvas, bmp, rot)
          val lt = idx / fps.toDouble()
          if (subtitles && c.text.isNotBlank()) captions.bold(canvas, c.text, (lt / dur).toFloat(), accent)
          val t = clipStartT + lt
          if (title.isNotBlank() && t < 2.6) captions.headline(canvas, title, accent, min(1f, (t / 0.3).toFloat()) * min(1f, ((2.6 - t) / 0.4).toFloat()))
          val endFade = total - t
          if (endFade < 0.4) canvas.drawColor(Color.argb((255 * (1 - endFade / 0.4)).toInt().coerceIn(0, 255), 0, 0, 0))
          enc.addFrame(frame)
          written++
          if (written % fps == 0) progress("frames", written / totalFrames.toDouble())
        }
        clipStartT += dur
      }
      enc.finish()
    } catch (e: Throwable) {
      enc.abort(); File(output).delete(); throw e
    }
    progress("done", 1.0)
    return output
  }

  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val m = Matrix()

  /** Draws a decoded frame filling the output (cover) or fitted over a blurred copy of itself (fit). */
  private fun drawSource(c: Canvas, bmp: Bitmap, rot: Int) {
    val sw = if (rot % 180 == 0) bmp.width else bmp.height
    val sh = if (rot % 180 == 0) bmp.height else bmp.width
    fun place(scale: Float, alpha: Int) {
      m.reset()
      m.postTranslate(-bmp.width / 2f, -bmp.height / 2f)
      m.postRotate(rot.toFloat())
      m.postScale(scale, scale)
      m.postTranslate(W / 2f, H / 2f)
      paint.alpha = alpha
      c.drawBitmap(bmp, m, paint)
    }
    val cover = max(W / sw.toFloat(), H / sh.toFloat())
    if (fit == "cover") { place(cover, 255); return }
    c.drawColor(Color.BLACK)
    place(cover * 1.1f, 255)                       // background fill...
    c.drawColor(Color.argb(150, 0, 0, 0))          // ...darkened so the real frame stands out
    place(min(W / sw.toFloat(), H / sh.toFloat()), 255)
    paint.alpha = 255
  }

  /** Decodes the video track and calls [onFrame] once for every output frame (latest decoded picture). */
  private fun decodeVideo(c: Clip, count: Int, onFrame: (Int, Bitmap, Int) -> Unit) {
    val ex = extractor(c.src)
    val vt = track(ex, "video/")
    ex.selectTrack(vt)
    val fmt = ex.getTrackFormat(vt)
    val rot = if (fmt.containsKey("rotation-degrees")) fmt.getInteger("rotation-degrees") else 0
    val mime = fmt.getString(MediaFormat.KEY_MIME)!!
    fmt.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
    val dec = MediaCodec.createDecoderByType(mime)
    dec.configure(fmt, null, null, 0)
    dec.start()
    val startUs = (c.start * 1e6).toLong()
    ex.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    val info = MediaCodec.BufferInfo()
    var inputDone = false; var outputDone = false
    var last: Bitmap? = null
    var next = 0   // next output frame index
    try {
      while (!outputDone && next < count) {
        if (cancelled) throw InterruptedException("cancelled")
        if (!inputDone) {
          val ii = dec.dequeueInputBuffer(5_000)
          if (ii >= 0) {
            val buf = dec.getInputBuffer(ii)!!
            val size = ex.readSampleData(buf, 0)
            if (size < 0 || ex.sampleTime > (c.end * 1e6).toLong() + 200_000) {
              dec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone = true
            } else { dec.queueInputBuffer(ii, 0, size, ex.sampleTime, 0); ex.advance() }
          }
        }
        val oi = dec.dequeueOutputBuffer(info, 5_000)
        if (oi >= 0) {
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
          val rel = (info.presentationTimeUs - startUs) / 1e6
          if (info.size > 0 && rel > -1.0 / fps) {
            val img = dec.getOutputImage(oi)
            val bmp = img?.let { toBitmap(it) }
            img?.close()
            dec.releaseOutputBuffer(oi, false)
            if (bmp != null) {
              // emit frames whose time is before this picture using the previous picture
              while (next < count && next / fps.toDouble() < rel) { onFrame(next, last ?: bmp, rot); next++ }
              last?.recycle(); last = bmp
            }
          } else dec.releaseOutputBuffer(oi, false)
        }
      }
      val l = last
      if (l != null) while (next < count) { onFrame(next, l, rot); next++ }
    } finally {
      last?.recycle()
      try { dec.stop() } catch (_: Exception) {}
      dec.release(); ex.release()
    }
  }

  /** YUV_420_888 -> ARGB, downsampled so the picture is not much bigger than the output. */
  private fun toBitmap(img: Image): Bitmap {
    val crop = img.cropRect
    val longSide = max(crop.width(), crop.height()); val target = max(W, H)
    var ss = 1; while (longSide / (ss * 2) >= target) ss *= 2
    val w = crop.width() / ss; val h = crop.height() / ss
    val out = IntArray(w * h)
    val yP = img.planes[0]; val uP = img.planes[1]; val vP = img.planes[2]
    val yb = yP.buffer; val ub = uP.buffer; val vb = vP.buffer
    val yRs = yP.rowStride; val yPs = yP.pixelStride
    val uRs = uP.rowStride; val uPs = uP.pixelStride
    val vRs = vP.rowStride; val vPs = vP.pixelStride
    for (j in 0 until h) {
      val sy = crop.top + j * ss
      val yRow = sy * yRs; val uRow = (sy / 2) * uRs; val vRow = (sy / 2) * vRs
      for (i in 0 until w) {
        val sx = crop.left + i * ss
        val y = 1.164f * ((yb.get(yRow + sx * yPs).toInt() and 255) - 16)
        val u = (ub.get(uRow + (sx / 2) * uPs).toInt() and 255) - 128
        val v = (vb.get(vRow + (sx / 2) * vPs).toInt() and 255) - 128
        val r = (y + 1.596f * v).toInt().coerceIn(0, 255)
        val g = (y - 0.392f * u - 0.813f * v).toInt().coerceIn(0, 255)
        val b = (y + 2.017f * u).toInt().coerceIn(0, 255)
        out[j * w + i] = (255 shl 24) or (r shl 16) or (g shl 8) or b
      }
    }
    return Bitmap.createBitmap(out, w, h, Bitmap.Config.ARGB_8888)
  }

  /** Decodes the clip's sound between start and end to mono 44.1 kHz floats (silence if it has none). */
  private fun decodeAudio(c: Clip): FloatArray {
    val ex = extractor(c.src)
    val at = track(ex, "audio/")
    if (at < 0) { ex.release(); return FloatArray(0) }
    ex.selectTrack(at)
    val fmt = ex.getTrackFormat(at)
    val dec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME)!!)
    dec.configure(fmt, null, null, 0); dec.start()
    val startUs = (c.start * 1e6).toLong(); val endUs = (c.end * 1e6).toLong()
    ex.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
    var rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE); var ch = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    var floatPcm = false
    val out = ArrayList<Float>((((c.end - c.start) * rate).toInt()).coerceAtLeast(16))
    val info = MediaCodec.BufferInfo()
    var inputDone = false; var done = false
    try {
      while (!done) {
        if (cancelled) throw InterruptedException("cancelled")
        if (!inputDone) {
          val ii = dec.dequeueInputBuffer(5_000)
          if (ii >= 0) {
            val buf = dec.getInputBuffer(ii)!!
            val size = ex.readSampleData(buf, 0)
            if (size < 0 || ex.sampleTime > endUs + 100_000) { dec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone = true }
            else { dec.queueInputBuffer(ii, 0, size, ex.sampleTime, 0); ex.advance() }
          }
        }
        val oi = dec.dequeueOutputBuffer(info, 5_000)
        if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val f = dec.outputFormat
          rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE); ch = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          floatPcm = f.containsKey(MediaFormat.KEY_PCM_ENCODING) && f.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
        } else if (oi >= 0) {
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) done = true
          val buf = dec.getOutputBuffer(oi)!!.order(ByteOrder.nativeOrder())
          buf.position(info.offset); buf.limit(info.offset + info.size)
          val frames = if (floatPcm) info.size / (4 * ch) else info.size / (2 * ch)
          val t0 = info.presentationTimeUs
          for (k in 0 until frames) {
            val t = t0 + k * 1_000_000L / rate
            var s = 0f
            for (cc in 0 until ch) s += if (floatPcm) buf.float else buf.short / 32768f
            if (t in startUs until endUs) out.add(s / ch)
          }
          dec.releaseOutputBuffer(oi, false)
        }
      }
    } finally {
      try { dec.stop() } catch (_: Exception) {}
      dec.release(); ex.release()
    }
    return Tts.resample(out.toFloatArray(), rate, Tts.SR)
  }
}
