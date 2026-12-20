package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the dock page can ask of the app: leave the dock, open the Clock app or the battery settings. Exposed to the page as `DockHost`. */
class DockHost(
    private val onExit: () -> Unit,
    private val onOpenClock: () -> Unit,
    private val onOpenBatterySettings: () -> Unit,
    private val onHaptic: () -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun exit() {
        main.post(onExit)
    }

    /** A small tick under the finger when a Settings control is pressed. Needs no permission. */
    @JavascriptInterface
    fun haptic() {
        main.post(onHaptic)
    }

    /** "Charge to 100%": open the phone's battery settings, where its charge limit can be switched off. */
    @JavascriptInterface
    fun openBatterySettings() {
        main.post(onOpenBatterySettings)
    }

    /** Tapping the Next alarm tile: open the phone's Clock app. */
    @JavascriptInterface
    fun openClock() {
        main.post(onOpenClock)
    }
}
