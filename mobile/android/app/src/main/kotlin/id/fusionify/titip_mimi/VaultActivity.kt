package id.fusionify.titip_mimi

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/** Only for the vault. Keep its one-use ticket out of Intent data and saved state. */
class VaultActivity : Activity() {
    companion object {
        private var pending: Uri? = null

        // Both calls run on the main thread. A recreated Activity never restores a ticket.
        fun open(from: Activity, raw: String): Boolean {
            val target = Uri.parse(raw)
            if (pending != null || target.scheme != "https" || target.host.isNullOrEmpty() ||
                target.userInfo != null || target.path != "/brankas.html" || target.query != null ||
                !Regex("ticket=[a-f0-9]{64}&app=1&theme=(light|dark)").matches(target.encodedFragment ?: "")) return false
            pending = target
            return try {
                from.startActivity(Intent(from, VaultActivity::class.java))
                true
            } catch (_: RuntimeException) {
                pending = null
                false
            }
        }
    }

    private var vault: WebView? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        val target = pending
        pending = null
        if (state != null || target == null) {
            finish()
            return
        }
        val frame = FrameLayout(this).apply { fitsSystemWindows = true }
        val page = WebView(this)
        vault = page
        page.isSaveEnabled = false
        page.isSaveFromParentEnabled = false
        if (Build.VERSION.SDK_INT >= 26) {
            page.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        if (Build.VERSION.SDK_INT >= 29) {
            page.importantForContentCapture = View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS
        }
        page.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            domStorageEnabled = false
            cacheMode = WebSettings.LOAD_NO_CACHE
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false)
        page.webChromeClient = WebChromeClient()
        // Initial loadUrl is initiated by the host. No links or redirects out of this page.
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            @Suppress("OVERRIDE_DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView, url: String) = true
        }
        frame.addView(page, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(frame)
        page.loadUrl(target.toString())
    }

    override fun onPause() {
        // Close even if the WebView never receives visibilitychange on this phone.
        vault?.visibility = View.INVISIBLE
        super.onPause()
        finish()
    }

    override fun onDestroy() {
        vault?.let {
            (it.parent as? ViewGroup)?.removeView(it)
            it.stopLoading()
            it.destroy()
        }
        vault = null
        super.onDestroy()
    }
}
