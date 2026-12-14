package expo.modules.puppetrenderer

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

/** Draws backgrounds, characters, effects and text with plain Android Canvas. */
class Stage(private val W: Int, private val H: Int) {
  private val p = Paint(Paint.ANTI_ALIAS_FLAG)
  private val bmpPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val s = min(W, H) / 1080f          // unit scale
  val ground = H * 0.93f
  private val portrait = H > W

  // ------------------------------------------------------------------ backgrounds
  fun background(name: String, image: String?): Bitmap {
    val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    if (image != null) {
      BitmapFactory.decodeFile(image)?.let { src ->
        val k = max(W / src.width.toFloat(), H / src.height.toFloat())
        val m = Matrix().apply { postScale(k, k); postTranslate((W - src.width * k) / 2, (H - src.height * k) / 2) }
        c.drawBitmap(src, m, bmpPaint); return bmp
      }
    }
    val horizon = H * 0.72f
    when (name) {
      "night", "terrace" -> { grad(c, 0f, horizon, Color.rgb(12, 18, 55), Color.rgb(45, 55, 120)); town(c, horizon, true); grad(c, horizon, H.toFloat(), Color.rgb(90, 90, 105), Color.rgb(60, 60, 75)) }
      "room", "home", "house" -> room(c)
      "classroom", "school" -> classroom(c)
      "beach" -> { grad(c, 0f, horizon * 0.8f, Color.rgb(80, 180, 245), Color.rgb(200, 235, 250)); grad(c, horizon * 0.8f, horizon, Color.rgb(30, 140, 200), Color.rgb(60, 190, 220))
        grad(c, horizon, H.toFloat(), Color.rgb(250, 225, 160), Color.rgb(235, 200, 130)); palm(c, W * 0.12f, horizon + 40 * s); palm(c, W * 0.88f, horizon + 60 * s) }
      "forest", "jungle" -> { grad(c, 0f, horizon, Color.rgb(120, 200, 235), Color.rgb(200, 240, 220)); trees(c, horizon, name == "jungle"); grass(c, horizon) }
      "space" -> { grad(c, 0f, H.toFloat(), Color.rgb(8, 6, 30), Color.rgb(40, 20, 80)); planet(c); moonGround(c, horizon) }
      "underwater", "sea", "ocean" -> { grad(c, 0f, H.toFloat(), Color.rgb(40, 170, 220), Color.rgb(10, 60, 130)); seabed(c, horizon) }
      "snow", "winter" -> { grad(c, 0f, horizon, Color.rgb(170, 200, 235), Color.rgb(230, 240, 250)); hills(c, horizon, Color.WHITE, Color.rgb(235, 240, 250)); grad(c, horizon, H.toFloat(), Color.WHITE, Color.rgb(220, 230, 245)) }
      "farm", "village" -> { grad(c, 0f, horizon, Color.rgb(90, 175, 240), Color.rgb(200, 235, 250)); hills(c, horizon, Color.rgb(140, 200, 120), Color.rgb(120, 190, 105)); barn(c, horizon); grass(c, horizon); fence(c, horizon) }
      "city", "street" -> { grad(c, 0f, horizon, Color.rgb(90, 175, 240), Color.rgb(210, 235, 250)); town(c, horizon, false); grad(c, horizon, H.toFloat(), Color.rgb(120, 120, 130), Color.rgb(90, 90, 100)); road(c, horizon) }
      "track", "sports", "playground" -> { grad(c, 0f, horizon, Color.rgb(90, 175, 240), Color.rgb(200, 235, 250)); town(c, horizon - 60 * s, false); grass(c, horizon - 60 * s); track(c) }
      else -> { grad(c, 0f, horizon, Color.rgb(70, 160, 240), Color.rgb(190, 230, 250)); hills(c, horizon, Color.rgb(140, 200, 120), Color.rgb(125, 190, 110)); town(c, horizon + 10 * s, false); palm(c, W * 0.08f, horizon + 20 * s); palm(c, W * 0.92f, horizon + 20 * s); grass(c, horizon) }
    }
    return bmp
  }

  private fun grad(c: Canvas, y0: Float, y1: Float, c0: Int, c1: Int) {
    p.shader = LinearGradient(0f, y0, 0f, y1, c0, c1, Shader.TileMode.CLAMP); p.style = Paint.Style.FILL
    c.drawRect(0f, y0, W.toFloat(), y1, p); p.shader = null
  }

  private fun fillP(color: Int) = p.apply { style = Paint.Style.FILL; this.color = color; shader = null }
  private fun lineP(color: Int, w: Float) = p.apply { style = Paint.Style.STROKE; this.color = color; strokeWidth = w; shader = null }

  private fun hills(c: Canvas, base: Float, c1: Int, c2: Int) {
    c.drawOval(RectF(-W * 0.3f, base - 200 * s, W * 0.65f, base + 300 * s), fillP(c1))
    c.drawOval(RectF(W * 0.35f, base - 160 * s, W * 1.4f, base + 300 * s), fillP(c2))
  }

  private fun town(c: Canvas, base: Float, night: Boolean) {
    val r = Random(3); var x = -20f
    val cols = intArrayOf(Color.rgb(244, 214, 160), Color.rgb(240, 190, 150), Color.rgb(250, 236, 200), Color.rgb(230, 170, 175), Color.rgb(200, 220, 235))
    while (x < W) {
      val bw = (110 + r.nextInt(80)) * s; val bh = (150 + r.nextInt(150)) * s; val top = base - bh
      c.drawRect(x, top, x + bw, base + 10, fillP(if (night) Color.rgb(40, 45, 80) else cols[r.nextInt(cols.size)]))
      c.drawRect(x, top, x + bw, base + 10, lineP(if (night) Color.rgb(25, 25, 50) else Color.rgb(150, 110, 80), 3 * s))
      var wy = top + 30 * s
      while (wy < base - 30 * s) {
        var wx = x + 20 * s
        while (wx < x + bw - 30 * s) {
          val lit = r.nextFloat() < 0.6f
          c.drawRect(wx, wy, wx + 26 * s, wy + 34 * s, fillP(if (night) (if (lit) Color.rgb(255, 210, 100) else Color.rgb(60, 60, 90)) else Color.rgb(110, 140, 170)))
          wx += 50 * s
        }
        wy += 70 * s
      }
      x += bw + (10 + r.nextInt(30)) * s
    }
  }

  private fun palm(c: Canvas, x: Float, base: Float) {
    c.drawLine(x, base, x + 15 * s, base - 320 * s, lineP(Color.rgb(130, 90, 50), 22 * s))
    for (a in 0 until 360 step 45) {
      val rad = a * PI / 180
      c.drawLine(x + 15 * s, base - 320 * s, (x + 15 * s + 150 * s * cos(rad)).toFloat(), (base - 280 * s + 70 * s * sin(rad)).toFloat(), lineP(Color.rgb(50, 150, 60), 26 * s))
    }
  }

  private fun grass(c: Canvas, y0: Float) {
    grad(c, y0, H.toFloat(), Color.rgb(120, 195, 75), Color.rgb(90, 155, 55))
    val r = Random(9)
    repeat(220) {
      val gx = r.nextFloat() * W; val gy = y0 + 20 * s + r.nextFloat() * (H - y0)
      for (k in -1..1) c.drawLine(gx, gy, gx + k * 8 * s, gy - 16 * s, lineP(Color.rgb(70, 140, 50), 3 * s))
    }
    val flowers = intArrayOf(Color.rgb(255, 220, 60), Color.rgb(255, 140, 180), Color.WHITE)
    repeat(40) {
      val fx = r.nextFloat() * W; val fy = y0 + 60 * s + r.nextFloat() * (H - y0 - 80 * s)
      c.drawCircle(fx, fy, 7 * s, fillP(flowers[r.nextInt(3)])); c.drawCircle(fx, fy, 3 * s, fillP(Color.rgb(240, 150, 40)))
    }
  }

  private fun trees(c: Canvas, base: Float, jungle: Boolean) {
    val r = Random(21)
    for (i in 0 until 9) {
      val x = i * W / 8f + r.nextFloat() * 40 * s; val th = (260 + r.nextInt(200)) * s
      c.drawRect(x - 18 * s, base - th, x + 18 * s, base + 10, fillP(Color.rgb(120, 80, 45)))
      val g = if (jungle) Color.rgb(30, 130 + r.nextInt(40), 60) else Color.rgb(60, 150 + r.nextInt(50), 70)
      for (k in 0..2) c.drawCircle(x + (k - 1) * 60 * s, base - th - (if (k == 1) 50 else 0) * s, 110 * s, fillP(g))
    }
  }

  private fun planet(c: Canvas) {
    val r = Random(5)
    repeat(140) { c.drawCircle(r.nextFloat() * W, r.nextFloat() * H * 0.7f, (1 + r.nextInt(3)) * s, fillP(Color.rgb(255, 255, 230))) }
    c.drawCircle(W * 0.78f, H * 0.22f, 150 * s, fillP(Color.rgb(240, 150, 90)))
    c.drawOval(RectF(W * 0.78f - 240 * s, H * 0.22f - 40 * s, W * 0.78f + 240 * s, H * 0.22f + 40 * s), lineP(Color.rgb(250, 210, 150), 14 * s))
  }

  private fun moonGround(c: Canvas, base: Float) {
    grad(c, base, H.toFloat(), Color.rgb(170, 170, 185), Color.rgb(120, 120, 140))
    val r = Random(8)
    repeat(14) { val x = r.nextFloat() * W; val y = base + 40 * s + r.nextFloat() * (H - base - 60 * s); val rr = (20 + r.nextInt(40)) * s
      c.drawOval(RectF(x - rr, y - rr * 0.35f, x + rr, y + rr * 0.35f), fillP(Color.rgb(130, 130, 150))) }
  }

  private fun seabed(c: Canvas, base: Float) {
    grad(c, base, H.toFloat(), Color.rgb(230, 205, 150), Color.rgb(200, 170, 120))
    val r = Random(4)
    for (i in 0 until 10) {
      val x = r.nextFloat() * W; val h = (120 + r.nextInt(220)) * s
      val path = Path().apply { moveTo(x, base + 20 * s); var y = base + 20 * s; var k = 0
        while (y > base - h) { y -= 30 * s; lineTo(x + (if (k++ % 2 == 0) 22 else -22) * s, y) } }
      c.drawPath(path, lineP(Color.rgb(40, 160, 90), 14 * s))
    }
    for (i in 0 until 6) { val x = r.nextFloat() * W; c.drawCircle(x, base + 30 * s, (30 + r.nextInt(30)) * s, fillP(Color.rgb(250, 120, 110))) }
  }

  private fun barn(c: Canvas, base: Float) {
    val x = W * 0.62f; val bw = 300 * s; val bh = 230 * s
    c.drawRect(x, base - bh, x + bw, base + 5, fillP(Color.rgb(200, 50, 50)))
    val roof = Path().apply { moveTo(x - 20 * s, base - bh); lineTo(x + bw / 2, base - bh - 120 * s); lineTo(x + bw + 20 * s, base - bh); close() }
    c.drawPath(roof, fillP(Color.rgb(120, 60, 40)))
    c.drawRect(x + bw * 0.35f, base - bh * 0.55f, x + bw * 0.65f, base + 5, fillP(Color.WHITE))
  }

  private fun fence(c: Canvas, base: Float) {
    var x = 0f
    while (x < W) { c.drawRect(x, base - 10 * s, x + 16 * s, base + 90 * s, fillP(Color.rgb(230, 200, 150))); x += 60 * s }
    c.drawRect(0f, base + 10 * s, W.toFloat(), base + 26 * s, fillP(Color.rgb(230, 200, 150)))
    c.drawRect(0f, base + 50 * s, W.toFloat(), base + 66 * s, fillP(Color.rgb(230, 200, 150)))
  }

  private fun road(c: Canvas, base: Float) {
    var x = 0f
    while (x < W) { c.drawRect(x, base + (H - base) * 0.45f, x + 70 * s, base + (H - base) * 0.45f + 14 * s, fillP(Color.WHITE)); x += 140 * s }
  }

  private fun track(c: Canvas) {
    val y0 = H * 0.80f
    grad(c, y0, H.toFloat(), Color.rgb(215, 105, 75), Color.rgb(190, 85, 60))
    for (k in 0..3) c.drawLine(0f, y0 + k * (H - y0) / 3, W.toFloat(), y0 + k * (H - y0) / 3, lineP(Color.WHITE, 6 * s))
  }

  private fun room(c: Canvas) {
    val floor = H * 0.74f
    grad(c, 0f, floor, Color.rgb(255, 236, 200), Color.rgb(250, 215, 170))
    c.drawRect(W * 0.1f, H * 0.15f, W * 0.45f, H * 0.4f, fillP(Color.rgb(150, 210, 245)))
    c.drawRect(W * 0.1f, H * 0.15f, W * 0.45f, H * 0.4f, lineP(Color.rgb(150, 100, 60), 16 * s))
    c.drawLine(W * 0.275f, H * 0.15f, W * 0.275f, H * 0.4f, lineP(Color.rgb(150, 100, 60), 10 * s))
    c.drawRect(W * 0.6f, H * 0.18f, W * 0.88f, H * 0.3f, fillP(Color.rgb(230, 120, 90)))
    c.drawRect(W * 0.6f, H * 0.18f, W * 0.88f, H * 0.3f, lineP(Color.rgb(120, 70, 40), 10 * s))
    grad(c, floor, H.toFloat(), Color.rgb(205, 140, 90), Color.rgb(170, 105, 65))
    c.drawOval(RectF(W * 0.06f, H * 0.84f, W * 0.94f, H * 0.99f), fillP(Color.rgb(200, 70, 80)))
  }

  private fun classroom(c: Canvas) {
    val floor = H * 0.74f
    grad(c, 0f, floor, Color.rgb(235, 245, 225), Color.rgb(215, 235, 205))
    c.drawRect(W * 0.12f, H * 0.12f, W * 0.88f, H * 0.36f, fillP(Color.rgb(40, 90, 60)))
    c.drawRect(W * 0.12f, H * 0.12f, W * 0.88f, H * 0.36f, lineP(Color.rgb(150, 100, 60), 14 * s))
    p.apply { style = Paint.Style.FILL; color = Color.WHITE; textSize = 70 * s; typeface = Typeface.DEFAULT_BOLD }
    c.drawText("A B C  1 2 3", W * 0.2f, H * 0.26f, p)
    grad(c, floor, H.toFloat(), Color.rgb(200, 170, 120), Color.rgb(170, 140, 95))
  }

  // ------------------------------------------------------------------ live sky layer
  fun liveLayer(c: Canvas, bg: String, t: Float) {
    when (bg) {
      "night", "terrace", "space" -> {
        val r = Random(11)
        repeat(90) {
          val a = (140 + 115 * sin(t * 2 + r.nextFloat() * 6)).toInt().coerceIn(0, 255)
          c.drawCircle(r.nextFloat() * W, r.nextFloat() * H * 0.55f, (2 + r.nextInt(3)) * s, fillP(Color.argb(a, 255, 255, 220)))
        }
        if (bg != "space") { c.drawCircle(W * 0.75f, H * 0.16f, 110 * s, fillP(Color.rgb(255, 248, 205))) }
      }
      "underwater", "sea", "ocean" -> {
        val r = Random(2)
        repeat(25) { val x = r.nextFloat() * W + 20 * s * sin(t * 2 + it); val y = H - ((t * 120 * s + r.nextFloat() * H) % H)
          c.drawCircle(x, y, (6 + r.nextInt(12)) * s, lineP(Color.argb(170, 255, 255, 255), 3 * s)) }
        for (k in 0..2) { val x = ((t * (60 + k * 30) * s + k * 400 * s) % (W + 300 * s)) - 150 * s; fish(c, x, H * (0.25f + k * 0.12f), Color.rgb(255, 170 - k * 40, 60 + k * 60)) }
      }
      "room", "home", "house", "classroom", "school" -> {}
      else -> {
        val sx = W * 0.85f; val sy = H * 0.1f
        for (k in 0 until 12) { val a = (k * 30 + t * 20) * PI / 180
          c.drawLine((sx + 95 * s * cos(a)).toFloat(), (sy + 95 * s * sin(a)).toFloat(), (sx + 140 * s * cos(a)).toFloat(), (sy + 140 * s * sin(a)).toFloat(), lineP(Color.rgb(255, 210, 60), 10 * s)) }
        c.drawCircle(sx, sy, 80 * s, fillP(if (bg == "snow" || bg == "winter") Color.rgb(255, 240, 200) else Color.rgb(255, 220, 70)))
        val clouds = arrayOf(floatArrayOf(0.1f, 0.14f, 1.1f, 40f), floatArrayOf(0.6f, 0.08f, 0.9f, 30f), floatArrayOf(0.35f, 0.27f, 0.8f, 55f), floatArrayOf(0.85f, 0.33f, 1f, 45f))
        for (cl in clouds) {
          val x = ((cl[0] * W + t * cl[3] * s) % (W + 500 * s)) - 250 * s; val y = cl[1] * H; val k = cl[2] * s
          for (o in arrayOf(floatArrayOf(0f, 0f, 60f), floatArrayOf(60f, -25f, 70f), floatArrayOf(130f, 0f, 60f), floatArrayOf(65f, 15f, 60f)))
            c.drawCircle(x + o[0] * k, y + o[1] * k, o[2] * k, fillP(Color.argb(235, 255, 255, 255)))
        }
      }
    }
  }

  private fun fish(c: Canvas, x: Float, y: Float, col: Int) {
    c.drawOval(RectF(x - 50 * s, y - 28 * s, x + 50 * s, y + 28 * s), fillP(col))
    val tail = Path().apply { moveTo(x - 45 * s, y); lineTo(x - 90 * s, y - 30 * s); lineTo(x - 90 * s, y + 30 * s); close() }
    c.drawPath(tail, fillP(col)); c.drawCircle(x + 25 * s, y - 6 * s, 7 * s, fillP(Color.BLACK))
  }

  // ------------------------------------------------------------------ characters
  data class Pose(val dx: Float, val dy: Float, val rot: Float, val sx: Float, val sy: Float, val flip: Boolean, val tint: Int, val alpha: Int)

  /**
   * [lt] = time inside this beat, [dur] = beat length, [t] = global time,
   * [talking] = this character is the one speaking right now.
   */
  fun pose(action: String, lt: Float, dur: Float, t: Float, talking: Boolean, h: Float, fromLeft: Boolean, ph: Float): Pose {
    var dx = 0f; var dy = 0f; var rot = 0f; var sx = 1f; var sy = 1f; var flip = false; var tint = 0; var alpha = 255
    fun e(x: Float) = (0.5f - 0.5f * cos(PI.toFloat() * x.coerceIn(0f, 1f)))
    val tt = t + ph
    when (action) {
      "walk_in" -> { val u = e(lt / 2.2f); dx = (if (fromLeft) -1 else 1) * (1 - u) * W * 0.75f
        if (lt < 2.2f) { dy = -h * 0.03f * abs(sin(lt * 2 * PI.toFloat() * 1.7f)); rot = 4 * sin(lt * 2 * PI.toFloat() * 1.7f) }
        flip = !fromLeft && lt < 2.2f }
      "walk_out" -> { val u = e((lt - 0.3f) / 2.2f); dx = (if (fromLeft) -1 else 1) * u * W * 0.75f
        if (u in 0.01f..0.99f) { dy = -h * 0.03f * abs(sin(lt * 2 * PI.toFloat() * 1.7f)); rot = 4 * sin(lt * 2 * PI.toFloat() * 1.7f) }
        flip = fromLeft; if (u >= 1f) alpha = 0 }
      "hop", "jump", "happy" -> { dy = -h * 0.14f * abs(sin(tt * PI.toFloat() * 1.5f)); rot = 3 * sin(tt * 3) }
      "dance" -> { rot = 9 * sin(tt * 6); dx = W * 0.03f * sin(tt * 3); dy = -h * 0.05f * abs(sin(tt * 6)) }
      "sad", "cry" -> { val u = e(lt / 0.8f); rot = (if (fromLeft) 6 else -6) * u; sy = 1 - 0.05f * u; tint = Color.argb((90 * u).toInt(), 80, 110, 200) }
      "angry" -> { val u = e(lt / 0.8f); dx = W * 0.01f * sin(tt * 45) * u; dy = -h * 0.03f * abs(sin(tt * 7)) * u; tint = Color.argb((120 * u).toInt(), 255, 40, 30) }
      "scared" -> { dx = W * 0.006f * sin(tt * 60); sx = 0.95f; sy = 0.95f; tint = Color.argb(70, 200, 220, 255) }
      "surprised", "shocked" -> { val k = max(0f, 1 - abs(lt - 0.35f) * 4); dy = -h * 0.16f * k; sx = 1 - 0.05f * k; sy = 1 + 0.06f * k }
      "run" -> { dx = W * 0.22f * sin(lt * 1.6f); flip = cos(lt * 1.6f) < 0; dy = -h * 0.05f * abs(sin(tt * 14)); rot = -8f * (if (flip) -1 else 1) }
      "fall" -> { val u = e((lt - 0.3f) / 0.35f); rot = -70 * u * (if (fromLeft) 1 else -1) }
      "wave", "hello", "bye" -> { rot = 7 * sin(tt * 5) }
      "spin" -> { sx = cos(tt * 7); if (sx < 0) { flip = true; sx = -sx }; sx = max(sx, 0.08f) }
      "sleep" -> { rot = (if (fromLeft) 8 else -8).toFloat(); sy = 0.97f + 0.02f * sin(tt * 1.5f) }
      "grow" -> { val u = e(lt / 1f); sx = 1 + 0.25f * u; sy = sx }
      "shrink" -> { val u = e(lt / 1f); sx = 1 - 0.3f * u; sy = sx }
      "think" -> { rot = 5 * sin(tt * 1.2f); dy = -h * 0.01f * sin(tt * 2) }
      "hidden", "offstage" -> alpha = 0
      else -> { sy = 1 + 0.012f * sin(tt * 2.2f) }
    }
    if (talking && action !in listOf("walk_in", "walk_out", "run", "fall", "hidden", "offstage")) {
      dy += -h * 0.022f * abs(sin(tt * 9)); sy *= 1 + 0.025f * sin(tt * 18)
    }
    return Pose(dx, dy, rot, sx, sy, flip, tint, alpha)
  }

  fun drawCharacter(c: Canvas, bmp: Bitmap, x: Float, targetH: Float, pose: Pose, ground: Float = this.ground, shadow: Boolean = true) {
    if (pose.alpha <= 0) return
    val k = targetH / bmp.height
    val m = Matrix()
    m.postTranslate(-bmp.width / 2f, -bmp.height.toFloat())
    m.postScale(k * pose.sx * (if (pose.flip) -1 else 1), k * pose.sy)
    m.postRotate(pose.rot)
    m.postTranslate(x + pose.dx, ground + pose.dy)
    // soft shadow
    val lift = (-pose.dy / targetH).coerceIn(0f, 0.3f)
    val sw = bmp.width * k * 0.45f * (1 - lift)
    if (shadow) c.drawOval(RectF(x + pose.dx - sw, ground - 18 * s, x + pose.dx + sw, ground + 18 * s), fillP(Color.argb((90 * (1 - lift)).toInt(), 20, 40, 10)))
    bmpPaint.alpha = pose.alpha
    bmpPaint.colorFilter = if (Color.alpha(pose.tint) > 0)
      PorterDuffColorFilter(pose.tint, PorterDuff.Mode.SRC_ATOP) else null
    c.drawBitmap(bmp, m, bmpPaint)
    bmpPaint.colorFilter = null; bmpPaint.alpha = 255
  }

  // ------------------------------------------------------------------ effects
  fun effect(c: Canvas, name: String, lt: Float) {
    val r = Random(7)
    when (name) {
      "confetti" -> repeat(90) {
        val x0 = r.nextFloat() * W; val vy = (120 + r.nextFloat() * 140) * s; val ph = r.nextFloat() * 6
        val y = ((r.nextFloat() * -400 * s + lt * vy) % (H + 400 * s)) - 200 * s
        val x = x0 + 25 * s * sin(lt * 3 + ph); val w = (10 * abs(sin(lt * 5 + ph)) + 3) * s
        val cols = intArrayOf(Color.rgb(240, 60, 70), Color.rgb(255, 200, 40), Color.rgb(40, 150, 230), Color.rgb(70, 190, 90), Color.rgb(255, 130, 200))
        c.drawRect(x - w, y - 7 * s, x + w, y + 7 * s, fillP(cols[it % 5]))
      }
      "hearts" -> repeat(10) { val x = W * (0.08f + it * 0.09f) + 20 * s * sin(lt * 2 + it); val y = H - ((lt * 160 * s + it * 230 * s) % (H * 0.8f)) - H * 0.15f
        heart(c, x, y, 34 * s, Color.argb(210, 240, 70, 100)) }
      "rain" -> repeat(120) { val x = r.nextFloat() * W; val y = (r.nextFloat() * H + lt * 1400 * s) % H
        c.drawLine(x, y, x - 8 * s, y + 40 * s, lineP(Color.argb(170, 200, 220, 255), 4 * s)) }
      "snow" -> repeat(90) { val x = r.nextFloat() * W + 30 * s * sin(lt + it); val y = (r.nextFloat() * H + lt * 140 * s) % H
        c.drawCircle(x, y, (4 + r.nextInt(6)) * s, fillP(Color.argb(230, 255, 255, 255))) }
      "stars", "sparkles", "magic" -> repeat(26) { val x = r.nextFloat() * W; val y = r.nextFloat() * H * 0.7f
        sparkle(c, x, y, 26 * s * abs(sin(lt * 3 + it))) }
      "bubbles" -> repeat(30) { val x = r.nextFloat() * W; val y = H - ((lt * 150 * s + r.nextFloat() * H) % H)
        c.drawCircle(x, y, (8 + r.nextInt(16)) * s, lineP(Color.argb(200, 255, 255, 255), 3 * s)) }
      "zzz" -> { p.apply { style = Paint.Style.FILL; color = Color.WHITE; textSize = 70 * s; typeface = Typeface.DEFAULT_BOLD }
        for (k in 0..2) { val ph = ((lt * 0.6f + k / 3f) % 1f); p.alpha = (255 * (1 - ph)).toInt(); c.drawText("Z", W * 0.55f + ph * 120 * s, H * 0.45f - ph * 300 * s, p) }; p.alpha = 255 }
      "wind" -> repeat(4) { val y0 = H * (0.2f + it * 0.12f); val x0 = ((lt * 600 * s + it * 330 * s) % (W + 600 * s)) - 300 * s
        val path = Path(); for (i in 0 until 12) { val x = x0 + i * 22 * s; val y = y0 + 18 * s * sin(i * 0.5f + lt * 6); if (i == 0) path.moveTo(x, y) else path.lineTo(x, y) }
        c.drawPath(path, lineP(Color.argb(170, 255, 255, 255), 6 * s)) }
      else -> {}
    }
  }

  private fun heart(c: Canvas, x: Float, y: Float, r: Float, col: Int) {
    val path = Path().apply { moveTo(x, y + r); cubicTo(x - r * 2, y - r * 0.2f, x - r * 0.8f, y - r * 1.6f, x, y - r * 0.5f)
      cubicTo(x + r * 0.8f, y - r * 1.6f, x + r * 2, y - r * 0.2f, x, y + r); close() }
    c.drawPath(path, fillP(col))
  }

  private fun sparkle(c: Canvas, x: Float, y: Float, r: Float) {
    val pt = lineP(Color.rgb(255, 245, 150), 6 * s)
    c.drawLine(x - r, y, x + r, y, pt); c.drawLine(x, y - r, x, y + r, pt)
    c.drawLine(x - r * 0.5f, y - r * 0.5f, x + r * 0.5f, y + r * 0.5f, pt); c.drawLine(x - r * 0.5f, y + r * 0.5f, x + r * 0.5f, y - r * 0.5f, pt)
  }

  // ------------------------------------------------------------------ text
  fun title(c: Canvas, text: String, y: Float, size: Float, color: Int, alpha: Float) {
    if (alpha <= 0.01f || text.isBlank()) return
    val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size * s; typeface = Typeface.DEFAULT_BOLD; textAlign = Paint.Align.CENTER }
    while (tp.measureText(text) > W * 0.92f && tp.textSize > 24 * s) tp.textSize -= 4 * s
    val a = (255 * alpha.coerceIn(0f, 1f)).toInt()
    tp.style = Paint.Style.STROKE; tp.strokeWidth = tp.textSize * 0.12f; tp.color = Color.argb(a, 70, 30, 0); tp.strokeJoin = Paint.Join.ROUND
    c.drawText(text, W / 2f, y, tp)
    tp.style = Paint.Style.FILL; tp.color = Color.argb(a, Color.red(color), Color.green(color), Color.blue(color))
    c.drawText(text, W / 2f, y, tp)
  }

  /** Speech caption box: "Name: line", wrapped. Kept in the upper area (Shorts UI covers the bottom). */
  fun caption(c: Canvas, speaker: String?, text: String, nameColor: Int, alpha: Float) {
    if (text.isBlank() || alpha <= 0.01f) return
    val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = (if (portrait) 46 else 40) * s; typeface = Typeface.DEFAULT_BOLD }
    val maxW = W * 0.84f
    val words = text.split(" "); val lines = ArrayList<String>(); var cur = ""
    for (w in words) { val t = if (cur.isEmpty()) w else "$cur $w"; if (tp.measureText(t) > maxW) { lines.add(cur); cur = w } else cur = t }
    if (cur.isNotEmpty()) lines.add(cur)
    val shown = lines.take(4)
    val lh = tp.textSize * 1.25f
    val top = if (portrait) H * 0.17f else H * 0.06f
    val boxH = lh * shown.size + (if (speaker != null) lh else 0f) + 30 * s
    val a = alpha.coerceIn(0f, 1f)
    c.drawRoundRect(RectF(W * 0.05f, top, W * 0.95f, top + boxH), 30 * s, 30 * s, fillP(Color.argb((175 * a).toInt(), 20, 20, 40)))
    var y = top + 15 * s + tp.textSize
    if (speaker != null) { tp.color = Color.argb((255 * a).toInt(), Color.red(nameColor), Color.green(nameColor), Color.blue(nameColor)); c.drawText(speaker, W * 0.08f, y, tp); y += lh }
    tp.color = Color.argb((255 * a).toInt(), 255, 255, 255)
    for (l in shown) { c.drawText(l, W * 0.08f, y, tp); y += lh }
  }

  // ------------------------------------------------------------------ puppet theatre

  /** The opening of the puppet stage (where the story is acted), in frame pixels. */
  val stageRect: RectF = if (portrait) RectF(W * 0.05f, H * 0.075f, W * 0.95f, H * 0.66f)
    else RectF(W * 0.19f, H * 0.09f, W * 0.81f, H * 0.84f)

  private var wall: Bitmap? = null

  /** Theatre wall + the painted backdrop squeezed into the stage opening. */
  fun theatreBack(c: Canvas, backdrop: Bitmap, bgName: String, t: Float) {
    val w = wall ?: Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888).also { b ->
      val cc = Canvas(b)
      grad(cc, 0f, H.toFloat(), Color.rgb(74, 20, 46), Color.rgb(32, 10, 28))
      // little warm lights along the frame
      val bulb = fillP(Color.argb(200, 255, 214, 120))
      val n = 9
      for (i in 0 until n) cc.drawCircle(W * (i + 0.5f) / n, H * 0.025f, 7 * s * 1.6f, bulb)
      wall = b
    }
    c.drawBitmap(w, 0f, 0f, null)
    c.save()
    c.clipRect(stageRect)
    c.drawBitmap(backdrop, null, stageRect, bmpPaint)
    c.save()
    c.translate(stageRect.left, stageRect.top)
    c.scale(stageRect.width() / W, stageRect.height() / H)
    liveLayer(c, bgName, t)
    c.restore()
    c.restore()
  }

  /** Characters standing on the puppet stage: their feet hide behind the stage floor. */
  val stageGround get() = stageRect.bottom + H * 0.035f

  /** Curtains, valance and stage floor drawn over the acting characters. */
  fun theatreFront(c: Canvas, t: Float) {
    val r = stageRect
    val red = Color.rgb(178, 24, 43); val dark = Color.rgb(110, 10, 25)
    // side curtains with soft folds, gently swaying
    for (side in 0..1) {
      val w = r.width() * 0.13f
      val x0 = if (side == 0) r.left else r.right - w
      val folds = 4
      for (k in 0 until folds) {
        val fw = w / folds
        val sway = 3 * s * sin(t * 0.8f + k + side)
        p.shader = LinearGradient(x0 + k * fw, 0f, x0 + (k + 1) * fw, 0f, intArrayOf(dark, red, dark), null, Shader.TileMode.CLAMP)
        p.style = Paint.Style.FILL
        val path = Path().apply {
          moveTo(x0 + k * fw, r.top); lineTo(x0 + (k + 1) * fw, r.top)
          lineTo(x0 + (k + 1) * fw + sway, r.bottom); lineTo(x0 + k * fw + sway, r.bottom); close()
        }
        c.drawPath(path, p)
      }
      p.shader = null
      // gold tie-back
      val ty = r.top + r.height() * 0.55f
      c.drawRoundRect(RectF(x0 - 4 * s, ty, x0 + w + 4 * s, ty + 16 * s), 8 * s, 8 * s, fillP(Color.rgb(240, 190, 60)))
    }
    // valance with scallops
    val vh = r.height() * 0.11f
    c.drawRect(r.left - 10 * s, r.top - 6 * s, r.right + 10 * s, r.top + vh * 0.6f, fillP(red))
    val n = 8; val sw = (r.width() + 20 * s) / n
    for (i in 0 until n) c.drawArc(RectF(r.left - 10 * s + i * sw, r.top + vh * 0.2f, r.left - 10 * s + (i + 1) * sw, r.top + vh), 0f, 180f, true, fillP(red))
    c.drawRect(r.left - 10 * s, r.top + vh * 0.5f, r.right + 10 * s, r.top + vh * 0.58f, fillP(Color.rgb(240, 190, 60)))
    // wooden stage floor / booth ledge
    val fh = H * 0.045f
    p.shader = LinearGradient(0f, r.bottom - fh * 0.3f, 0f, r.bottom + fh, Color.rgb(176, 112, 60), Color.rgb(110, 64, 30), Shader.TileMode.CLAMP)
    p.style = Paint.Style.FILL
    c.drawRect(r.left - 14 * s, r.bottom - fh * 0.3f, r.right + 14 * s, r.bottom + fh, p)
    p.shader = null
    c.drawRect(r.left - 14 * s, r.bottom - fh * 0.3f, r.right + 14 * s, r.bottom - fh * 0.3f + 6 * s, fillP(Color.rgb(240, 190, 60)))
    // outer frame edge
    c.drawRect(r, lineP(Color.rgb(240, 190, 60), 6 * s))
  }

  /** Where the two hosts stand (in front of the stage) and how tall they are. */
  fun hostSpot(i: Int): Triple<Float, Float, Float> = if (portrait)
    Triple(W * (if (i == 0) 0.26f else 0.74f), H * 0.36f, H * 1.035f)
  else Triple(W * (if (i == 0) 0.095f else 0.905f), H * 0.66f, H * 1.03f)

  /** Booth front panel in front of the hosts (hides their lower bodies like real puppets). */
  fun boothFront(c: Canvas) {
    val top = if (portrait) H * 0.935f else H * 0.94f
    p.shader = LinearGradient(0f, top, 0f, H.toFloat(), Color.rgb(196, 30, 58), Color.rgb(120, 14, 34), Shader.TileMode.CLAMP)
    p.style = Paint.Style.FILL
    c.drawRect(0f, top, W.toFloat(), H.toFloat(), p)
    p.shader = null
    c.drawRect(0f, top, W.toFloat(), top + 7 * s, fillP(Color.rgb(240, 190, 60)))
    val star = fillP(Color.argb(200, 255, 220, 120))
    for (i in 0 until 7) c.drawCircle(W * (i + 0.5f) / 7, top + (H - top) * 0.55f, 5 * s, star)
  }
}
