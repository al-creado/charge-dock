package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the app's front page (setup.html) can ask of the app. Exposed to that page as `SetupHost`. */
class SetupHost(
    private val onOpenDock: () -> Unit,
    private val onOpenScreenSaverSettings: () -> Unit,
    private val onOpenNotificationAccess: () -> Unit,
    private val onTheme: (dark: Boolean) -> Unit,
    private val readKeepOnLockScreen: () -> Boolean,
    private val writeKeepOnLockScreen: (Boolean) -> Unit,
    private val onHaptic: () -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun openDock() { main.post(onOpenDock) }

    @JavascriptInterface
    fun openScreenSaverSettings() { main.post(onOpenScreenSaverSettings) }

    /** Opens Android's notification access page, where the user can allow the app to press the phone's charging button. */
    @JavascriptInterface
    fun openNotificationAccess() { main.post(onOpenNotificationAccess) }

    /** The "keep the dock over the lock screen" choice: the page reads it on load and writes it when the switch is flipped. */
    @JavascriptInterface
    fun getKeepOnLockScreen(): Boolean = readKeepOnLockScreen()

    @JavascriptInterface
    fun setKeepOnLockScreen(on: Boolean) { writeKeepOnLockScreen(on) }

    /** A small tick under the finger when a button is pressed. Needs no permission. */
    @JavascriptInterface
    fun haptic() { main.post(onHaptic) }

    /** The page says which theme it is showing, so the status and navigation bars can match it. */
    @JavascriptInterface
    fun setTheme(dark: Boolean) { main.post { onTheme(dark) } }
}
