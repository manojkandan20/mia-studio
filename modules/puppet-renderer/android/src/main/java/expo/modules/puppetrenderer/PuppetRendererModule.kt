package expo.modules.puppetrenderer

import android.graphics.Color
import android.os.Bundle
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

class PuppetRendererModule : Module() {
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var current: Renderer? = null

  private val context get() = appContext.reactContext ?: throw IllegalStateException("No Android context")

  override fun definition() = ModuleDefinition {
    Name("PuppetRenderer")
    Events("onProgress")

    /** Render a whole video from the JSON spec. Resolves with the MP4 path. */
    AsyncFunction("renderVideo") { specJson: String, promise: Promise ->
      worker.execute {
        try {
          val spec = VideoSpec.parse(specJson)
          val r = Renderer(context, spec) { stage, value ->
            sendEvent("onProgress", Bundle().apply { putString("stage", stage); putDouble("progress", value) })
          }
          current = r
          promise.resolve(r.run())
        } catch (e: Throwable) {
          promise.reject("ERR_RENDER", e.message ?: e.toString(), e)
        } finally { current = null }
      }
    }

    Function("cancel") { current?.cancelled = true }

    AsyncFunction("removeBackground") { inPath: String, outPath: String, promise: Promise ->
      worker.execute {
        try { promise.resolve(Imaging.removeBackground(strip(inPath), strip(outPath))) }
        catch (e: Throwable) { promise.reject("ERR_CUTOUT", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("drawCritter") { kind: String, color: String, outPath: String, promise: Promise ->
      worker.execute {
        try {
          val c = try { Color.parseColor(color) } catch (e: IllegalArgumentException) { Color.rgb(240, 160, 60) }
          promise.resolve(Imaging.drawCritter(kind, c, strip(outPath)))
        } catch (e: Throwable) { promise.reject("ERR_CRITTER", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("listVoices") { language: String, promise: Promise ->
      worker.execute {
        try {
          val t = Tts(context, language)
          val list = t.voices().map { mapOf("name" to it.first, "locale" to it.second) }
          t.shutdown(); promise.resolve(list)
        } catch (e: Throwable) { promise.reject("ERR_TTS", e.message ?: e.toString(), e) }
      }
    }
  }

  private fun strip(p: String) = p.removePrefix("file://")
}
