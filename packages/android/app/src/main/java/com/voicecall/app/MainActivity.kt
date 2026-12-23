package com.voicecall.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val appUrl = "https://voicecall-xi.vercel.app/"
    private var serviceArmed = false
    private var pendingPermissionRequest: PermissionRequest? = null
    private var pendingAnswerJson: String? = null

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
            val req = pendingPermissionRequest
            pendingPermissionRequest = null
            if (req != null) {
                val micGranted = results[Manifest.permission.RECORD_AUDIO] == true ||
                    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                if (micGranted) {
                    req.grant(req.resources)
                } else {
                    req.deny()
                }
            }
        }

    inner class NativeBridge {
        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun startBackgroundService(authToken: String, serverUrl: String) {
            serviceArmed = authToken.isNotBlank()
            val intent = Intent(this@MainActivity, CallForegroundService::class.java).apply {
                action = CallForegroundService.ACTION_START
                putExtra(CallForegroundService.EXTRA_TOKEN, authToken)
                putExtra(CallForegroundService.EXTRA_SERVER_URL, serverUrl)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        }

        @JavascriptInterface
        fun stopBackgroundService() {
            serviceArmed = false
            val intent = Intent(this@MainActivity, CallForegroundService::class.java).apply {
                action = CallForegroundService.ACTION_STOP
            }
            startService(intent)
        }

        @JavascriptInterface
        fun dismissIncomingCall() {
            val intent = Intent(this@MainActivity, CallForegroundService::class.java).apply {
                action = CallForegroundService.ACTION_DISMISS_RING
            }
            startService(intent)
        }

        @JavascriptInterface
        fun consumePendingAnswer(): String {
            val json = pendingAnswerJson ?: ""
            pendingAnswerJson = null
            return json
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Allow waking and showing over lock screen for incoming calls
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            )
        }

        // WebView <audio> elements play on STREAM_MUSIC, so bind hardware
        // side volume buttons to STREAM_MUSIC so they adjust call loudness directly.
        volumeControlStream = AudioManager.STREAM_MUSIC

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString VoiceCallAndroid/1.1"
        }

        webView.addJavascriptInterface(NativeBridge(), "VoiceCallNative")
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                dispatchPendingAnswerToWebView()
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val hasMic = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO,
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasMic) {
                        request.grant(request.resources)
                    } else {
                        // Android 12+ requires runtime permission BEFORE granting WebView WebRTC request
                        pendingPermissionRequest?.deny()
                        pendingPermissionRequest = request
                        requestPermissionsIfNeeded()
                    }
                }
            }
        }

        captureAnswerIntent(intent)
        requestPermissionsIfNeeded()
        webView.loadUrl(appUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (captureAnswerIntent(intent)) {
            dispatchPendingAnswerToWebView()
        }
    }

    private fun captureAnswerIntent(intent: Intent?): Boolean {
        if (intent == null || !intent.getBooleanExtra(CallForegroundService.EXTRA_AUTO_ANSWER, false)) {
            return false
        }
        val callId = intent.getStringExtra(CallForegroundService.EXTRA_CALL_ID) ?: return false
        val roomId = intent.getStringExtra(CallForegroundService.EXTRA_ROOM_ID) ?: return false
        val fromPhone = intent.getStringExtra(CallForegroundService.EXTRA_FROM_PHONE) ?: ""
        val fromName = intent.getStringExtra(CallForegroundService.EXTRA_FROM_NAME) ?: fromPhone
        val isConf = intent.getBooleanExtra(CallForegroundService.EXTRA_IS_CONFERENCE, false)

        pendingAnswerJson = JSONObject()
            .put("callId", callId)
            .put("roomId", roomId)
            .put("fromPhone", fromPhone)
            .put("fromName", fromName)
            .put("isConference", isConf)
            .toString()

        // Immediately tell the foreground service to send call:accept & stop ringing
        val acceptIntent = Intent(this, CallForegroundService::class.java).apply {
            action = CallForegroundService.ACTION_ANSWER
            putExtra(CallForegroundService.EXTRA_CALL_ID, callId)
            putExtra(CallForegroundService.EXTRA_ROOM_ID, roomId)
        }
        startService(acceptIntent)
        return true
    }

    private fun dispatchPendingAnswerToWebView() {
        val json = pendingAnswerJson ?: return
        val escaped = JSONObject.quote(json)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('voicecall:answer',{detail:JSON.parse($escaped)}));",
                null,
            )
        }
    }

    private fun requestPermissionsIfNeeded() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    override fun onStart() {
        super.onStart()
        CallForegroundService.isAppInForeground = true
        val intent = Intent(this, CallForegroundService::class.java).apply {
            action = CallForegroundService.ACTION_ENTER_FOREGROUND
        }
        startService(intent)
    }

    override fun onStop() {
        super.onStop()
        CallForegroundService.isAppInForeground = false
        if (!serviceArmed) return
        val intent = Intent(this, CallForegroundService::class.java).apply {
            action = CallForegroundService.ACTION_ENTER_BACKGROUND
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            moveTaskToBack(true)
        }
    }
}
