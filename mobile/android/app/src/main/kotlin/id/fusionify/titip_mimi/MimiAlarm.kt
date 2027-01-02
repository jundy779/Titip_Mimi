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
        private const val focusId = "__mimi_focus__"

        // Separate from the agenda schedule, including its Done/Snooze actions.
        fun syncFocus(c: Context, at: Long, rest: Boolean) {
            val prefs = store(c)
            val old = prefs.getLong("focusAt", 0L)
            val alarms = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (at <= System.currentTimeMillis()) {
                alarms.cancel(alarm(c, focusId))
                manager.cancel(focusId, 1)
                check(prefs.edit().remove("focusAt").remove("focusRest").commit())
                return
            }
            // Replacing the same PendingIntent is idempotent, also after boot.
            if (old != at || rest != prefs.getBoolean("focusRest", false)) manager.cancel(focusId, 1)
            alarms.cancel(alarm(c, focusId))
            check(prefs.edit().remove("focusAt").remove("focusRest").commit())
            check(prepare(c))
            check(prefs.edit().putLong("focusAt", at).putBoolean("focusRest", rest).commit())
            set(c, focusId, at)
        }
        const val actionDone = "id.fusionify.titip_mimi.DONE"
        const val actionSnooze = "id.fusionify.titip_mimi.SNOOZE"
        const val snoozeMs = 10 * 60 * 1000L
        // Live Updates: kapsul hitung mundur di status bar (Android 16 QPR1+), 30 menit sebelum agenda.
        const val livePrefix = "live:"
        const val liveChannel = "mimi_live"
        const val liveLeadMs = 30 * 60 * 1000L
        // Saat Android menyembunyikan konten sensitif, jangan bawa judul, nominal atau aksi.
        @Suppress("DEPRECATION")
        private fun publicReminder(c: Context, channel: String): Notification {
            val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, channel)
                else Notification.Builder(c)
            return builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("Titip Mimi")
                .setContentText("Buka kunci untuk melihat pengingat.")
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .build()
        }

        private fun liveStore(c: Context) = JSONObject(store(c).getString("live", "{}") ?: "{}")

        fun syncLive(c: Context, items: List<Map<String, Any?>>) {
            val old = liveStore(c)
            val fresh = JSONObject()
            for (item in items) {
                val id = item["id"] as? String ?: continue
                val at = (item["at"] as? Number)?.toLong() ?: continue
                fresh.put(id, JSONObject().put("title", item["title"] as? String ?: "Agenda").put("at", at))
            }
            val manager = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val notifications = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            for (id in old.keys()) {
                val was = old.getJSONObject(id)
                if (!fresh.has(id) || fresh.getJSONObject(id).toString() != was.toString()) {
                    manager.cancel(alarm(c, livePrefix + id))
                    notifications.cancel(livePrefix + id, 2)
                }
            }
            val now = System.currentTimeMillis()
            for (id in fresh.keys()) {
                val item = fresh.getJSONObject(id)
                if (old.optJSONObject(id)?.toString() == item.toString()) continue
                val at = item.getLong("at")
                if (at <= now) continue
                if (at - liveLeadMs <= now) showLive(c, id, item) else set(c, livePrefix + id, at - liveLeadMs)
            }
            store(c).edit().putString("live", fresh.toString()).commit()
        }

        fun cancelLive(c: Context, id: String) {
            (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(livePrefix + id, 2)
        }

        private fun showLive(c: Context, id: String, item: JSONObject) {
            val at = item.getLong("at")
            val left = at - System.currentTimeMillis()
            if (left <= 0) return
            val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) {
                // Tidak boleh IMPORTANCE_MIN agar bisa jadi Live Update; LOW supaya diam.
                manager.createNotificationChannel(NotificationChannel(liveChannel, "Hitung mundur agenda", NotificationManager.IMPORTANCE_LOW))
            }
            if (Build.VERSION.SDK_INT >= 24 && !manager.areNotificationsEnabled()) return
            val tap = PendingIntent.getActivity(c, 3, Intent(c, MainActivity::class.java)
                .setData(identity(id)).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP), flags)
            @Suppress("DEPRECATION")
            val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, liveChannel)
                else Notification.Builder(c).setPriority(Notification.PRIORITY_LOW)
            builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(publicReminder(c, liveChannel))
                .setContentTitle(item.optString("title", "Agenda"))
                .setContentText("Sebentar lagi ♡ Mimi hitung mundur buat kamu")
                .setContentIntent(tap)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setWhen(at).setShowWhen(true)
                .setUsesChronometer(true)
                .setCategory(Notification.CATEGORY_EVENT)
            if (Build.VERSION.SDK_INT >= 24) builder.setChronometerCountDown(true)
            if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(left + 60_000)
            // Minta dijadikan Live Update (kapsul status bar). Android lama mengabaikannya.
            // Notification.EXTRA_REQUEST_PROMOTED_ONGOING belum ada di SDK 36 yang dipakai build.
            // Nilainya dari kode Android (AOSP): "android.requestPromotedOngoing"; nama lama ikut diisi.
            builder.extras.putBoolean("android.requestPromotedOngoing", true)
            builder.extras.putBoolean("android.REQUEST_PROMOTED_ONGOING", true)
            manager.notify(livePrefix + id, 2, builder.build())
        }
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
            val at = System.currentTimeMillis()
            val schedule = current(context)
            if (!schedule.has(id) || schedule.getLong(id) > at) return
            val snooze = intent.action == actionSnooze
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(id, 1)
            cancelLive(context, id)
            MimiInbox.record(context, id, if (snooze) "snooze" else "done", at)
            // BOOT_COMPLETED juga harus memulihkan penundaan ketika Flutter belum dibuka.
            if (snooze) schedule.put(id, at + snoozeMs) else schedule.remove(id)
            store(context).edit().putString("schedule", schedule.toString()).commit()
            if (snooze) set(context, id, at + snoozeMs)
            return
        }
        val schedule = current(context)
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            val focusAt = store(context).getLong("focusAt", 0L)
            if (focusAt > System.currentTimeMillis()) set(context, focusId, focusAt)
            for (id in schedule.keys()) {
                val time = schedule.getLong(id)
                if (time > System.currentTimeMillis()) set(context, id, time)
            }
            val live = liveStore(context)
            for (id in live.keys()) {
                val at = live.getJSONObject(id).getLong("at")
                val now = System.currentTimeMillis()
                if (at - liveLeadMs > now) set(context, livePrefix + id, at - liveLeadMs)
                else if (at > now) showLive(context, id, live.getJSONObject(id))
            }
            return
        }
        val id = intent.data?.lastPathSegment ?: return
        if (id.startsWith(livePrefix)) {
            val real = id.removePrefix(livePrefix)
            liveStore(context).optJSONObject(real)?.let { showLive(context, real, it) }
            return
        }
        // Waktunya tiba: kapsul hitung mundur diganti notifikasi pengingat.
        cancelLive(context, id)
        val focus = if (id == focusId) {
            val prefs = store(context)
            val deadline = prefs.getLong("focusAt", 0L)
            if (deadline <= 0 || deadline > System.currentTimeMillis()) return
            val rest = prefs.getBoolean("focusRest", false)
            prefs.edit().remove("focusAt").remove("focusRest").commit()
            if (rest) Pair("Istirahat selesai", "Mau lanjut fokus? Mimi siap menemani.")
            else Pair("Fokus selesai", "Yuk, regangkan badan dan istirahat sebentar.")
        } else null
        if (focus == null && id != testId && (!schedule.has(id) || schedule.getLong(id) > System.currentTimeMillis())) return
        if (!prepare(context)) return
        val tap = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java)
            .setData(identity(id)).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP), flags)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, channelId)
            else Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH)
        // Jaga diri ("care:water-09:00:2026-11-29") punya judul dan kalimatnya sendiri, sama dengan web.
        val care = focus ?: careText[if (id.startsWith("care:")) id.removePrefix("care:").substringBefore('-') else ""]
        // Tagihan langganan ("bill:<id>:3"): kalimatnya dari aplikasi, tanpa tombol Selesai/Tunda.
        val bill = if (id.startsWith("bill:")) context.getSharedPreferences("mimi_labels", Context.MODE_PRIVATE).getString(id, null)
            ?: "Ada tagihan langganan sebentar lagi. Cek kartu akunmu, ya." else null
        // Acara Luma ("luma:<id>:h28" dan seterusnya): kalimat dari aplikasi, baris pertama jadi judul.
        val lumaLabel = if (id.startsWith("luma:") || id.startsWith("calendar:")) context.getSharedPreferences("mimi_labels", Context.MODE_PRIVATE).getString(id, null)
            ?: "Pengingat acara ♡\nKetuk untuk melihat acaranya." else null
        val lumaTitle = lumaLabel?.substringBefore('\n')
        val luma = lumaLabel?.substringAfter('\n', "Ketuk untuk melihat acaranya.")
        // Agenda (bukan jaga diri, bukan tagihan, bukan Luma, bukan tes) dapat tombol Selesai dan Tunda 10 menit.
        if (care == null && bill == null && luma == null && id != testId) {
            fun button(action: String) = PendingIntent.getBroadcast(context, if (action == actionDone) 1 else 2,
                Intent(context, MimiAlarm::class.java).setAction(action).setData(identity(id)), flags)
            @Suppress("DEPRECATION")
            builder.addAction(Notification.Action.Builder(0, "Selesai ♡", button(actionDone)).build())
                .addAction(Notification.Action.Builder(0, "Tunda 10 menit", button(actionSnooze)).build())
        }
        manager.notify(id, 1, builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(publicReminder(context, channelId))
            .setContentTitle(care?.first ?: if (bill != null) "Tagihan langganan" else if (luma != null) lumaTitle else if (id == testId) "Tes pengingat Mimi" else "Mimi mau ingetin ♡")
            .setContentText(care?.second ?: bill ?: luma ?: "Ketuk untuk membuka Agenda.")
            .setStyle(Notification.BigTextStyle().bigText(care?.second ?: bill ?: luma ?: "Ketuk untuk membuka Agenda."))
            .setContentIntent(tap).setAutoCancel(true).build())
    }
}
