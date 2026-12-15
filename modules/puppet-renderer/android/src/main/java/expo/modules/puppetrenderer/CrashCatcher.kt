package expo.modules.puppetrenderer

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.os.Process
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import kotlin.system.exitProcess

/**
 * Starts before the app itself. If the app crashes, the full error is saved and shown on a
 * separate screen (in its own process) with Copy / Share buttons, instead of the app just closing.
 */
class CrashCatcher : ContentProvider() {
  override fun onCreate(): Boolean {
    val ctx = context?.applicationContext ?: return true
    val previous = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      try {
        val sw = StringWriter()
        error.printStackTrace(PrintWriter(sw))
        val report = buildString {
          append("Mia Studio crash report\n")
          append("Phone: ${Build.MANUFACTURER} ${Build.MODEL}\n")
          append("Android: ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})\n")
          append("CPU: ${Build.SUPPORTED_ABIS.joinToString()}\n")
          append("Thread: ${thread.name}\n\n")
          append(sw.toString().take(12000))
        }
        File(ctx.filesDir, "last_crash.txt").writeText(report)
        ctx.startActivity(Intent(ctx, CrashActivity::class.java)
          .putExtra("report", report)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
      } catch (_: Throwable) {
        previous?.uncaughtException(thread, error)
      }
      Process.killProcess(Process.myPid())
      exitProcess(10)
    }
    return true
  }

  override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?): Cursor? = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, s: String?, a: Array<out String>?): Int = 0
  override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?): Int = 0

  companion object {
    fun lastCrash(ctx: Context): String? = File(ctx.filesDir, "last_crash.txt").takeIf { it.exists() }?.readText()
  }
}
