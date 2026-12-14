package expo.modules.puppetrenderer

import android.app.Activity
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.FileProvider
import java.io.File

/** Hands a finished video to YouTube / Instagram / WhatsApp (or the system chooser). No sign-in, no API quota. */
object Share {
  fun installed(ctx: Context, pkg: String) = try {
    ctx.packageManager.getPackageInfo(pkg, 0); true
  } catch (e: PackageManager.NameNotFoundException) { false }

  /** @return "ok", or "not_installed" when the requested app is missing. */
  fun video(ctx: Context, activity: Activity?, path: String, pkg: String?, title: String, text: String): String {
    val file = File(path.removePrefix("file://"))
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".puppet.files", file)
    val send = Intent(Intent.ACTION_SEND).apply {
      type = "video/mp4"
      putExtra(Intent.EXTRA_STREAM, uri)
      putExtra(Intent.EXTRA_TITLE, title)
      putExtra(Intent.EXTRA_SUBJECT, title)
      if (text.isNotBlank()) putExtra(Intent.EXTRA_TEXT, text)
      clipData = ClipData.newRawUri(title, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val launch = if (pkg != null) {
      if (!installed(ctx, pkg)) return "not_installed"
      send.setPackage(pkg)
    } else Intent.createChooser(send, title)
    if (activity != null) activity.startActivity(launch)
    else ctx.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    return "ok"
  }
}
