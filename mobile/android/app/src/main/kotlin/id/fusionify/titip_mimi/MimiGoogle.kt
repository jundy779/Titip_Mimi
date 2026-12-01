package id.fusionify.titip_mimi

import android.app.Activity
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import io.flutter.plugin.common.MethodChannel

// Masuk dengan Google bawaan Android (Credential Manager).
// Akun yang pernah dipakai di aplikasi ini langsung dipilih otomatis; kalau belum ada,
// lembar pilih akun Google muncul. Hasilnya ID token untuk client ID web yang sama dengan
// login web, jadi server memeriksanya dengan cara yang sama.
// Galat: "cancelled" (ditutup pengguna) atau "unavailable" (Play Services, klien OAuth
// Android, atau tanda tangan APK belum cocok); aplikasi lalu memakai jalur browser.
object MimiGoogle {
    fun idToken(activity: Activity, serverClientId: String, result: MethodChannel.Result) {
        val manager = CredentialManager.create(activity)
        val returning = GetGoogleIdOption.Builder()
            .setServerClientId(serverClientId)
            .setFilterByAuthorizedAccounts(true)
            .setAutoSelectEnabled(true)
            .build()
        ask(activity, manager, GetCredentialRequest.Builder().addCredentialOption(returning).build(), result) {
            // Belum pernah masuk di HP ini: tampilkan pilihan semua akun Google.
            val any = GetSignInWithGoogleOption.Builder(serverClientId).build()
            ask(activity, manager, GetCredentialRequest.Builder().addCredentialOption(any).build(), result, null)
        }
    }

    private fun ask(
        activity: Activity,
        manager: CredentialManager,
        request: GetCredentialRequest,
        result: MethodChannel.Result,
        whenNone: (() -> Unit)?,
    ) {
        manager.getCredentialAsync(activity, request, CancellationSignal(), ContextCompat.getMainExecutor(activity),
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(response: GetCredentialResponse) {
                    val credential = response.credential
                    if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                        try {
                            result.success(GoogleIdTokenCredential.createFrom(credential.data).idToken)
                        } catch (e: Exception) {
                            result.error("unavailable", "Token Google tidak terbaca", null)
                        }
                    } else result.error("unavailable", "Bukan akun Google", null)
                }

                override fun onError(e: GetCredentialException) {
                    when {
                        e is NoCredentialException && whenNone != null -> whenNone()
                        e is GetCredentialCancellationException -> result.error("cancelled", "Dibatalkan", null)
                        else -> result.error("unavailable", e.type, null)
                    }
                }
            })
    }

    /** Dipanggil saat keluar supaya akun tidak langsung dipilih otomatis lagi. */
    fun signOut(activity: Activity, result: MethodChannel.Result) {
        CredentialManager.create(activity).clearCredentialStateAsync(ClearCredentialStateRequest(), CancellationSignal(),
            ContextCompat.getMainExecutor(activity),
            object : CredentialManagerCallback<Void?, ClearCredentialException> {
                override fun onResult(r: Void?) { result.success(true) }
                override fun onError(e: ClearCredentialException) { result.success(false) }
            })
    }
}
