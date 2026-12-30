package dev.tempo.phone

import android.app.*
import android.content.*
import android.speech.RecognizerIntent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

private const val channel = "tempo.checkin"
private const val speech = 4839
private fun store(c: Context) = c.getSharedPreferences(channel, Context.MODE_PRIVATE)
private fun alarm(c: Context, id: String) = PendingIntent.getBroadcast(
  c, 0, Intent(c, DailyAlarm::class.java).setAction(id), PendingIntent.FLAG_IMMUTABLE
)

class DailyAlarm : BroadcastReceiver() {
  override fun onReceive(c: Context, intent: Intent) {
    val id = intent.action ?: return
    val due = store(c).getLong(id, 0L)
    val age = System.currentTimeMillis() - due
    if (due <= 0 || age < 0) return
    if (age > 300000) {
      store(c).edit().remove(id).apply()
      return
    }
    store(c).edit().putLong(id, -due).apply()
    val manager = c.getSystemService(NotificationManager::class.java) ?: return
    if (!manager.areNotificationsEnabled()) return
    val launch = c.packageManager.getLaunchIntentForPackage(c.packageName) ?: return
    launch.action = id
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val open = PendingIntent.getActivity(c, 0, launch, PendingIntent.FLAG_IMMUTABLE)
    val builder = if (android.os.Build.VERSION.SDK_INT >= 26) Notification.Builder(c, channel)
      else Notification.Builder(c)
    manager.notify(id, 1, builder.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle("Tempo").setContentText("Time to check in.")
      .setContentIntent(open).setAutoCancel(true).build())
  }
}

class DailyModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private var pending: Promise? = null
  override fun definition() = ModuleDefinition {
    Name("TempoDaily")
    Function("uuid") { UUID.randomUUID().toString() }
    OnNewIntent { intent ->
      if (intent.action?.startsWith("tempo.") == true) appContext.currentActivity?.intent = intent
    }
    AsyncFunction("takeTap") {
      val intent = appContext.currentActivity?.intent
      val action = intent?.action
      if (action != null && action.startsWith("tempo.")) {
        intent.action = Intent.ACTION_MAIN
        action
      } else null
    }
    AsyncFunction("listen") { promise: Promise ->
      check(pending == null)
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      pending = promise
      try {
        requireNotNull(appContext.currentActivity).startActivityForResult(intent, speech)
      } catch (error: Exception) {
        pending = null
        promise.reject("VOICE", "Use keyboard dictation instead.", error)
      }
    }
    OnActivityResult { _, (code, result, data) ->
      if (code == speech) {
        val words = if (result == Activity.RESULT_OK)
          data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() else null
        pending?.resolve(words ?: "")
        pending = null
      }
    }
    AsyncFunction("schedule") { id: String, at: Double ->
      val c = context
      val manager = requireNotNull(c.getSystemService(NotificationManager::class.java))
      check(manager.areNotificationsEnabled())
      if (android.os.Build.VERSION.SDK_INT >= 26) {
        manager.createNotificationChannel(NotificationChannel(channel, "Check-ins", NotificationManager.IMPORTANCE_DEFAULT))
        check(requireNotNull(manager.getNotificationChannel(channel)).importance != NotificationManager.IMPORTANCE_NONE)
      }
      requireNotNull(c.getSystemService(AlarmManager::class.java)).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toLong(), alarm(c, id))
      store(c).edit().putLong(id, at.toLong()).apply()
    }
    AsyncFunction("list") {
      store(context).all.map { (id, value) -> mapOf("id" to id, "at" to value) }
    }
    AsyncFunction("cancel") { id: String ->
      val c = context
      store(c).edit().remove(id).apply()
      requireNotNull(c.getSystemService(AlarmManager::class.java)).cancel(alarm(c,id))
      c.getSystemService(NotificationManager::class.java)?.cancel(id,1)
    }
  }
}
