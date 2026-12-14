package expo.modules.puppetrenderer

import android.graphics.Color
import org.json.JSONObject

/** Everything the renderer needs, parsed from the JSON the app builds. */
data class VoiceSpec(val pitch: Float, val rate: Float, val voiceName: String?)

data class CharSpec(
  val id: String,
  val name: String,
  val image: String?,     // absolute path to a transparent PNG, or null to use a built-in critter
  val builtin: String?,   // e.g. "cat", "lion" — used when image is null
  val color: Int,
  val voice: VoiceSpec,
  val scale: Float
)

data class BeatSpec(
  val speaker: String,              // character id or "narrator"
  val text: String,
  val actions: Map<String, String>, // character id -> action
  val effect: String,
  val image: String? = null         // faceless style: picture shown behind this line
)

data class SceneSpec(val background: String, val bgImage: String?, val title: String?, val beats: List<BeatSpec>)

data class VideoSpec(
  val width: Int,
  val height: Int,
  val fps: Int,
  val output: String,
  val title: String,
  val subtitles: Boolean,
  val musicMood: String,
  val language: String,
  val narrator: VoiceSpec,
  val chars: List<CharSpec>,
  val scenes: List<SceneSpec>,
  val style: String = "cartoon",      // "cartoon" (puppets on a stage) or "faceless" (pictures + big captions)
  val captionStyle: String = "box",   // "box" (speaker box) or "bold" (big word-by-word captions)
  val musicVolume: Float = 1f,
  val accent: Int = Color.rgb(255, 214, 10),
  val theatre: Boolean = false,       // puppet-show stage with curtains
  val hosts: List<String> = emptyList() // character ids always on stage as storytellers (e.g. mia, arjun)
) {
  companion object {
    private fun voice(o: JSONObject?) = VoiceSpec(
      (o?.optDouble("pitch", 1.0) ?: 1.0).toFloat().coerceIn(0.4f, 2.2f),
      (o?.optDouble("rate", 1.0) ?: 1.0).toFloat().coerceIn(0.5f, 1.6f),
      o?.optString("voiceName")?.takeIf { it.isNotBlank() }
    )

    private fun color(s: String?, fallback: Int) = try {
      if (s.isNullOrBlank()) fallback else Color.parseColor(s)
    } catch (e: IllegalArgumentException) { fallback }

    fun parse(json: String): VideoSpec {
      val o = JSONObject(json)
      val ca = o.getJSONArray("characters")
      val chars = (0 until ca.length()).map { i ->
        val c = ca.getJSONObject(i)
        CharSpec(
          id = c.getString("id"),
          name = c.optString("name", c.getString("id")),
          image = c.optString("image").takeIf { it.isNotBlank() },
          builtin = c.optString("builtin").takeIf { it.isNotBlank() },
          color = color(c.optString("color"), Color.rgb(240, 160, 60)),
          voice = voice(c.optJSONObject("voice")),
          scale = c.optDouble("scale", 1.0).toFloat().coerceIn(0.4f, 1.6f)
        )
      }
      val sa = o.getJSONArray("scenes")
      val scenes = (0 until sa.length()).map { i ->
        val s = sa.getJSONObject(i)
        val ba = s.getJSONArray("beats")
        val beats = (0 until ba.length()).map { j ->
          val b = ba.getJSONObject(j)
          val acts = mutableMapOf<String, String>()
          b.optJSONObject("actions")?.let { a -> a.keys().forEach { k -> acts[k] = a.getString(k) } }
          BeatSpec(b.optString("speaker", "narrator"), b.optString("text", ""), acts, b.optString("effect", "none"),
            b.optString("image").takeIf { it.isNotBlank() })
        }
        SceneSpec(s.optString("background", "park"), s.optString("bgImage").takeIf { it.isNotBlank() },
          s.optString("title").takeIf { it.isNotBlank() }, beats)
      }
      return VideoSpec(
        width = o.optInt("width", 720), height = o.optInt("height", 1280), fps = o.optInt("fps", 24),
        output = o.getString("output"), title = o.optString("title", ""),
        subtitles = o.optBoolean("subtitles", true), musicMood = o.optString("music", "happy"),
        language = o.optString("language", "en-IN"), narrator = voice(o.optJSONObject("narrator")),
        chars = chars, scenes = scenes,
        style = o.optString("style", "cartoon"), captionStyle = o.optString("captionStyle", "box"),
        musicVolume = o.optDouble("musicVolume", 1.0).toFloat().coerceIn(0f, 2f),
        accent = color(o.optString("accent"), Color.rgb(255, 214, 10)),
        theatre = o.optBoolean("theatre", false),
        hosts = o.optJSONArray("hosts")?.let { a -> (0 until a.length()).map { a.getString(it) } } ?: emptyList()
      )
    }
  }
}
