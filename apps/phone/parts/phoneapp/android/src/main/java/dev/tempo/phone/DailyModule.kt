package dev.tempo.phone

import android.app.*
import android.content.*
import android.speech.RecognizerIntent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.io.File

private const val channel = "tempo.checkin"
private const val speech = 4839
// A restored preferences file is not evidence of a scheduled alarm.
// Keep the installation marker outside Android backups.
@Synchronized private fun store(c: Context): SharedPreferences {
  val prefs = c.getSharedPreferences(channel, Context.MODE_PRIVATE)
  val marker = File(c.noBackupFilesDir, channel)
  if (!marker.exists()) {
    check(prefs.edit().clear().commit())
    check(marker.createNewFile())
  }
  return prefs
}
private fun alarm(c: Context, id: String) = PendingIntent.getBroadcast(
  c, 0, Intent(c, DailyAlarm::class.java).setAction(id), PendingIntent.FLAG_IMMUTABLE
)

private const val lateLimit = 75L * 60 * 1000

private fun schedule(c: Context, id: String, due: Long) {
  val manager = requireNotNull(c.getSystemService(NotificationManager::class.java))
  if (android.os.Build.VERSION.SDK_INT >= 26) {
    manager.createNotificationChannel(NotificationChannel(channel, "Check-ins", NotificationManager.IMPORTANCE_DEFAULT))
    check(requireNotNull(manager.getNotificationChannel(channel)).importance != NotificationManager.IMPORTANCE_NONE)
  }
  check(manager.areNotificationsEnabled())
  requireNotNull(c.getSystemService(AlarmManager::class.java))
    .setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, alarm(c, id))
}

// Reusing the PendingIntent replaces the old alarm. Never replay a backlog.
@Synchronized private fun restoreAlarms(c: Context) {
  val now = System.currentTimeMillis()
  for ((id, value) in store(c).all) {
    if (!id.startsWith("tempo.") || value !is Long || value <= now) continue
    runCatching { schedule(c, id, value) }
  }
}

class DailyBoot : BroadcastReceiver() {
  override fun onReceive(c: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) restoreAlarms(c)
  }
}

class DailyAlarm : BroadcastReceiver() {
  override fun onReceive(c: Context, intent: Intent) {
    val id = intent.action ?: return
    val due = store(c).all[id] as? Long ?: return
    val age = System.currentTimeMillis() - due
    if (due <= 0 || age < 0) return
    if (age > lateLimit) {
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
    AsyncFunction("restore") { restoreAlarms(context) }
    AsyncFunction("schedule") { id: String, at: Double ->
      val c = context
      val prefs = store(c)
      schedule(c, id, at.toLong())
      prefs.edit().putLong(id, at.toLong()).apply()
    }
    AsyncFunction("list") {
      store(context).all.mapNotNull { (id, value) ->
        if (id.startsWith("tempo.") && value is Long) mapOf("id" to id, "at" to value) else null
      }
    }
    AsyncFunction("cancel") { id: String ->
      val c = context
      store(c).edit().remove(id).apply()
      requireNotNull(c.getSystemService(AlarmManager::class.java)).cancel(alarm(c,id))
      c.getSystemService(NotificationManager::class.java)?.cancel(id,1)
    }
  }
}
