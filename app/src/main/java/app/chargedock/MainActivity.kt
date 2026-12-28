package app.chargedock

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.WebView
import android.widget.Toast
import androidx.core.app.NotificationManagerCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/** The app's front page: a styled web page (setup.html) with buttons for opening the dock and the system settings. */
class MainActivity : Activity() {
    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        applyBars(dark = true)   // until the page says which theme it is showing
        val host = SetupHost(
            onOpenDock = { startActivity(Intent(this, DockActivity::class.java)) },
            onOpenScreenSaverSettings = ::openDreamSettings,
            onOpenNotificationAccess = ::openNotificationAccess,
            onTheme = ::applyBars,
            readKeepOnLockScreen = { Prefs.keepOnLockScreen(this) },
            writeKeepOnLockScreen = { Prefs.setKeepOnLockScreen(this, it) },
            onHaptic = { webView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) },
        )
        webView = DockWebViewFactory.createSetup(
            this,
            host,
            onPageLoaded = { reportAccess() },
            onRenderGone = { recreate() },
        )
        setContentView(webView)
        // Android 15 draws apps edge to edge, so push the page below the status bar and camera and above the
        // navigation bar. The padding goes on the activity's root view, which is where insets are delivered.
        ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(android.R.id.content)) { root, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            root.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    // Coming back from Android's notification access page: show whether it is now on.
    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) reportAccess()
    }

    private fun reportAccess() {
        val granted = NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)
        webView.evaluateJavascript(AccessJs.script(granted), null)
    }

    /** Straight to this app's own switch where Android has that page (11 and later), otherwise to the list of apps. */
    private fun openNotificationAccess() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val listener = ComponentName(this, ChargingNotificationListener::class.java).flattenToString()
            try {
                startActivity(
                    Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listener),
                )
                return
            } catch (e: ActivityNotFoundException) {
                // fall through to the list
            }
        }
        try {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, R.string.notif_missing, Toast.LENGTH_LONG).show()
        }
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    /** Colours the area behind the status and navigation bars to match the page, and flips their icons for contrast. */
    private fun applyBars(dark: Boolean) {
        val colour = if (dark) 0xFF050506.toInt() else 0xFFF2F2F4.toInt()
        window.decorView.setBackgroundColor(colour)
        window.statusBarColor = colour
        window.navigationBarColor = colour
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    /** Opens the system screen saver page; some phones hide it, so fall back to Display settings. */
    private fun openDreamSettings() {
        try {
            startActivity(Intent(Settings.ACTION_DREAM_SETTINGS))
        } catch (e: ActivityNotFoundException) {
            try {
                startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS))
            } catch (e2: ActivityNotFoundException) {
                Toast.makeText(this, R.string.setup_missing, Toast.LENGTH_LONG).show()
            }
        }
    }
}
