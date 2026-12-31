package expo.modules.shareintent

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ShareIntentModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TempoShareIntent")
    AsyncFunction("takeShare") {
      val activity = appContext.currentActivity ?: return@AsyncFunction null
      val intent = activity.intent ?: return@AsyncFunction null
      if (intent.action != Intent.ACTION_SEND) return@AsyncFunction null
      val text = intent.getStringExtra(Intent.EXTRA_TEXT)
      val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
      val mime = intent.type
      intent.action = Intent.ACTION_MAIN
      intent.removeExtra(Intent.EXTRA_TEXT)
      intent.removeExtra(Intent.EXTRA_STREAM)
      mapOf(
        "text" to text,
        "url" to text?.takeIf { it.startsWith("http://") || it.startsWith("https://") },
        "fileName" to stream?.lastPathSegment,
        "mime" to mime,
      )
    }
  }
}
