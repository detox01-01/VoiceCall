package com.voicecall.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class CallForegroundService : Service() {

    companion object {
        const val ACTION_START = "com.voicecall.app.START"
        const val ACTION_STOP = "com.voicecall.app.STOP"
        const val ACTION_ENTER_BACKGROUND = "com.voicecall.app.BACKGROUND"
        const val ACTION_ENTER_FOREGROUND = "com.voicecall.app.FOREGROUND"
        const val ACTION_DECLINE = "com.voicecall.app.DECLINE"
        const val ACTION_ANSWER = "com.voicecall.app.ANSWER"
        const val ACTION_DISMISS_RING = "com.voicecall.app.DISMISS_RING"

        const val EXTRA_TOKEN = "authToken"
        const val EXTRA_SERVER_URL = "serverUrl"
        const val EXTRA_CALL_ID = "callId"
        const val EXTRA_ROOM_ID = "roomId"
        const val EXTRA_FROM_PHONE = "fromPhone"
        const val EXTRA_FROM_NAME = "fromName"
        const val EXTRA_IS_CONFERENCE = "isConference"
        const val EXTRA_AUTO_ANSWER = "autoAnswer"

        private const val CH_STATUS = "voicecall_status"
        private const val CH_INCOMING = "voicecall_incoming"
        private const val NOTIF_STATUS_ID = 1001
        private const val NOTIF_INCOMING_ID = 1002
        private const val PREFS = "voicecall_prefs"

        @Volatile
        var isAppInForeground = false
    }

    private val client = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val handler = Handler(Looper.getMainLooper())
    private var ws: WebSocket? = null
    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var ringWakeLock: PowerManager.WakeLock? = null
    private var activeIncomingCallId: String? = null
    private var authToken: String? = null
    private var serverUrl: String = "https://voicecall-signaling.detox01-01.workers.dev"
    private var shouldListen = false
    private var answeringHandover = false

    override fun onCreate() {
        super.onCreate()
        createChannels()
        val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        authToken = prefs.getString(EXTRA_TOKEN, null)
        serverUrl = prefs.getString(EXTRA_SERVER_URL, serverUrl) ?: serverUrl
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                intent.getStringExtra(EXTRA_TOKEN)?.let { authToken = it }
                intent.getStringExtra(EXTRA_SERVER_URL)?.let { serverUrl = it }
                getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putString(EXTRA_TOKEN, authToken)
                    .putString(EXTRA_SERVER_URL, serverUrl)
                    .apply()
                startForeground(NOTIF_STATUS_ID, buildStatusNotification())
                if (!isAppInForeground) {
                    shouldListen = true
                    connectSocket()
                }
            }

            ACTION_ENTER_BACKGROUND -> {
                isAppInForeground = false
                if (!authToken.isNullOrBlank()) {
                    startForeground(NOTIF_STATUS_ID, buildStatusNotification())
                    shouldListen = true
                    // Short delay so WebView can settle/yield cleanly when screen locks
                    handler.postDelayed({
                        if (!isAppInForeground && shouldListen) connectSocket()
                    }, 1200)
                }
            }

            ACTION_ENTER_FOREGROUND -> {
                isAppInForeground = true
                shouldListen = false
                stopRinging()
                if (!answeringHandover) {
                    closeSocket()
                }
            }

            ACTION_ANSWER -> {
                val callId = intent.getStringExtra(EXTRA_CALL_ID) ?: activeIncomingCallId
                val roomId = intent.getStringExtra(EXTRA_ROOM_ID)
                if (!callId.isNullOrBlank()) {
                    val data = JSONObject().put("callId", callId)
                    if (!roomId.isNullOrBlank()) data.put("roomId", roomId)
                    val acceptJson = JSONObject()
                        .put("t", "emit")
                        .put("e", "call:accept")
                        .put("d", data)
                    ws?.send(acceptJson.toString())
                }
                stopRinging()
                answeringHandover = true
                // Give call:accept a brief moment to flush before handing socket to WebView
                handler.postDelayed({
                    answeringHandover = false
                    closeSocket()
                }, 450)
            }

            ACTION_DECLINE -> {
                val callId = intent.getStringExtra(EXTRA_CALL_ID) ?: activeIncomingCallId
                if (!callId.isNullOrBlank()) {
                    val declineJson = JSONObject()
                        .put("t", "emit")
                        .put("e", "call:decline")
                        .put("d", JSONObject().put("callId", callId))
                    ws?.send(declineJson.toString())
                }
                stopRinging()
            }

            ACTION_DISMISS_RING -> {
                stopRinging()
            }

            ACTION_STOP -> {
                shouldListen = false
                authToken = null
                getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
                stopRinging()
                closeSocket()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_STICKY
    }

    private fun toWsUrl(raw: String): String {
        val clean = raw.trim().trimEnd('/')
        return when {
            clean.startsWith("https://") -> "wss://" + clean.removePrefix("https://") + "/ws"
            clean.startsWith("http://") -> "ws://" + clean.removePrefix("http://") + "/ws"
            clean.startsWith("wss://") || clean.startsWith("ws://") -> if (clean.endsWith("/ws")) clean else "$clean/ws"
            else -> "wss://voicecall-signaling.detox01-01.workers.dev/ws"
        }
    }

    private fun connectSocket() {
        val token = authToken ?: return
        if (ws != null) return

        val req = Request.Builder().url(toWsUrl(serverUrl)).build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val reg = JSONObject()
                    .put("t", "emit")
                    .put("e", "register")
                    .put("id", 1)
                    .put("d", JSONObject().put("authToken", token).put("gameId", "standalone"))
                webSocket.send(reg.toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (text == "pong") return
                try {
                    val obj = JSONObject(text)
                    val type = obj.optString("t")
                    if (type == "event") {
                        val ev = obj.optString("e")
                        val data = obj.optJSONObject("d") ?: return
                        if (ev == "call:incoming") {
                            val callId = data.optString("callId")
                            val roomId = data.optString("roomId")
                            val from = data.optJSONObject("from")
                            val name = from?.optString("displayName") ?: "Unknown"
                            val phone = from?.optString("userId") ?: ""
                            val isConf = data.optBoolean("isConference", false)
                            handler.post { startRinging(callId, roomId, name, phone, isConf) }
                        } else if (ev == "call:ended") {
                            val callId = data.optString("callId")
                            if (callId == activeIncomingCallId) {
                                handler.post { stopRinging() }
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                ws = null
                scheduleReconnect()
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                ws = null
                if (code == 1000 && reason == "replaced_by_new_session") return
                scheduleReconnect()
            }
        })
    }

    private fun scheduleReconnect() {
        if (!shouldListen || isAppInForeground) return
        handler.postDelayed({
            if (shouldListen && !isAppInForeground && ws == null) connectSocket()
        }, 4000)
    }

    private fun closeSocket() {
        handler.removeCallbacksAndMessages(null)
        ws?.close(1000, "app_foreground")
        ws = null
    }

    private fun startRinging(callId: String, roomId: String, name: String, phone: String, isConference: Boolean) {
        stopRinging()
        activeIncomingCallId = callId

        // Briefly wake the screen for the incoming call
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        ringWakeLock = pm.newWakeLock(
            PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP or PowerManager.ON_AFTER_RELEASE,
            "voicecall:ring",
        ).apply {
            acquire(45_000L)
        }

        // Play default phone ringtone
        try {
            val ringUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            mediaPlayer = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build(),
                )
                setDataSource(this@CallForegroundService, ringUri)
                isLooping = true
                prepare()
                start()
            }
        } catch (_: Exception) {
        }

        // Vibrate in call pattern
        try {
            vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            val pattern = longArrayOf(0, 700, 500)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(pattern, 0)
            }
        } catch (_: Exception) {
        }

        // Show full-screen incoming call notification with Answer & Decline
        val answerIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_AUTO_ANSWER, true)
            putExtra(EXTRA_CALL_ID, callId)
            putExtra(EXTRA_ROOM_ID, roomId)
            putExtra(EXTRA_FROM_PHONE, phone)
            putExtra(EXTRA_FROM_NAME, name)
            putExtra(EXTRA_IS_CONFERENCE, isConference)
        }
        val answerPi = PendingIntent.getActivity(
            this, 1, answerIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val declineIntent = Intent(this, CallForegroundService::class.java).apply {
            action = ACTION_DECLINE
            putExtra(EXTRA_CALL_ID, callId)
        }
        val declinePi = PendingIntent.getService(
            this, 2, declineIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notif = NotificationCompat.Builder(this, CH_INCOMING)
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle(if (isConference) "Conference invite · $name" else "Incoming Call · $name")
            .setContentText(phone)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setAutoCancel(false)
            .setFullScreenIntent(answerPi, true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Decline", declinePi)
            .addAction(android.R.drawable.ic_menu_call, "Answer", answerPi)
            .build()

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_INCOMING_ID, notif)

        // Safety auto-stop after 45 seconds
        handler.postDelayed({ stopRinging() }, 45_000L)
    }

    private fun stopRinging() {
        activeIncomingCallId = null
        try {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        } catch (_: Exception) {
        }
        mediaPlayer = null
        try {
            vibrator?.cancel()
        } catch (_: Exception) {
        }
        try {
            if (ringWakeLock?.isHeld == true) ringWakeLock?.release()
        } catch (_: Exception) {
        }
        ringWakeLock = null
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(NOTIF_INCOMING_ID)
    }

    private fun buildStatusNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pi = PendingIntent.getActivity(
            this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CH_STATUS)
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("VoiceCall ready")
            .setContentText("Listening for incoming calls")
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val status = NotificationChannel(CH_STATUS, "Background Call Service", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Keeps VoiceCall ready for incoming calls when locked."
            setShowBadge(false)
        }
        val incoming = NotificationChannel(CH_INCOMING, "Incoming Calls", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Full-screen ring alerts for incoming calls."
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(status)
        nm.createNotificationChannel(incoming)
    }

    override fun onDestroy() {
        stopRinging()
        closeSocket()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
