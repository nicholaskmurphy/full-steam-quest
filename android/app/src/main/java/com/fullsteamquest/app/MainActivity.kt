package com.fullsteamquest.app

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import kotlin.math.abs

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private var lastBackPressMs = 0L

    private val keyStates = mutableMapOf<String, Boolean>()
    private val axisStates = mutableMapOf<String, Boolean>()
    private val effectiveStates = mutableMapOf<String, Boolean>()

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val START_URL = "https://$ASSET_HOST/assets/play.html"
        private const val AXIS_DEADZONE = 0.45f
        private const val TRIGGER_THRESHOLD = 0.35f
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        enableImmersiveMode()

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0D0F10"))
            overScrollMode = View.OVER_SCROLL_NEVER
            isFocusable = true
            isFocusableInTouchMode = true
            isHapticFeedbackEnabled = true
            setLayerType(View.LAYER_TYPE_HARDWARE, null)

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = false
                cacheMode = WebSettings.LOAD_NO_CACHE
                builtInZoomControls = false
                displayZoomControls = false
                setSupportZoom(false)
                useWideViewPort = true
                loadWithOverviewMode = true
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }

            addJavascriptInterface(AndroidBridge(this@MainActivity), "AndroidBridge")
            webChromeClient = WebChromeClient()

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val uri = request.url
                    if (uri.host != ASSET_HOST) {
                        return WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            403,
                            "Offline",
                            emptyMap(),
                            ByteArrayInputStream(ByteArray(0))
                        )
                    }
                    val normalizedUri = if (uri.path == "/assets/" || uri.path == "/assets") {
                        Uri.parse("https://$ASSET_HOST/assets/index.html")
                    } else {
                        uri
                    }
                    return assetLoader.shouldInterceptRequest(normalizedUri)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    if (uri.host == ASSET_HOST) {
                        return false
                    }
                    Toast.makeText(
                        this@MainActivity,
                        "Offline mode — external links are disabled",
                        Toast.LENGTH_SHORT
                    ).show()
                    return true
                }
            }
        }

        setContentView(webView)
        webView.requestFocus()
        webView.loadUrl(START_URL)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                handleBackNavigation()
            }
        })
    }

    private fun enableImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            enableImmersiveMode()
        }
    }

    override fun onResume() {
        super.onResume()
        enableImmersiveMode()
        webView.onResume()
    }

    override fun onPause() {
        releaseAllInputs()
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun isOnGamePage(): Boolean {
        val url = webView.url ?: return true
        return url.contains("play.html")
    }

    private fun handleBackNavigation() {
        if (webView.canGoBack() && !isOnGamePage()) {
            webView.goBack()
            return
        }
        webView.evaluateJavascript("window.__anbernicBack ? window.__anbernicBack() : 'idle'") { raw ->
            val result = raw?.trim('"') ?: "idle"
            if (result != "closed") {
                val now = System.currentTimeMillis()
                if (now - lastBackPressMs < 2000L) {
                    finish()
                } else {
                    lastBackPressMs = now
                    Toast.makeText(this, "Press Back again to exit", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val keyCode = event.keyCode

        // Always allow system volume/power/back keys to work normally.
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
            keyCode == KeyEvent.KEYCODE_VOLUME_DOWN ||
            keyCode == KeyEvent.KEYCODE_VOLUME_MUTE ||
            keyCode == KeyEvent.KEYCODE_POWER ||
            keyCode == KeyEvent.KEYCODE_BACK
        ) {
            return super.dispatchKeyEvent(event)
        }

        val action = mapKeyCodeToAction(keyCode) ?: return super.dispatchKeyEvent(event)

        if (!isOnGamePage()) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                when (action) {
                    "b" -> if (webView.canGoBack()) {
                        webView.goBack()
                        return true
                    }
                    "up" -> {
                        webView.scrollBy(0, -140)
                        return true
                    }
                    "down" -> {
                        webView.scrollBy(0, 140)
                        return true
                    }
                }
            }
            return super.dispatchKeyEvent(event)
        }

        when (event.action) {
            KeyEvent.ACTION_DOWN -> {
                if (event.repeatCount == 0) {
                    setKeyInput(action, true)
                }
                return true
            }
            KeyEvent.ACTION_UP -> {
                setKeyInput(action, false)
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        val isJoystick = (event.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK
        val isGamepad = (event.source and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
        if ((!isJoystick && !isGamepad) || event.action != MotionEvent.ACTION_MOVE) {
            return super.dispatchGenericMotionEvent(event)
        }

        val hatX = event.getAxisValue(MotionEvent.AXIS_HAT_X)
        val hatY = event.getAxisValue(MotionEvent.AXIS_HAT_Y)
        val stickX = centeredAxis(event, MotionEvent.AXIS_X)
        val stickY = centeredAxis(event, MotionEvent.AXIS_Y)

        val x = if (abs(hatX) > AXIS_DEADZONE) hatX else stickX
        val y = if (abs(hatY) > AXIS_DEADZONE) hatY else stickY

        val lTrig = maxOf(
            event.getAxisValue(MotionEvent.AXIS_LTRIGGER),
            event.getAxisValue(MotionEvent.AXIS_BRAKE)
        )
        val rTrig = maxOf(
            event.getAxisValue(MotionEvent.AXIS_RTRIGGER),
            event.getAxisValue(MotionEvent.AXIS_GAS)
        )

        if (!isOnGamePage()) {
            if (y < -AXIS_DEADZONE) webView.scrollBy(0, -40)
            else if (y > AXIS_DEADZONE) webView.scrollBy(0, 40)
            return true
        }

        setAxisInput("left", x < -AXIS_DEADZONE)
        setAxisInput("right", x > AXIS_DEADZONE)
        setAxisInput("up", y < -AXIS_DEADZONE)
        setAxisInput("down", y > AXIS_DEADZONE)
        setAxisInput("l2", lTrig > TRIGGER_THRESHOLD)
        setAxisInput("r2", rTrig > TRIGGER_THRESHOLD)
        return true
    }

    private fun centeredAxis(event: MotionEvent, axis: Int): Float {
        val value = event.getAxisValue(axis)
        val range = event.device?.getMotionRange(axis, event.source)
        val flat = maxOf(range?.flat ?: 0f, AXIS_DEADZONE)
        return if (abs(value) > flat) value else 0f
    }

    private fun mapKeyCodeToAction(keyCode: Int): String? = when (keyCode) {
        KeyEvent.KEYCODE_BUTTON_A,
        KeyEvent.KEYCODE_DPAD_CENTER,
        KeyEvent.KEYCODE_ENTER -> "a"
        KeyEvent.KEYCODE_BUTTON_B -> "b"
        KeyEvent.KEYCODE_BUTTON_X -> "x"
        KeyEvent.KEYCODE_BUTTON_Y -> "y"
        KeyEvent.KEYCODE_BUTTON_L1 -> "l1"
        KeyEvent.KEYCODE_BUTTON_R1,
        KeyEvent.KEYCODE_BUTTON_THUMBL,
        KeyEvent.KEYCODE_BUTTON_THUMBR -> "r1"
        KeyEvent.KEYCODE_BUTTON_L2 -> "l2"
        KeyEvent.KEYCODE_BUTTON_R2 -> "r2"
        KeyEvent.KEYCODE_BUTTON_START -> "start"
        KeyEvent.KEYCODE_BUTTON_SELECT,
        KeyEvent.KEYCODE_BUTTON_MODE -> "select"
        KeyEvent.KEYCODE_DPAD_UP -> "up"
        KeyEvent.KEYCODE_DPAD_DOWN -> "down"
        KeyEvent.KEYCODE_DPAD_LEFT -> "left"
        KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
        else -> null
    }

    private fun setKeyInput(action: String, down: Boolean) {
        keyStates[action] = down
        syncAction(action)
    }

    private fun setAxisInput(action: String, down: Boolean) {
        axisStates[action] = down
        syncAction(action)
    }

    private fun syncAction(action: String) {
        val nowDown = (keyStates[action] == true) || (axisStates[action] == true)
        val prevDown = effectiveStates[action] == true
        if (nowDown != prevDown) {
            effectiveStates[action] = nowDown
            webView.evaluateJavascript(
                "window.__anbernicPad && window.__anbernicPad('$action', $nowDown);",
                null
            )
        }
    }

    private fun releaseAllInputs() {
        keyStates.clear()
        axisStates.clear()
        effectiveStates.clear()
        if (::webView.isInitialized) {
            webView.evaluateJavascript(
                "window.__anbernicReleaseAll && window.__anbernicReleaseAll();",
                null
            )
        }
    }

    class AndroidBridge(private val context: Context) {
        @JavascriptInterface
        fun vibrate(ms: Long) {
            val clamped = ms.coerceIn(5L, 250L)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                    vm.defaultVibrator.vibrate(
                        VibrationEffect.createOneShot(clamped, VibrationEffect.DEFAULT_AMPLITUDE)
                    )
                } else {
                    @Suppress("DEPRECATION")
                    val v = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(
                            VibrationEffect.createOneShot(clamped, VibrationEffect.DEFAULT_AMPLITUDE)
                        )
                    } else {
                        @Suppress("DEPRECATION")
                        v.vibrate(clamped)
                    }
                }
            } catch (_: Exception) {
                // Ignore if device has no vibrator
            }
        }
    }
}
