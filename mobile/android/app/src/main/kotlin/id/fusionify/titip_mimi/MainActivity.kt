package id.fusionify.titip_mimi

import android.Manifest
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// FragmentActivity dibutuhkan BiometricPrompt untuk Kunci aplikasi.
class MainActivity : FlutterFragmentActivity() {
    private lateinit var channel: MethodChannel
    private lateinit var inbox: MethodChannel
    private var unlocking: MethodChannel.Result? = null
    private var permissionResult: MethodChannel.Result? = null
    private var nearbyRequest = false
    private var locateResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(engine: FlutterEngine) {
        super.configureFlutterEngine(engine)
        MethodChannel(engine.dartExecutor.binaryMessenger, "id.fusionify.titip_mimi/vault")
            .setMethodCallHandler { call, result ->
                if (call.method == "open") {
                    result.success(VaultActivity.open(this, call.arguments as? String ?: ""))
                } else result.notImplemented()
            }
        channel = MethodChannel(engine.dartExecutor.binaryMessenger, "id.fusionify.titip_mimi/reminders")
        channel.setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    "allow" -> {
                        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                            if (permissionResult != null) result.error("busy", "Permission request pending", null)
                            else {
                                permissionResult = result
                                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7261)
                            }
                        } else result.success(MimiAlarm.prepare(this))
                    }
                    // Kalimat notifikasi tagihan langganan, disimpan untuk dipakai saat alarm berbunyi.
                    "labels" -> {
                        val edit = getSharedPreferences("mimi_labels", MODE_PRIVATE).edit().clear()
                        (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && v is String) edit.putString(k, v.take(300)) }
                        edit.apply()
                        result.success(null)
                    }
                    "widget" -> {
                        MimiWidget.save(this, call.arguments as? String ?: "{}")
                        result.success(null)
                    }
                    "live" -> {
                        @Suppress("UNCHECKED_CAST")
                        MimiAlarm.syncLive(this, (call.arguments as? List<Map<String, Any?>>) ?: emptyList())
                        result.success(null)
                    }
                    "focus" -> {
                        MimiAlarm.syncFocus(this, call.argument<Number>("at")?.toLong() ?: 0L,
                            call.argument<Boolean>("rest") == true)
                        result.success(null)
                    }
                    "sync", "disable" -> {
                        MimiAlarm.sync(this, call.arguments<Map<String, Number>>() ?: emptyMap(), call.method == "disable")
                        result.success(null)
                    }
                    "test" -> {
                        check(MimiAlarm.prepare(this))
                        MimiAlarm.set(this, MimiAlarm.testId, System.currentTimeMillis() + 60000)
                        result.success(null)
                    }
                    // Status yang menentukan pengingat tepat waktu: alarm presisi dan pengecualian hemat baterai.
                    "power" -> {
                        val power = getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
                        result.success(mapOf("exact" to MimiAlarm.canExact(this), "battery" to power.isIgnoringBatteryOptimizations(packageName)))
                    }
                    // Halaman info aplikasi: di sana ada pengaturan baterai (nama menunya beda tiap merek HP).
                    "batterySettings" -> {
                        startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.fromParts("package", packageName, null)))
                        result.success(null)
                    }
                    "take" -> {
                        val uri = intent.data
                        val id = uri?.takeIf { it.scheme == "mimi" && it.host == "agenda" }?.lastPathSegment
                        if (id != null) intent.data = null
                        result.success(id)
                    }
                    else -> result.notImplemented()
                }
            } catch (e: Exception) { result.error("reminder", e.message, null) }
        }
        MethodChannel(engine.dartExecutor.binaryMessenger, "id.fusionify.titip_mimi/google").setMethodCallHandler { call, result ->
            when (call.method) {
                "idToken" -> {
                    val clientId = call.argument<String>("clientId")
                    if (clientId.isNullOrBlank()) result.error("unavailable", "Client ID kosong", null)
                    else MimiGoogle.idToken(this, clientId, result)
                }
                "signOut" -> MimiGoogle.signOut(this, result)
                else -> result.notImplemented()
            }
        }
        // Perangkat & riwayat masuk: data HP dan lokasi sekali saat masuk.
        MethodChannel(engine.dartExecutor.binaryMessenger, "id.fusionify.titip_mimi/device").setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    "info" -> result.success(MimiDevice.info(this))
                    "locationAllowed" -> result.success(MimiDevice.allowed(this))
                    "locate", "nearby" -> {
                        if (locateResult != null) result.error("busy", "Sedang mencari lokasi", null)
                        else if (MimiDevice.allowed(this)) MimiDevice.locate(this, call.method == "nearby") { result.success(it) }
                        else if (call.argument<Boolean>("ask") != true) result.success(null)
                        else {
                            nearbyRequest = call.method == "nearby"
                            locateResult = result
                            requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 7262)
                        }
                    }
                    "openMap" -> {
                        val lat = call.argument<Double>("lat"); val lng = call.argument<Double>("lng")
                        if (lat == null || lng == null) result.success(false)
                        else {
                            val geo = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("geo:$lat,$lng?q=$lat,$lng"))
                            try { startActivity(geo); result.success(true) } catch (e: Exception) { result.success(false) }
                        }
                    }
                    else -> result.notImplemented()
                }
            } catch (e: Exception) { result.error("device", e.message, null) }
        }
        inbox = MethodChannel(engine.dartExecutor.binaryMessenger, "id.fusionify.titip_mimi/inbox")
        inbox.setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    // Satu kali ambil: kiriman yang sudah diambil tidak muncul lagi.
                    "take" -> {
                        val current = intent
                        val shortcut = MimiInbox.shortcut(current)
                        if (shortcut != null || current?.action == Intent.ACTION_SEND || current?.action == Intent.ACTION_SEND_MULTIPLE) {
                            setIntent(Intent(this, MainActivity::class.java))
                        }
                        if (shortcut != null) result.success(mapOf("shortcut" to shortcut))
                        else Thread {
                            // Menyalin file bisa lama; jangan di thread layar.
                            val shared = try { MimiInbox.share(this, current) } catch (e: Exception) { null }
                            runOnUiThread { result.success(shared) }
                        }.start()
                    }
                    "actions" -> result.success(MimiInbox.takeActions(this))
                    // Bagikan gambar (rapor mingguan) lewat lembar bagikan Android.
                    "shareImage" -> {
                        val bytes = call.argument<ByteArray>("bytes")
                        if (bytes == null || bytes.size > 8 * 1024 * 1024) result.error("inbox", "Gambar tidak valid", null)
                        else {
                            val dir = java.io.File(cacheDir, "bagikan").apply { mkdirs() }
                            val file = java.io.File(dir, "rapor-mimi.png")
                            file.writeBytes(bytes)
                            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.bagikan", file)
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "image/png"
                                putExtra(Intent.EXTRA_STREAM, uri)
                                call.argument<String>("text")?.let { putExtra(Intent.EXTRA_TEXT, it) }
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            startActivity(Intent.createChooser(send, "Bagikan rapor Mimi"))
                            result.success(true)
                        }
                    }
                    "lockAvailable" -> result.success((getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isDeviceSecure)
                    "unlock" -> unlock(result)
                    // Kunci aplikasi menyala: layar tidak bisa di-screenshot atau direkam, dan isinya tidak
                    // tampil di daftar aplikasi terbuka.
                    "secure" -> {
                        val on = call.arguments as? Boolean == true
                        runOnUiThread { secure(on) }
                        result.success(true)
                    }
                    else -> result.notImplemented()
                }
            } catch (e: Exception) { result.error("inbox", e.message, null) }
        }
    }

    private fun secure(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    // Dipasang sebelum layar pertama, supaya cuplikan di daftar aplikasi terbuka sudah tertutup sejak awal.
    // Aplikasi juga mengirim "secure" saat mulai, jadi ini hanya lapisan pertama.
    override fun onCreate(savedInstanceState: Bundle?) {
        secure(getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE).getBoolean("flutter.app_lock", false))
        super.onCreate(savedInstanceState)
    }

    private fun unlock(result: MethodChannel.Result) {
        if (unlocking != null) { result.error("busy", "Sedang membuka", null); return }
        unlocking = result
        val done: (Boolean) -> Unit = { ok -> unlocking?.success(ok); unlocking = null }
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) = done(true)
            override fun onAuthenticationError(code: Int, message: CharSequence) = done(false)
        })
        val info = BiometricPrompt.PromptInfo.Builder().setTitle("Buka Titip Mimi").setSubtitle("Pakai sidik jari, wajah, atau kunci layar HP")
        if (Build.VERSION.SDK_INT >= 30) {
            info.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        } else {
            @Suppress("DEPRECATION")
            info.setDeviceCredentialAllowed(true)
        }
        prompt.authenticate(info.build())
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (::channel.isInitialized) channel.invokeMethod("available", null)
        if (::inbox.isInitialized) inbox.invokeMethod("available", null)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 7262) {
            val pending = locateResult
            locateResult = null
            if (pending != null) {
                if (MimiDevice.allowed(this)) MimiDevice.locate(this, nearbyRequest) { pending.success(it) } else pending.success(null)
            }
        }
        if (requestCode == 7261) {
            permissionResult?.success(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED && MimiAlarm.prepare(this))
            permissionResult = null
        }
    }
}
