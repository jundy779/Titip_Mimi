package id.fusionify.titip_mimi

import android.app.*
import android.content.*
import android.net.Uri
import android.os.Build
import org.json.JSONObject

class MimiAlarm : BroadcastReceiver() {
    companion object {
        const val channelId = "mimi_agenda"
        const val testId = "__test__"
        const val actionDone = "id.fusionify.titip_mimi.DONE"
        const val actionSnooze = "id.fusionify.titip_mimi.SNOOZE"
        const val snoozeMs = 10 * 60 * 1000L
        private val careText = mapOf(
            "water" to Pair("Minum air ♡", "Minum dulu, yuk. Mimi juga lagi minum susu ♡"),
            "meal" to Pair("Makan ♡", "Udah waktunya makan. Kamu juga butuh diurus ♡"),
            "rest" to Pair("Istirahat sebentar ♡", "Regangkan badan sebentar, yuk. Mimi ikut menggeliat ♡"),
            "sleep" to Pair("Waktunya tidur ♡", "Udah malam. Titip sisa pikiran ke Mimi, terus istirahat ya ♡"),
        )
        private fun store(c: Context) = c.getSharedPreferences("agenda_alarms", Context.MODE_PRIVATE)
        private fun current(c: Context) = JSONObject(store(c).getString("schedule", "{}") ?: "{}")
        private fun identity(id: String) = Uri.Builder().scheme("mimi").authority("agenda").appendPath(id).build()
        private val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

        fun prepare(c: Context): Boolean {
            val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(NotificationChannel(channelId, "Pengingat agenda", NotificationManager.IMPORTANCE_HIGH))
                if (manager.getNotificationChannel(channelId).importance == NotificationManager.IMPORTANCE_NONE) return false
            }
            return Build.VERSION.SDK_INT < 24 || manager.areNotificationsEnabled()
        }

        private fun alarm(c: Context, id: String) = PendingIntent.getBroadcast(c, 0,
            Intent(c, MimiAlarm::class.java).setData(identity(id)), flags)

        // Alarm presisi bila diizinkan (USE_EXACT_ALARM di Android 13+, SCHEDULE_EXACT_ALARM di 12).
        // Bila tidak, jatuh ke alarm biasa yang bisa telat beberapa menit saat HP hemat baterai.
        fun canExact(c: Context): Boolean {
            val manager = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            return Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()
        }

        fun set(c: Context, id: String, at: Long) {
            val manager = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            try {
                if (canExact(c)) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c, id))
                else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c, id))
            } catch (e: SecurityException) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c, id))
            }
        }

        fun sync(c: Context, entries: Map<String, Number>, disable: Boolean) {
            val old = current(c)
            val manager = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val notifications = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            for (id in old.keys()) {
                if (id !in entries) {
                    manager.cancel(alarm(c, id))
                    notifications.cancel(id, 1)
                }
            }
            for ((id, time) in entries) {
                if (old.optLong(id) != time.toLong()) {
                    notifications.cancel(id, 1)
                    set(c, id, time.toLong())
                }
            }
            if (disable) {
                manager.cancel(alarm(c, testId))
                notifications.cancel(testId, 1)
            }
            check(store(c).edit().putString("schedule", JSONObject(entries).toString()).commit())
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        // Tombol Selesai / Tunda di notifikasi: dicatat untuk Flutter, tunda langsung dijadwalkan ulang.
        if (intent.action == actionDone || intent.action == actionSnooze) {
            val id = intent.data?.lastPathSegment ?: return
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(id, 1)
            MimiInbox.record(context, id, if (intent.action == actionDone) "done" else "snooze")
            if (intent.action == actionSnooze) set(context, id, System.currentTimeMillis() + snoozeMs)
            return
        }
        val schedule = current(context)
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            for (id in schedule.keys()) {
                val time = schedule.getLong(id)
                if (time > System.currentTimeMillis()) set(context, id, time)
            }
            return
        }
        val id = intent.data?.lastPathSegment ?: return
        if (id != testId && (!schedule.has(id) || schedule.getLong(id) > System.currentTimeMillis())) return
        if (!prepare(context)) return
        val tap = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java)
            .setData(identity(id)).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP), flags)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, channelId)
            else Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH)
        // Jaga diri ("care:water-09:00:2026-11-29") punya judul dan kalimatnya sendiri, sama dengan web.
        val care = careText[if (id.startsWith("care:")) id.removePrefix("care:").substringBefore('-') else ""]
        // Agenda (bukan jaga diri, bukan tes) dapat tombol Selesai dan Tunda 10 menit.
        if (care == null && id != testId) {
            fun button(action: String) = PendingIntent.getBroadcast(context, if (action == actionDone) 1 else 2,
                Intent(context, MimiAlarm::class.java).setAction(action).setData(identity(id)), flags)
            @Suppress("DEPRECATION")
            builder.addAction(Notification.Action.Builder(0, "Selesai ♡", button(actionDone)).build())
                .addAction(Notification.Action.Builder(0, "Tunda 10 menit", button(actionSnooze)).build())
        }
        manager.notify(id, 1, builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(care?.first ?: if (id == testId) "Tes pengingat Mimi" else "Mimi mau ingetin ♡")
            .setContentText(care?.second ?: "Ketuk untuk membuka Agenda.").setContentIntent(tap).setAutoCancel(true).build())
    }
}
