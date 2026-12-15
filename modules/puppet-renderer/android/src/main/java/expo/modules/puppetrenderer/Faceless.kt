package expo.modules.puppetrenderer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** Faceless / slideshow look: slow zoom-and-pan over each picture, soft crossfades, readable shading. */
class Faceless(private val W: Int, private val H: Int) {
  private val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val m = Matrix()
  private val palettes = arrayOf(
    intArrayOf(Color.rgb(37, 99, 235), Color.rgb(124, 58, 237)),
    intArrayOf(Color.rgb(219, 39, 119), Color.rgb(234, 88, 12)),
    intArrayOf(Color.rgb(5, 150, 105), Color.rgb(2, 132, 199)),
    intArrayOf(Color.rgb(79, 70, 229), Color.rgb(15, 23, 42)),
    intArrayOf(Color.rgb(202, 138, 4), Color.rgb(220, 38, 38)),
  )
  private val shade = Paint().apply {
    shader = LinearGradient(0f, H * 0.45f, 0f, H.toFloat(), Color.argb(0, 0, 0, 0), Color.argb(170, 0, 0, 0), Shader.TileMode.CLAMP)
  }

  private fun e(x: Float) = 0.5f - 0.5f * cos(PI.toFloat() * x.coerceIn(0f, 1f))

  /** Draws one picture with Ken Burns motion. k = 0..1 through the beat, variant picks the motion. */
  private fun picture(c: Canvas, bmp: Bitmap, k: Float, variant: Int, alpha: Int) {
    val cover = max(W / bmp.width.toFloat(), H / bmp.height.toFloat())
    val zoomIn = variant % 2 == 0
    val z = cover * (if (zoomIn) 1.04f + 0.12f * e(k) else 1.16f - 0.12f * e(k))
    val spareX = bmp.width * z - W; val spareY = bmp.height * z - H
    val dir = if (variant % 4 < 2) 1f else -1f
    val px = -spareX / 2f + dir * spareX * 0.35f * (e(k) - 0.5f)
    val py = -spareY / 2f + spareY * 0.2f * (e(k) - 0.5f)
    m.reset(); m.postScale(z, z); m.postTranslate(px, py)
    p.alpha = alpha
    c.drawBitmap(bmp, m, p)
    p.alpha = 255
  }

  private fun fallback(c: Canvas, variant: Int, t: Float) {
    val pal = palettes[variant % palettes.size]
    val g = Paint().apply { shader = LinearGradient(0f, 0f, W.toFloat(), H.toFloat(), pal[0], pal[1], Shader.TileMode.CLAMP) }
    c.drawRect(0f, 0f, W.toFloat(), H.toFloat(), g)
    val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(36, 255, 255, 255) }
    for (i in 0 until 7) {
      val r = min(W, H) * (0.10f + 0.05f * (i % 3))
      val x = W * ((i * 0.23f + 0.03f * sin(t * 0.4f + i)) % 1f)
      val y = H * ((i * 0.37f + 0.04f * cos(t * 0.3f + i * 2)) % 1f)
      c.drawCircle(x, y, r, dot)
    }
  }

  /**
   * @param cur picture for this beat (or null), prev picture of the previous beat for the crossfade
   */
  fun draw(c: Canvas, cur: Bitmap?, prev: Bitmap?, beatIndex: Int, lt: Float, dur: Float, t: Float) {
    val k = (lt / max(dur, 0.5f)).coerceIn(0f, 1f)
    c.drawColor(Color.BLACK)   // pictures with see-through parts must not show the last frame
    if (cur != null) picture(c, cur, k, beatIndex, 255) else fallback(c, beatIndex, t)
    val fade = 0.45f
    if (lt < fade && beatIndex > 0) {
      val a = (255 * (1f - lt / fade)).toInt().coerceIn(0, 255)
      if (prev != null) picture(c, prev, 1f, beatIndex - 1, a)
      else c.drawColor(Color.argb(a / 2, 0, 0, 0))
    }
    c.drawRect(0f, H * 0.45f, W.toFloat(), H.toFloat(), shade)
  }
}
