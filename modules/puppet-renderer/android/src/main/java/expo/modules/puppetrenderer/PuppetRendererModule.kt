package expo.modules.puppetrenderer

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

class PuppetRendererModule : Module() {
  private val worker = Executors.newSingleThreadExecutor()
  private val quick = Executors.newSingleThreadExecutor()
  @Volatile private var cancelHook: (() -> Unit)? = null

  private val context get() = appContext.reactContext ?: throw IllegalStateException("No Android context")

  /** Runs a long render with a foreground notification and progress events. */
  private fun longJob(title: String, promise: Promise, code: String, job: ((String, Double) -> Unit) -> String) {
    worker.execute {
      val ctx = context
      RenderService.start(ctx, title)
      var lastPct = -1
      val progress = { stage: String, value: Double ->
        sendEvent("onProgress", Bundle().apply { putString("stage", stage); putDouble("progress", value) })
        val pct = when (stage) { "voices" -> 5 + value * 10; "music" -> 16.0; "frames" -> 20 + value * 79; else -> 100.0 }.toInt()
        if (pct != lastPct) { lastPct = pct; RenderService.update(ctx, title, pct) }
      }
      try {
        promise.resolve(job(progress))
      } catch (e: Throwable) {
        promise.reject(code, e.message ?: e.toString(), e)
      } finally {
        cancelHook = null
        RenderService.stop(ctx)
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("PuppetRenderer")
    Events("onProgress")

    /** Cartoon or faceless video from the JSON spec. Resolves with the MP4 path. */
    AsyncFunction("renderVideo") { specJson: String, promise: Promise ->
      longJob("Making your video", promise, "ERR_RENDER") { progress ->
        val r = Renderer(context, VideoSpec.parse(specJson), progress)
        cancelHook = { r.cancelled = true }
        r.run()
      }
    }

    /** Trims and joins the user's own clips. Resolves with the MP4 path. */
    AsyncFunction("renderClips") { specJson: String, promise: Promise ->
      longJob("Editing your clips", promise, "ERR_CLIPS") { progress ->
        val r = ClipRenderer(context, specJson, progress)
        cancelHook = { r.cancelled = true }
        r.run()
      }
    }

    Function("cancel") { cancelHook?.invoke() }

    AsyncFunction("removeBackground") { inPath: String, outPath: String, promise: Promise ->
      quick.execute {
        try { promise.resolve(Imaging.removeBackground(strip(inPath), strip(outPath))) }
        catch (e: Throwable) { promise.reject("ERR_CUTOUT", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("drawCritter") { kind: String, color: String, outPath: String, promise: Promise ->
      quick.execute {
        try {
          val c = try { Color.parseColor(color) } catch (e: IllegalArgumentException) { Color.rgb(240, 160, 60) }
          promise.resolve(Imaging.drawCritter(kind, c, strip(outPath)))
        } catch (e: Throwable) { promise.reject("ERR_CRITTER", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("listVoices") { language: String, promise: Promise ->
      quick.execute {
        try {
          val t = Tts(context, language)
          val list = t.voices().map { mapOf("name" to it.first, "locale" to it.second) }
          t.shutdown(); promise.resolve(list)
        } catch (e: Throwable) { promise.reject("ERR_TTS", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("frameAt") { video: String, sec: Double, outPath: String, promise: Promise ->
      quick.execute {
        try { promise.resolve(Thumbs.frameAt(video, sec, strip(outPath))) }
        catch (e: Throwable) { promise.reject("ERR_FRAME", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("duration") { video: String, promise: Promise ->
      quick.execute {
        try { promise.resolve(Thumbs.durationOf(video)) }
        catch (e: Throwable) { promise.reject("ERR_DURATION", e.message ?: e.toString(), e) }
      }
    }

    AsyncFunction("makeThumbnail") { specJson: String, promise: Promise ->
      quick.execute {
        try { promise.resolve(Thumbs.make(specJson)) }
        catch (e: Throwable) { promise.reject("ERR_THUMB", e.message ?: e.toString(), e) }
      }
    }

    Function("isInstalled") { pkg: String -> Share.installed(context, pkg) }

    /** Opens the target app's share screen with the video attached. pkg = null shows the system chooser. */
    Function("shareVideo") { path: String, pkg: String?, title: String, text: String ->
      Share.video(context, appContext.currentActivity, path, pkg, title, text)
    }

    /** Android 13+: asks once so the render progress notification can show. */
    Function("askNotifications") {
      val act = appContext.currentActivity
      if (Build.VERSION.SDK_INT >= 33 && act != null &&
        ContextCompat.checkSelfPermission(act, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        ActivityCompat.requestPermissions(act, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4712)
      }
    }
  }

  private fun strip(p: String) = p.removePrefix("file://")
}
