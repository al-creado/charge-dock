package app.chargedock

import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.content.Context
import android.os.Build
import android.service.dreams.DreamService
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.OrientationEventListener
import android.view.WindowManager
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import android.webkit.WebView

/** The screen saver: Android starts this while the phone is charging and the screen would go idle. */
class DockDreamService : DreamService() {
    private var webView: WebView? = null
    private var battery: BatteryFeed? = null
    private var alarm: AlarmFeed? = null
    private var light: LightFeed? = null
    private var notifications: NotificationFeed? = null
    private var media: MediaFeed? = null
    private var layout: OrientationLayout? = null
    private var tilt: OrientationEventListener? = null
    private var lastAngle = 0

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        isInteractive = true   // taps reach the page (Night, Dim, Settings)
        isFullscreen = true
        // Ask Android to follow the sensor. It often ignores this for screen savers, so the dock also turns itself below.
        window?.let { w ->
            val attrs = w.attributes
            attrs.screenOrientation = ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
            w.attributes = attrs
        }
        val view = DockWebViewFactory.create(
            this,
            onPageLoaded = { battery?.onPageLoaded(); alarm?.onPageLoaded(); light?.onPageLoaded(); notifications?.onPageLoaded(); media?.onPageLoaded() },
            onExit = { finish() },
            onHaptic = { webView?.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) },
            tryChargeToFull = { ChargeToFullHub.press() },
            onChargeToFullFallback = { if (!NotificationShade.expand(this) && BatterySettings.open(this)) finish() },   // the shade opens over the screen saver; only the settings page ends it
            onOpenClock = { if (ClockApp.open(this)) finish() },   // the Clock app takes the screen, so the screen saver ends
            onMedia = { media?.command(it) },
            onBrightness = { level -> window?.let { w -> w.attributes = w.attributes.apply { screenBrightness = level } } },
            onRenderGone = { finish() },
        )
        webView = view
        battery = BatteryFeed(this, view)
        alarm = AlarmFeed(this, view)
        light = LightFeed(this, view)
        notifications = NotificationFeed(this, view)
        media = MediaFeed(this, view)
        // Turn the dock to match how the phone is actually held, whatever orientation Android gave the window.
        val holder = OrientationLayout(this).also { it.setContent(view) }
        layout = holder
        tilt = object : OrientationEventListener(this) {
            override fun onOrientationChanged(orientation: Int) {
                if (orientation == ORIENTATION_UNKNOWN) return   // lying flat: keep the last orientation
                lastAngle = orientation
                turnToMatchPhone()
            }
        }
        setContentView(holder)
        // The back button and the back gesture leave the dock. A screen saver does not do this by itself.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            window?.onBackInvokedDispatcher?.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback)
        }
    }

    // Used from Android 13 on, where back arrives as a callback instead of a key press.
    private val backCallback = OnBackInvokedCallback { goBack() }

    // Back closes the page's Settings first, then leaves the dock.
    private fun goBack() { webView?.let { DockWebViewFactory.handleBack(it) { finish() } } ?: finish() }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP) goBack()
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    private fun turnToMatchPhone() {
        @Suppress("DEPRECATION")
        val rotation = (getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.rotation
        layout?.setContentRotation(OrientationMath.contentRotation(rotation, lastAngle))
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        turnToMatchPhone()
        webView?.let { DockWebViewFactory.reportTheme(it, newConfig.uiMode) }
    }

    override fun onDreamingStarted() {
        super.onDreamingStarted()
        battery?.start()
        alarm?.start()
        light?.start()
        notifications?.start()
        media?.start()
        tilt?.takeIf { it.canDetectOrientation() }?.enable()
    }

    override fun onDreamingStopped() {
        tilt?.disable()
        battery?.stop()
        alarm?.stop()
        light?.stop()
        notifications?.stop()
        media?.stop()
        super.onDreamingStopped()
    }

    override fun onDetachedFromWindow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) window?.onBackInvokedDispatcher?.unregisterOnBackInvokedCallback(backCallback)
        webView?.destroy()
        webView = null
        layout = null
        tilt = null
        battery = null
        alarm = null
        light = null
        notifications = null
        media = null
        super.onDetachedFromWindow()
    }
}
