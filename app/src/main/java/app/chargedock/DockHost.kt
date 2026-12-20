package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the dock page can ask of the app: leave the dock, open the Clock app, or show the phone's charging notification. Exposed to the page as `DockHost`. */
class DockHost(
    private val onExit: () -> Unit,
    private val onOpenClock: () -> Unit,
    private val tryChargeToFull: () -> Boolean,
    private val onChargeToFullFallback: () -> Unit,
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

    /**
     * "Charge to 100%": press the phone's own "Charge to full this time" button, if the app has been allowed to see it
     * (returns true). If not, show that notification for the user to tap, or the battery settings (returns false).
     */
    @JavascriptInterface
    fun chargeToFull(): Boolean {
        if (tryChargeToFull()) return true
        main.post(onChargeToFullFallback)
        return false
    }

    /** Tapping the Next alarm tile: open the phone's Clock app. */
    @JavascriptInterface
    fun openClock() {
        main.post(onOpenClock)
    }
}
