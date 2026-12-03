package id.fusionify.titip_mimi

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

// Widget "Mimi hari ini" di layar utama. Data dikirim aplikasi tiap titipan berubah
// (agenda yang belum selesai, jumlah yang belum selesai). Widget sendiri menentukan
// keadaan: ada yang kelewat, agenda berikutnya, atau santai, lalu memasang alarm ringan
// supaya berganti tepat saat agenda berikutnya tiba tanpa membuka aplikasi.
class MimiWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context)

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_TICK) refresh(context)
    }

    companion object {
        private const val PREFS = "mimi_widget"
        private const val ACTION_TICK = "id.fusionify.titip_mimi.WIDGET_TICK"
        private val days = arrayOf("Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab")
        private val months = arrayOf("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")

        fun save(context: Context, json: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply()
            refresh(context)
        }

        private data class Item(val title: String, val at: Long)

        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, MimiWidget::class.java))
            if (ids.isEmpty()) return
            val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", null)
            val items = mutableListOf<Item>()
            var open = 0
            try {
                if (raw != null) {
                    val o = JSONObject(raw)
                    open = o.optInt("open", 0)
                    val list = o.optJSONArray("items")
                    for (i in 0 until (list?.length() ?: 0)) {
                        val it = list!!.getJSONObject(i)
                        items.add(Item(it.optString("title"), it.optLong("at")))
                    }
                }
            } catch (_: Exception) { /* data rusak: tampilkan keadaan kosong */ }

            val now = System.currentTimeMillis()
            val late = items.filter { it.at <= now }
            val next = items.filter { it.at > now }.minByOrNull { it.at }
            val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
            val pose: Int
            val label: String
            val title: String
            when {
                late.isNotEmpty() -> {
                    pose = R.drawable.widget_mimi_remind
                    label = if (late.size == 1) "Ada yang kelewat" else "${late.size} yang kelewat"
                    title = late.maxByOrNull { it.at }!!.title
                }
                next != null -> {
                    pose = if (sameDay(next.at, now)) R.drawable.widget_mimi_planner else R.drawable.widget_mimi_welcome
                    label = "Berikutnya · ${whenText(next.at, now)}"
                    title = next.title
                }
                hour >= 21 || hour < 5 -> {
                    pose = R.drawable.widget_mimi_sleep
                    label = "Waktunya istirahat"
                    title = "Besok kita lanjut ♡"
                }
                else -> {
                    pose = if (open == 0) R.drawable.widget_mimi_celebrate else R.drawable.widget_mimi_welcome
                    label = "Hari ini santai"
                    title = "Belum ada agenda"
                }
            }
            val count = when (open) {
                0 -> "Semua beres ♡"
                else -> "$open titipan belum selesai"
            }

            for (id in ids) {
                val views = RemoteViews(context.packageName, R.layout.mimi_widget)
                views.setImageViewResource(R.id.widget_pose, pose)
                views.setTextViewText(R.id.widget_label, label)
                views.setTextViewText(R.id.widget_title, title)
                views.setTextViewText(R.id.widget_count, count)
                views.setContentDescription(R.id.widget_root, "$label. $title. $count")
                views.setContentDescription(R.id.widget_add, "Titip ke Mimi")
                views.setOnClickPendingIntent(R.id.widget_root, open(context, null, 1))
                views.setOnClickPendingIntent(R.id.widget_add, open(context, "mimi://shortcut/catatan", 2))
                manager.updateAppWidget(id, views)
            }
            scheduleTick(context, next?.at)
        }

        private fun open(context: Context, data: String?, code: Int): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                action = if (data != null) Intent.ACTION_VIEW else Intent.ACTION_MAIN
                if (data != null) this.data = Uri.parse(data)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            return PendingIntent.getActivity(context, 7300 + code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        // Alarm ringan (tidak membangunkan HP): widget berganti saat agenda berikutnya tiba,
        // atau paling lambat di pergantian hari.
        private fun scheduleTick(context: Context, nextAt: Long?) {
            val midnight = Calendar.getInstance().apply {
                add(Calendar.DAY_OF_YEAR, 1); set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 1); set(Calendar.SECOND, 0)
            }.timeInMillis
            val at = if (nextAt != null && nextAt < midnight) nextAt + 1000 else midnight
            val tick = PendingIntent.getBroadcast(context, 7310, Intent(context, MimiWidget::class.java).setAction(ACTION_TICK),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).set(AlarmManager.RTC, at, tick)
        }

        private fun sameDay(a: Long, b: Long): Boolean {
            val x = Calendar.getInstance().apply { timeInMillis = a }
            val y = Calendar.getInstance().apply { timeInMillis = b }
            return x.get(Calendar.YEAR) == y.get(Calendar.YEAR) && x.get(Calendar.DAY_OF_YEAR) == y.get(Calendar.DAY_OF_YEAR)
        }

        private fun whenText(at: Long, now: Long): String {
            val c = Calendar.getInstance().apply { timeInMillis = at }
            val clock = String.format(Locale.ROOT, "%02d.%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
            if (sameDay(at, now)) return clock
            if (sameDay(at, now + 86_400_000L)) return "Besok $clock"
            return "${days[c.get(Calendar.DAY_OF_WEEK) - 1]} ${c.get(Calendar.DAY_OF_MONTH)} ${months[c.get(Calendar.MONTH)]} $clock"
        }
    }
}
