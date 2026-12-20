package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the dock page can ask of the app: leave the dock, open the Clock app, or show the phone's charging notification. Exposed to the page as `DockHost`. */
class DockHost(
    private val onExit: () -> Unit,
    private val onOpenClock: () -> Unit,
    private val onChargeToFull: () -> Unit,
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

    /** "Charge to 100%": show the phone's own "Charge to full this time" notification (or its battery settings). */
    @JavascriptInterface
    fun chargeToFull() {
        main.post(onChargeToFull)
    }

    /** Tapping the Next alarm tile: open the phone's Clock app. */
    @JavascriptInterface
    fun openClock() {
        main.post(onOpenClock)
    }
}
