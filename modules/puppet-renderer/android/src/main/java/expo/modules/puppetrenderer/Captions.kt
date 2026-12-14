package expo.modules.puppetrenderer

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import kotlin.math.max
import kotlin.math.min

/**
 * Big, readable "creator style" captions: a few words at a time, the word being spoken
 * highlighted in the accent colour, thick outline so they read on any picture.
 * Works for any script Android can render (Latin, Devanagari, Tamil, Telugu, ...).
 */
class Captions(private val W: Int, private val H: Int) {
  private val portrait = H > W
  private val s = min(W, H) / 720f
  private val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    strokeJoin = Paint.Join.ROUND
  }

  /** Splits text into words with a time weight per word (longer words take longer to say). */
  private fun weights(words: List<String>): FloatArray {
    val w = FloatArray(words.size) { max(2, words[it].length).toFloat() + 1.5f }
    val sum = w.sum(); var acc = 0f
    return FloatArray(words.size) { acc += w[it] / sum; acc }
  }

  /**
   * @param spoken 0..1, how far through the line the voice is
   * @param yFrac vertical centre of the caption block as a fraction of the height
   */
  fun bold(c: Canvas, text: String, spoken: Float, accent: Int, yFrac: Float = if (portrait) 0.66f else 0.80f, alpha: Float = 1f) {
    val words = text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
    if (words.isEmpty() || alpha <= 0.01f) return
    tp.textSize = (if (portrait) 64f else 56f) * s
    val maxW = W * 0.86f
    // pages of up to 2 lines that fit the width
    val pages = ArrayList<IntRange>()
    var i = 0
    while (i < words.size) {
      var lines = 1; var lineW = 0f; var j = i
      while (j < words.size) {
        val ww = tp.measureText(words[j] + " ")
        if (lineW + ww > maxW && lineW > 0) { if (lines == 2) break; lines++; lineW = 0f }
        lineW += ww; j++
        if (j - i >= (if (portrait) 6 else 9)) break
      }
      pages.add(i until max(j, i + 1)); i = max(j, i + 1)
    }
    val ends = weights(words)
    val cur = ends.indexOfFirst { it >= spoken.coerceIn(0f, 1f) }.let { if (it < 0) words.size - 1 else it }
    val page = pages.first { cur in it }
    // lay out the page into lines
    val lines = ArrayList<List<Int>>(); var line = ArrayList<Int>(); var lw = 0f
    for (k in page) {
      val ww = tp.measureText(words[k] + " ")
      if (lw + ww > maxW && line.isNotEmpty()) { lines.add(line); line = ArrayList(); lw = 0f }
      line.add(k); lw += ww
    }
    if (line.isNotEmpty()) lines.add(line)
    val lh = tp.textSize * 1.32f
    var y = H * yFrac - lh * (lines.size - 1) / 2f + tp.textSize * 0.35f
    val a = (255 * alpha.coerceIn(0f, 1f)).toInt()
    for (l in lines) {
      val total = l.sumOf { tp.measureText(words[it] + " ").toDouble() }.toFloat() - tp.measureText(" ")
      var x = (W - total) / 2f
      for (k in l) {
        val word = words[k]
        val ww = tp.measureText(word)
        if (k == cur) {   // soft pill behind the spoken word
          tp.style = Paint.Style.FILL; tp.color = Color.argb(a * 200 / 255, 0, 0, 0)
          c.drawRoundRect(RectF(x - 10 * s, y - tp.textSize * 0.95f, x + ww + 10 * s, y + tp.textSize * 0.3f), 16 * s, 16 * s, tp)
        }
        tp.style = Paint.Style.STROKE; tp.strokeWidth = tp.textSize * 0.16f; tp.color = Color.argb(a, 0, 0, 0)
        c.drawText(word, x, y, tp)
        tp.style = Paint.Style.FILL
        tp.color = if (k == cur) Color.argb(a, Color.red(accent), Color.green(accent), Color.blue(accent)) else Color.argb(a, 255, 255, 255)
        c.drawText(word, x, y, tp)
        x += tp.measureText("$word ")
      }
      y += lh
    }
  }

  /** A short headline at the top (hook / title), with outline, shrunk to fit. */
  fun headline(c: Canvas, text: String, accent: Int, alpha: Float) {
    if (text.isBlank() || alpha <= 0.01f) return
    tp.textSize = (if (portrait) 76f else 64f) * s
    val maxW = W * 0.9f
    val words = text.split(" ")
    var lines: List<String>
    while (true) {
      val ls = ArrayList<String>(); var cur = ""
      for (w in words) { val t = if (cur.isEmpty()) w else "$cur $w"; if (tp.measureText(t) > maxW && cur.isNotEmpty()) { ls.add(cur); cur = w } else cur = t }
      if (cur.isNotEmpty()) ls.add(cur)
      lines = ls
      if (lines.size <= 3 || tp.textSize < 30 * s) break
      tp.textSize *= 0.9f
    }
    val a = (255 * alpha.coerceIn(0f, 1f)).toInt()
    var y = H * (if (portrait) 0.14f else 0.16f)
    tp.textAlign = Paint.Align.CENTER
    for (l in lines.take(3)) {
      tp.style = Paint.Style.STROKE; tp.strokeWidth = tp.textSize * 0.18f; tp.color = Color.argb(a, 0, 0, 0)
      c.drawText(l, W / 2f, y, tp)
      tp.style = Paint.Style.FILL; tp.color = Color.argb(a, Color.red(accent), Color.green(accent), Color.blue(accent))
      c.drawText(l, W / 2f, y, tp)
      y += tp.textSize * 1.2f
    }
    tp.textAlign = Paint.Align.LEFT
  }
}
