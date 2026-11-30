package id.fusionify.titip_mimi

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

// Kiriman dari luar aplikasi: "Bagikan ke Titip Mimi", pintasan ikon, dan tombol di notifikasi.
// Semua diubah jadi data sederhana yang diambil Flutter lewat channel, lalu dihapus.
object MimiInbox {
    private const val maxFiles = 5
    private const val maxBytes = 20L * 1024 * 1024

    // Pintasan ikon: mimi://shortcut/<nama>
    fun shortcut(intent: Intent?): String? =
        intent?.data?.takeIf { it.scheme == "mimi" && it.host == "shortcut" }?.lastPathSegment

    // Isi "Bagikan": teks/tautan dan file (disalin ke cache aplikasi supaya bisa dibaca Flutter).
    fun share(c: Context, intent: Intent?): Map<String, Any?>? {
        if (intent == null || (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE)) return null
        val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
        val uris = mutableListOf<Uri>()
        @Suppress("DEPRECATION")
        if (intent.action == Intent.ACTION_SEND) {
            (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
             else intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri)?.let { uris.add(it) }
        } else {
            (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
             else intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM))?.let { uris.addAll(it) }
        }
        val folder = File(c.cacheDir, "dibagikan").apply { deleteRecursively(); mkdirs() }
        val files = mutableListOf<Map<String, Any>>()
        var skipped = 0
        for ((i, uri) in uris.withIndex()) {
            if (files.size >= maxFiles) { skipped++; continue }
            try {
                var name = "lampiran-$i"
                var size = -1L
                c.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
                    if (it.moveToFirst()) {
                        it.getString(0)?.let { n -> name = n }
                        if (!it.isNull(1)) size = it.getLong(1)
                    }
                }
                if (size > maxBytes) { skipped++; continue }
                // Nama file dari aplikasi lain tidak dipercaya: hanya karakter aman, tanpa folder.
                val safe = name.replace(Regex("[^A-Za-z0-9._ -]"), "_").take(80).ifBlank { "lampiran-$i" }
                val out = File(folder, "$i-$safe")
                var copied = 0L
                c.contentResolver.openInputStream(uri)?.use { input ->
                    out.outputStream().use { output ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            copied += n
                            if (copied > maxBytes) throw IllegalStateException("terlalu besar")
                            output.write(buf, 0, n)
                        }
                    }
                } ?: throw IllegalStateException("tidak terbaca")
                files.add(mapOf("path" to out.absolutePath, "name" to safe, "type" to (c.contentResolver.getType(uri) ?: intent.type ?: "application/octet-stream")))
            } catch (e: Exception) {
                skipped++
            }
        }
        if (text.isBlank() && subject.isBlank() && files.isEmpty() && skipped == 0) return null
        return mapOf("text" to text, "subject" to subject, "files" to files, "skipped" to skipped)
    }

    // Tombol di notifikasi menulis ke sini; Flutter mengambil dan menerapkannya saat aplikasi dibuka.
    private fun store(c: Context) = c.getSharedPreferences("mimi_actions", Context.MODE_PRIVATE)

    fun record(c: Context, id: String, action: String) {
        val list = JSONArray(store(c).getString("list", "[]") ?: "[]")
        list.put(JSONObject().put("id", id).put("action", action).put("at", System.currentTimeMillis()))
        store(c).edit().putString("list", list.toString()).commit()
    }

    fun takeActions(c: Context): List<Map<String, Any>> {
        val list = JSONArray(store(c).getString("list", "[]") ?: "[]")
        store(c).edit().remove("list").commit()
        return (0 until list.length()).map { i ->
            val o = list.getJSONObject(i)
            mapOf("id" to o.getString("id"), "action" to o.getString("action"), "at" to o.getLong("at"))
        }
    }
}
