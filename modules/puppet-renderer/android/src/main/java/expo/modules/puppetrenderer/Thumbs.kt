package expo.modules.puppetrenderer

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.media.MediaMetadataRetriever
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min

/** Thumbnail maker: grab frames from a video and compose a bold, readable YouTube thumbnail. */
object Thumbs {
  /** Saves the frame at [sec] as JPEG; returns the path. */
  fun frameAt(video: String, sec: Double, out: String, maxSide: Int = 720): String {
    val r = MediaMetadataRetriever()
    try {
      r.setDataSource(video.removePrefix("file://"))
      val bmp = r.getFrameAtTime((sec * 1e6).toLong(), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        ?: throw IllegalStateException("Could not read a frame")
      val k = min(1f, maxSide / max(bmp.width, bmp.height).toFloat())
      val small = if (k < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * k).toInt(), (bmp.height * k).toInt(), true) else bmp
      FileOutputStream(out).use { small.compress(Bitmap.CompressFormat.JPEG, 88, it) }
      return out
    } finally { r.release() }
  }

  fun durationOf(video: String): Double {
    val r = MediaMetadataRetriever()
    return try {
      r.setDataSource(video.removePrefix("file://"))
      (r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L) / 1000.0
    } finally { r.release() }
  }

  /**
   * json: { image, output, width, height, text, accent "#RRGGBB", layout: "bottom"|"top"|"left", badge?: "NEW" }
   */
  fun make(json: String): String {
    val o = JSONObject(json)
    val W = o.optInt("width", 1280); val H = o.optInt("height", 720)
    val out = o.getString("output").removePrefix("file://")
    val accent = try { Color.parseColor(o.optString("accent", "#FFD60A")) } catch (e: Exception) { Color.YELLOW }
    val layout = o.optString("layout", "bottom")
    val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    c.drawColor(Color.rgb(20, 20, 30))
    BitmapFactory.decodeFile(o.optString("image").removePrefix("file://"))?.let { src ->
      val k = max(W / src.width.toFloat(), H / src.height.toFloat())
      val m = Matrix().apply { postScale(k, k); postTranslate((W - src.width * k) / 2f, (H - src.height * k) / 2f) }
      c.drawBitmap(src, m, Paint(Paint.FILTER_BITMAP_FLAG))
    }
    // shading where the text goes
    val shade = Paint()
    when (layout) {
      "top" -> shade.shader = LinearGradient(0f, 0f, 0f, H * 0.6f, Color.argb(200, 0, 0, 0), Color.TRANSPARENT, Shader.TileMode.CLAMP)
      "left" -> shade.shader = LinearGradient(0f, 0f, W * 0.65f, 0f, Color.argb(210, 0, 0, 0), Color.TRANSPARENT, Shader.TileMode.CLAMP)
      else -> shade.shader = LinearGradient(0f, H * 0.35f, 0f, H.toFloat(), Color.TRANSPARENT, Color.argb(210, 0, 0, 0), Shader.TileMode.CLAMP)
    }
    c.drawRect(0f, 0f, W.toFloat(), H.toFloat(), shade)
    // big words, max 3 lines, auto-shrink
    val text = o.optString("text", "").trim().uppercase()
    val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD); strokeJoin = Paint.Join.ROUND }
    val boxW = if (layout == "left") W * 0.58f else W * 0.9f
    tp.textSize = min(W, H) * 0.19f
    var lines: List<String>
    while (true) {
      val ls = ArrayList<String>(); var cur = ""
      for (w in text.split(Regex("\\s+")).filter { it.isNotEmpty() }) {
        val t = if (cur.isEmpty()) w else "$cur $w"
        if (tp.measureText(t) > boxW && cur.isNotEmpty()) { ls.add(cur); cur = w } else cur = t
      }
      if (cur.isNotEmpty()) ls.add(cur)
      lines = ls
      if ((lines.size <= 3 && lines.all { tp.measureText(it) <= boxW }) || tp.textSize < min(W, H) * 0.06f) break
      tp.textSize *= 0.9f
    }
    val lh = tp.textSize * 1.08f
    var y = when (layout) {
      "top" -> H * 0.06f + tp.textSize
      "left" -> H / 2f - lh * (lines.size - 1) / 2f + tp.textSize * 0.35f
      else -> H * 0.94f - lh * (lines.size - 1)
    }
    lines.forEachIndexed { i, l ->
      val x = if (layout == "left") W * 0.05f else (W - tp.measureText(l)) / 2f
      tp.style = Paint.Style.STROKE; tp.strokeWidth = tp.textSize * 0.16f; tp.color = Color.BLACK
      c.drawText(l, x, y, tp)
      tp.style = Paint.Style.FILL; tp.color = if (i % 2 == 0) accent else Color.WHITE
      c.drawText(l, x, y, tp)
      y += lh
    }
    o.optString("badge").takeIf { it.isNotBlank() }?.let { badge ->
      val bp = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = H * 0.07f; typeface = Typeface.DEFAULT_BOLD; color = Color.WHITE }
      val bw = bp.measureText(badge) + H * 0.06f
      val r = RectF(W - bw - W * 0.03f, H * 0.04f, W - W * 0.03f, H * 0.04f + H * 0.11f)
      c.drawRoundRect(r, H * 0.02f, H * 0.02f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(220, 38, 38) })
      c.drawText(badge, r.left + H * 0.03f, r.bottom - H * 0.032f, bp)
    }
    File(out).parentFile?.mkdirs()
    FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.JPEG, 92, it) }
    return out
  }
}
