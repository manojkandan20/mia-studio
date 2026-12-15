package expo.modules.puppetrenderer

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/** Plain Android screen (no React Native) that shows a crash report so it can be sent to the developer. */
class CrashActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val report = intent.getStringExtra("report") ?: CrashCatcher.lastCrash(this) ?: "No details."
    val dp = resources.displayMetrics.density
    val pad = (16 * dp).toInt()

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.parseColor("#FFFAF3"))
      setPadding(pad, pad * 2, pad, pad)
    }
    root.addView(TextView(this).apply {
      text = "Sorry, Mia Studio stopped"
      textSize = 22f
      setTypeface(typeface, Typeface.BOLD)
      setTextColor(Color.parseColor("#1E1A16"))
    })
    root.addView(TextView(this).apply {
      text = "Please tap \"Share report\" (or \"Copy\") and send it to the developer, so this can be fixed."
      textSize = 16f
      setTextColor(Color.parseColor("#574B42"))
      setPadding(0, pad / 2, 0, pad / 2)
    })
    val buttons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    buttons.addView(Button(this).apply {
      text = "Share report"
      setOnClickListener {
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
          .putExtra(Intent.EXTRA_SUBJECT, "Mia Studio crash report").putExtra(Intent.EXTRA_TEXT, report), "Share report"))
      }
    })
    buttons.addView(Button(this).apply {
      text = "Copy"
      setOnClickListener {
        (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Mia Studio crash", report))
        Toast.makeText(this@CrashActivity, "Copied", Toast.LENGTH_SHORT).show()
      }
    })
    buttons.addView(Button(this).apply {
      text = "Try again"
      setOnClickListener {
        packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        finish()
      }
    })
    root.addView(buttons)
    root.addView(ScrollView(this).apply {
      addView(TextView(this@CrashActivity).apply {
        text = report
        textSize = 12f
        typeface = Typeface.MONOSPACE
        setTextIsSelectable(true)
        setTextColor(Color.parseColor("#1E1A16"))
      })
    }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
    setContentView(root)
  }
}
