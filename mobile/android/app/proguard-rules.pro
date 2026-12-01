# Plugin google_mlkit_text_recognition merujuk pengenal Tionghoa, Devanagari, Jepang, dan Korea.
# Titip Mimi hanya memakai huruf Latin, jadi kelas-kelas itu memang tidak dipaketkan.
-dontwarn com.google.mlkit.vision.text.chinese.**
-dontwarn com.google.mlkit.vision.text.devanagari.**
-dontwarn com.google.mlkit.vision.text.japanese.**
-dontwarn com.google.mlkit.vision.text.korean.**

# Credential Manager memuat penyedia Play Services lewat refleksi; jangan dibuang R8.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** {
  *;
}
