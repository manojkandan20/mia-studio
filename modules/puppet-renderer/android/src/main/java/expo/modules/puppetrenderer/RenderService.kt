package expo.modules.puppetrenderer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Keeps the app alive while a video renders, with a progress notification,
 * so switching apps or locking the screen does not kill the export.
 */
class RenderService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val type = if (Build.VERSION.SDK_INT >= 35) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING
      else if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
    try {
      ServiceCompat.startForeground(this, ID, build(this, intent?.getStringExtra("title") ?: "Making your video", 0), type)
    } catch (e: Exception) {
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }

  companion object {
    private const val ID = 4711
    private const val CHANNEL = "render"

    private fun build(ctx: Context, title: String, pct: Int) = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setContentTitle(title)
      .setContentText(if (pct > 0) "$pct%" else "Starting…")
      .setProgress(100, pct, pct == 0)
      .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
      .build()

    private fun channel(ctx: Context) {
      if (Build.VERSION.SDK_INT >= 26) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null)
          nm.createNotificationChannel(NotificationChannel(CHANNEL, "Video rendering", NotificationManager.IMPORTANCE_LOW))
      }
    }

    fun start(ctx: Context, title: String) {
      channel(ctx)
      try {
        val i = Intent(ctx, RenderService::class.java).putExtra("title", title)
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
      } catch (_: Exception) { /* rendering still works while the app stays open */ }
    }

    fun update(ctx: Context, title: String, pct: Int) {
      try { ctx.getSystemService(NotificationManager::class.java).notify(ID, build(ctx, title, pct)) } catch (_: Exception) {}
    }

    fun stop(ctx: Context) {
      try { ctx.stopService(Intent(ctx, RenderService::class.java)) } catch (_: Exception) {}
    }
  }
}
