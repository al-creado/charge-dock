package app.chargedock

import android.app.Activity
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import android.window.OnBackInvokedDispatcher
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/** The dock as a normal full-screen activity: opened from the app, charging or not. */
class DockActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var battery: BatteryFeed
    private lateinit var alarm: AlarmFeed
    private lateinit var light: LightFeed
    private lateinit var notifications: NotificationFeed
    private lateinit var media: MediaFeed
    private val barSwipe = BarSwipeDetector()
    private lateinit var steady: SteadyOrientation
    private var resumed = false
    private var settingsOpen = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Prefs.keepOnLockScreen(this)) showOverLockScreen()
        WindowCompat.setDecorFitsSystemWindows(window, false)
        webView = DockWebViewFactory.create(
            this,
            onPageLoaded = { battery.onPageLoaded(); alarm.onPageLoaded(); light.onPageLoaded(); notifications.onPageLoaded(); media.onPageLoaded() },
            onExit = { finish() },
            onOpenClock = { ClockApp.open(this) },
            tryChargeToFull = { ChargeToFullHub.press() },   // needs notification access; otherwise the fallback below
            onChargeToFullFallback = { if (!NotificationShade.expand(this)) BatterySettings.open(this) },   // the shade, or the battery settings if it will not open
            onHaptic = { webView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) },
            onMedia = { media.command(it) },
            onBrightness = { level -> window.attributes = window.attributes.apply { screenBrightness = level } },
            onRenderGone = { recreate() },
            onSettingsOpen = { open ->
                settingsOpen = open
                barSwipe.reset()   // a bar showing over Settings is not a swipe to leave
                hideSystemBars()
            },
        )
        battery = BatteryFeed(this, webView)
        alarm = AlarmFeed(this, webView)
        light = LightFeed(this, webView)
        notifications = NotificationFeed(this, webView)
        media = MediaFeed(this, webView)
        setContentView(webView)
        steady = SteadyOrientation(this) { requestedOrientation = SteadyOrientation.windowOrientation(it) }
        hideSystemBars()
        // Back closes Settings first, then leaves the dock. From Android 13 back arrives as a callback; before that (or if
        // the phone still sends the old key press) onBackPressed below handles it.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goBack() }
        }
        // A swipe up from the bottom edge only brings the hidden navigation bar back (the phone then wants a second swipe
        // to go home). Treat that first swipe as "close": the bar showing again after being hidden means leave the dock.
        // The bar is also visible when the dock comes back from another app (the Clock app), which is not a swipe: see
        // BarSwipeDetector. The dock counts only when it is in front and has the focus.
        ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { view, insets ->
            val barVisible = insets.isVisible(WindowInsetsCompat.Type.navigationBars())
            if (barSwipe.onNavigationBar(barVisible, dockInFront = resumed && hasWindowFocus() && !settingsOpen)) finish()
            ViewCompat.onApplyWindowInsets(view, insets)
        }
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onBackPressed() = goBack()

    private fun goBack() = DockWebViewFactory.handleBack(webView) { finish() }

    override fun onResume() {
        super.onResume()
        resumed = true
    }

    override fun onPause() {
        resumed = false
        barSwipe.reset()   // another app is coming to the front; when we return, the bar showing is not a swipe
        super.onPause()
    }

    override fun onStart() {
        super.onStart()
        battery.start()
        alarm.start()
        light.start()
        notifications.start()
        media.start()
        if (!steady.start()) requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }

    override fun onStop() {
        steady.stop()
        battery.stop()
        alarm.stop()
        light.stop()
        notifications.stop()
        media.stop()
        super.onStop()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        DockWebViewFactory.reportTheme(webView, newConfig.uiMode)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    /**
     * Shows the dock above the lock screen and wakes the screen for it. Leaving the dock (swipe up or back) then lands on
     * the lock screen, so the phone is still locked: nothing is unlocked by this.
     */
    @Suppress("DEPRECATION")
    private fun showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        }
    }

    private fun hideSystemBars() {
        WindowInsetsControllerCompat(window, window.decorView).apply {
            // On the dock, the first swipe from an edge only brings the hidden bars back. In Settings that would swallow the back
            // gesture, so there the phone's gestures work straight away, with the bars still hidden.
            systemBarsBehavior =
                if (settingsOpen) WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
                else WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
}
