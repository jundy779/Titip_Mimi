package id.fusionify.titip_mimi

import android.Manifest
import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.provider.Settings
import androidx.core.content.ContextCompat
import java.util.Locale
import java.util.concurrent.Executors

// Data perangkat untuk menu Perangkat & riwayat masuk, dan lokasi sekali saat masuk.
// Lokasi tidak pernah diambil di latar belakang; hanya ketika aplikasi meminta setelah login.
object MimiDevice {
    fun info(c: Context): Map<String, Any?> {
        val memory = ActivityManager.MemoryInfo().also { (c.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(it) }
        val storage = try { StatFs(Environment.getDataDirectory().path).totalBytes } catch (e: Exception) { 0L }
        val metrics = c.resources.displayMetrics
        val (w, h) = listOf(metrics.widthPixels, metrics.heightPixels).sorted()
        val pkg = try { c.packageManager.getPackageInfo(c.packageName, 0) } catch (e: Exception) { null }
        val code = if (pkg == null) "" else if (Build.VERSION.SDK_INT >= 28) pkg.longVersionCode.toString() else @Suppress("DEPRECATION") pkg.versionCode.toString()
        val soc = if (Build.VERSION.SDK_INT >= 31) Build.SOC_MODEL.takeIf { it.isNotBlank() && it != Build.UNKNOWN } else null
        val name = if (Build.VERSION.SDK_INT >= 25) Settings.Global.getString(c.contentResolver, Settings.Global.DEVICE_NAME) else null
        return mapOf(
            "kind" to "android",
            "brand" to Build.MANUFACTURER.replaceFirstChar { it.titlecase(Locale.ROOT) },
            "model" to Build.MODEL,
            "name" to name,
            "os" to "Android",
            "osVersion" to "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
            "app" to "Ruang Iqlima",
            "appVersion" to if (pkg == null) null else "${pkg.versionName} ($code)",
            "ramMb" to (memory.totalMem / (1024 * 1024)).toInt(),
            "storageGb" to Math.round(storage / 1_000_000_000.0).toInt().takeIf { it > 0 },
            "screen" to "${w}x${h}",
            "cpu" to (soc ?: Build.SUPPORTED_ABIS.firstOrNull()),
        )
    }

    fun allowed(c: Context) =
        ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /** Satu kali ambil lokasi (paling lama 15 detik), lalu nama tempatnya. done(null) bila tidak bisa. */
    @android.annotation.SuppressLint("MissingPermission")
    fun locate(c: Context, nearby: Boolean = false, done: (Map<String, Any?>?) -> Unit) {
        if (!allowed(c)) { done(null); return }
        val lm = c.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val main = Handler(Looper.getMainLooper())
        var finished = false
        val finish: (Location?) -> Unit = finish@{ loc ->
            if (finished) return@finish
            finished = true
            val best = loc ?: listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
                .mapNotNull { p -> try { lm.getLastKnownLocation(p) } catch (e: Exception) { null } }
                .filter { System.currentTimeMillis() - it.time in 0L..(if (nearby) 60000L else 600000L) }
                .minByOrNull { it.accuracy }
            if (best == null) { done(null); return@finish }
            if (nearby) {
                if (!best.hasAccuracy() || System.currentTimeMillis() - best.time !in 0L..60000L) done(null)
                else done(mapOf("lat" to best.latitude, "lng" to best.longitude, "accuracy" to best.accuracy.toDouble()))
                return@finish
            }
            Executors.newSingleThreadExecutor().execute {
                val place = placeOf(c, best)
                main.post { done(mapOf("lat" to best.latitude, "lng" to best.longitude, "accuracy" to best.accuracy.toDouble(), "place" to place)) }
            }
        }
        main.postDelayed({ finish(null) }, 15000)
        val provider = when {
            ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED && lm.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
            lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            else -> null
        }
        if (provider == null) { finish(null); return }
        try {
            if (Build.VERSION.SDK_INT >= 30) lm.getCurrentLocation(provider, null, ContextCompat.getMainExecutor(c)) { finish(it) }
            else @Suppress("DEPRECATION") lm.requestSingleUpdate(provider, { finish(it) }, Looper.getMainLooper())
        } catch (e: Exception) { finish(null) }
    }

    private fun placeOf(c: Context, loc: Location): String? {
        if (!Geocoder.isPresent()) return null
        return try {
            @Suppress("DEPRECATION")
            val a: Address = Geocoder(c, Locale("id", "ID")).getFromLocation(loc.latitude, loc.longitude, 1)?.firstOrNull() ?: return null
            listOfNotNull(a.subLocality, a.locality ?: a.subAdminArea, a.adminArea).distinct().take(3).joinToString(", ").ifBlank { null }
        } catch (e: Exception) { null }
    }
}
