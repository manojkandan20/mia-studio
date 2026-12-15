package expo.modules.puppetrenderer

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import java.io.File
import java.io.FileOutputStream
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

object Imaging {
  fun savePng(bmp: Bitmap, path: String) {
    File(path).parentFile?.mkdirs()
    FileOutputStream(path).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
  }

  /**
   * Cuts a character out of a picture. Uses a colour flood-fill from the border, but only when the
   * border is one plain colour and the result is a whole character; otherwise the picture becomes a
   * framed "photo puppet", so a character is never shown torn or half invisible.
   */
  fun removeBackground(inPath: String, outPath: String, tolerance: Int = 42): String {
    val opts = BitmapFactory.Options().apply { inMutable = true }
    var src = BitmapFactory.decodeFile(inPath, opts) ?: throw IllegalArgumentException("Cannot read image")
    val maxSide = 1400
    if (max(src.width, src.height) > maxSide) {
      val k = maxSide / max(src.width, src.height).toFloat()
      src = Bitmap.createScaledBitmap(src, (src.width * k).toInt().coerceAtLeast(1), (src.height * k).toInt().coerceAtLeast(1), true)
    }
    val w = src.width; val h = src.height
    val px = IntArray(w * h); src.getPixels(px, 0, w, 0, 0, w, h)
    // already see-through (a ready-made puppet picture): keep it as it is
    if (src.hasAlpha() && px.any { Color.alpha(it) < 10 }) { savePng(src, outPath); return outPath }
    // the free AI picture service writes a small name in the bottom-right corner: paint it over
    if (File(inPath).name.startsWith("raw_")) {
      val y0 = (h * 0.94f).toInt(); val x0 = (w * 0.62f).toInt()
      val ref = px[(y0 - 2).coerceAtLeast(0) * w + (x0 - 2).coerceAtLeast(0)]
      for (y in y0 until h) for (x in x0 until w) px[y * w + x] = ref
    }
    val border = ArrayList<Int>()
    for (x in 0 until w step 4) { border.add(px[x]); border.add(px[(h - 1) * w + x]) }
    for (y in 0 until h step 4) { border.add(px[y * w]); border.add(px[y * w + w - 1]) }
    fun spread(f: (Int) -> Int): Double {
      val v = border.map(f); val m = v.average()
      return kotlin.math.sqrt(v.sumOf { (it - m) * (it - m) } / v.size)
    }
    if (maxOf(spread { Color.red(it) }, spread { Color.green(it) }, spread { Color.blue(it) }) > 22) {
      savePng(photoCard(src), outPath); return outPath     // a real scene behind: nothing plain to remove
    }
    val rs = border.map { Color.red(it) }.sorted(); val gs = border.map { Color.green(it) }.sorted(); val bs = border.map { Color.blue(it) }.sorted()
    val rr = rs[rs.size / 2]; val rg = gs[gs.size / 2]; val rb = bs[bs.size / 2]
    fun near(c: Int) = abs(Color.red(c) - rr) + abs(Color.green(c) - rg) + abs(Color.blue(c) - rb) < tolerance * 3 / 2
    val bg = BooleanArray(w * h)
    val stack = IntArray(w * h); var sp = 0
    fun push(i: Int) { if (!bg[i] && near(px[i])) { bg[i] = true; stack[sp++] = i } }
    for (x in 0 until w) { push(x); push((h - 1) * w + x) }
    for (y in 0 until h) { push(y * w); push(y * w + w - 1) }
    while (sp > 0) {
      val i = stack[--sp]; val x = i % w; val y = i / w
      if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w)
    }
    val fg = bg.count { !it } / (w * h).toFloat()
    if (fg < 0.06f || fg > 0.93f) { savePng(photoCard(src), outPath); return outPath }   // not a whole character
    var minX = w; var minY = h; var maxX = 0; var maxY = 0
    for (y in 0 until h) for (x in 0 until w) {
      val i = y * w + x
      if (bg[i]) { px[i] = 0; continue }
      var n = 0
      if (x > 0 && bg[i - 1]) n++; if (x < w - 1 && bg[i + 1]) n++; if (y > 0 && bg[i - w]) n++; if (y < h - 1 && bg[i + w]) n++
      if (n > 0) px[i] = (px[i] and 0x00FFFFFF) or ((255 - n * 50) shl 24)
      minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
    }
    if (maxX <= minX || maxY <= minY) { savePng(photoCard(src), outPath); return outPath }
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); out.setPixels(px, 0, w, 0, 0, w, h)
    savePng(Bitmap.createBitmap(out, minX, minY, maxX - minX + 1, maxY - minY + 1), outPath)
    return outPath
  }

  /** A framed photo: white border, rounded corners and a soft shadow. */
  private fun photoCard(photo: Bitmap): Bitmap {
    val k = min(1f, 900f / max(photo.width, photo.height))
    val im = if (k < 1f) Bitmap.createScaledBitmap(photo, (photo.width * k).toInt().coerceAtLeast(1), (photo.height * k).toInt().coerceAtLeast(1), true) else photo
    val b = max(10f, min(im.width, im.height) * 0.04f); val r = b * 2; val sh = b
    val cw = im.width + 2 * b; val ch = im.height + 2 * b
    val out = Bitmap.createBitmap((cw + sh * 2).toInt(), (ch + sh * 2).toInt(), Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(90, 0, 0, 0); maskFilter = android.graphics.BlurMaskFilter(sh / 2, android.graphics.BlurMaskFilter.Blur.NORMAL) }
    c.drawRoundRect(RectF(sh + 4, sh + 8, sh + cw + 4, sh + ch + 8), r, r, shadow)
    c.drawRoundRect(RectF(sh, sh, sh + cw, sh + ch), r, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })
    val save = c.save()
    val clip = Path().apply { addRoundRect(RectF(sh + b, sh + b, sh + b + im.width, sh + b + im.height), r * 0.6f, r * 0.6f, Path.Direction.CW) }
    c.clipPath(clip)
    c.drawBitmap(im, sh + b, sh + b, Paint(Paint.FILTER_BITMAP_FLAG))
    c.restoreToCount(save)
    return out
  }

  /** Simple built-in cartoon animals (used offline or when no picture can be made). */
  fun drawCritter(kind: String, color: Int, outPath: String): String {
    val W = 520; val H = 700
    val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; this.color = color }
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 9f; this.color = Color.rgb(60, 40, 30) }
    val light = Paint(fill).apply { this.color = lighten(color, 0.45f) }
    val dark = Paint(fill).apply { this.color = Color.rgb(40, 30, 30) }
    val white = Paint(fill).apply { this.color = Color.WHITE }
    val pink = Paint(fill).apply { this.color = Color.rgb(255, 140, 170) }
    fun oval(l: Float, t: Float, r: Float, b: Float, p: Paint) { c.drawOval(RectF(l, t, r, b), p); c.drawOval(RectF(l, t, r, b), line) }
    fun circle(x: Float, y: Float, r: Float, p: Paint) { c.drawCircle(x, y, r, p); c.drawCircle(x, y, r, line) }
    val cx = W / 2f
    val bird = kind in listOf("bird", "owl", "chick", "parrot", "duck")
    // tail
    when (kind) {
      "cat", "monkey", "lion" -> { val p = Path().apply { moveTo(cx + 120, 560f); cubicTo(cx + 260, 520f, cx + 230, 380f, cx + 180, 360f) }
        c.drawPath(p, Paint(line).apply { strokeWidth = 30f; this.color = color }); c.drawPath(p, line) }
      "dog", "fox" -> { oval(cx + 110, 430f, cx + 230, 520f, if (kind == "fox") fill else fill) }
      "bunny", "rabbit" -> circle(cx + 130, 560f, 34f, white)
      else -> {}
    }
    // legs + body
    if (!bird && kind != "fish") {
      oval(cx - 120, 590f, cx - 30, 680f, fill); oval(cx + 30, 590f, cx + 120, 680f, fill)
    } else if (bird) {
      c.drawLine(cx - 40, 600f, cx - 40, 680f, Paint(line).apply { this.color = Color.rgb(240, 150, 40); strokeWidth = 14f })
      c.drawLine(cx + 40, 600f, cx + 40, 680f, Paint(line).apply { this.color = Color.rgb(240, 150, 40); strokeWidth = 14f })
    }
    oval(cx - 150, 360f, cx + 150, 640f, fill)
    oval(cx - 90, 420f, cx + 90, 620f, light)
    if (bird) { oval(cx - 200, 400f, cx - 110, 560f, fill); oval(cx + 110, 400f, cx + 200, 560f, fill) }
    else { oval(cx - 190, 400f, cx - 120, 520f, fill); oval(cx + 120, 400f, cx + 190, 520f, fill) } // arms
    // ears behind head
    when (kind) {
      "cat", "fox" -> { for (s in listOf(-1, 1)) { val p = Path().apply { moveTo(cx + s * 150, 170f); lineTo(cx + s * 120, 40f); lineTo(cx + s * 50, 120f); close() }; c.drawPath(p, fill); c.drawPath(p, line) } }
      "bunny", "rabbit" -> for (s in listOf(-1, 1)) { oval(cx + s * 85 - 38, 0f, cx + s * 85 + 38, 190f, fill); oval(cx + s * 85 - 18, 30f, cx + s * 85 + 18, 170f, pink) }
      "dog" -> for (s in listOf(-1, 1)) oval(cx + s * 165 - 50, 120f, cx + s * 165 + 50, 300f, Paint(fill).apply { this.color = darken(color, 0.25f) })
      "bear", "monkey", "panda", "mouse" -> for (s in listOf(-1, 1)) circle(cx + s * 130, 100f, if (kind == "mouse") 75f else 52f, if (kind == "panda") dark else fill)
      "elephant" -> for (s in listOf(-1, 1)) oval(cx + s * 175 - 95, 90f, cx + s * 175 + 95, 330f, fill)
      "cow", "pig" -> for (s in listOf(-1, 1)) oval(cx + s * 160 - 50, 110f, cx + s * 160 + 40, 170f, fill)
      else -> {}
    }
    if (kind == "lion") circle(cx, 210f, 190f, Paint(fill).apply { this.color = darken(color, 0.35f) })
    if (kind == "owl") for (s in listOf(-1, 1)) { val p = Path().apply { moveTo(cx + s * 140, 120f); lineTo(cx + s * 150, 30f); lineTo(cx + s * 70, 90f); close() }; c.drawPath(p, fill); c.drawPath(p, line) }
    // head
    circle(cx, 220f, 150f, fill)
    if (kind == "monkey") oval(cx - 105, 190f, cx + 105, 350f, light)
    if (kind == "panda") for (s in listOf(-1, 1)) oval(cx + s * 55 - 38, 170f, cx + s * 55 + 38, 250f, dark)
    // eyes
    for (s in listOf(-1, 1)) {
      val ex = cx + s * 55; val ey = 205f
      if (kind == "owl") circle(ex, ey, 52f, white)
      circle(ex, ey, 30f, white)
      c.drawCircle(ex + 4, ey + 4, 17f, dark)
      c.drawCircle(ex + 10, ey - 4, 6f, white)
    }
    // cheeks
    for (s in listOf(-1, 1)) c.drawCircle(cx + s * 100, 280f, 22f, Paint(pink).apply { alpha = 150 })
    // nose / mouth / beak / trunk
    when {
      bird -> { val p = Path().apply { moveTo(cx - 30, 260f); lineTo(cx + 30, 260f); lineTo(cx, 310f); close() }
        c.drawPath(p, Paint(fill).apply { this.color = Color.rgb(250, 160, 40) }); c.drawPath(p, line) }
      kind == "elephant" -> { val p = Path().apply { moveTo(cx - 30, 260f); cubicTo(cx - 40, 380f, cx + 40, 420f, cx + 70, 360f) }
        c.drawPath(p, Paint(line).apply { strokeWidth = 60f; this.color = color }); c.drawPath(p, line) }
      kind == "pig" -> { oval(cx - 50, 250f, cx + 50, 315f, pink); c.drawCircle(cx - 18, 282f, 9f, dark); c.drawCircle(cx + 18, 282f, 9f, dark) }
      kind == "cow" -> { oval(cx - 90, 250f, cx + 90, 350f, light); c.drawCircle(cx - 30, 295f, 10f, dark); c.drawCircle(cx + 30, 295f, 10f, dark) }
      kind == "frog" -> {}
      else -> { oval(cx - 22, 258f, cx + 22, 288f, dark) }
    }
    if (!bird && kind != "elephant") c.drawArc(RectF(cx - 50, 270f, cx + 50, 340f), 20f, 140f, false, line)
    if (kind == "cat" || kind == "fox" || kind == "mouse") for (s in listOf(-1, 1)) for (k in 0..1)
      c.drawLine(cx + s * 40, 290f + k * 16, cx + s * 130, 280f + k * 26, Paint(line).apply { strokeWidth = 4f })
    savePng(bmp, outPath)
    return outPath
  }

  private fun lighten(c: Int, f: Float) = Color.rgb(
    (Color.red(c) + (255 - Color.red(c)) * f).toInt(), (Color.green(c) + (255 - Color.green(c)) * f).toInt(), (Color.blue(c) + (255 - Color.blue(c)) * f).toInt())

  private fun darken(c: Int, f: Float) = Color.rgb((Color.red(c) * (1 - f)).toInt(), (Color.green(c) * (1 - f)).toInt(), (Color.blue(c) * (1 - f)).toInt())
}
