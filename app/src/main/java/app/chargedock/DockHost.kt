package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the dock page can ask of the app: leave the dock, open the Clock app, press the phone's charging button, control what is playing. Exposed to the page as `DockHost`. */
class DockHost(
    private val onExit: () -> Unit,
    private val onOpenClock: () -> Unit,
    private val tryChargeToFull: () -> Boolean,
    private val onChargeToFullFallback: () -> Unit,
    private val onHaptic: () -> Unit,
    private val onMedia: (String) -> Unit,
    private val onBrightness: (Float) -> Unit,
    private val onSettingsOpen: (Boolean) -> Unit,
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

    /** The same press without the fallback, for topping up before an alarm: nothing may open by itself while someone sleeps. */
    @JavascriptInterface
    fun pressChargeToFull(): Boolean = tryChargeToFull()

    /** The Now playing card's buttons: "toggle", "next" or "previous". */
    @JavascriptInterface
    fun media(command: String) = onMedia(command)

    /** The wake light: screen brightness for the dock only, from 0 to 1. A negative number hands it back to the phone. */
    @JavascriptInterface
    fun setBrightness(level: Double) {
        val safe = if (level.isNaN() || level < 0) -1f else level.coerceIn(0.01, 1.0).toFloat()
        main.post { onBrightness(safe) }
    }

    /** Settings (or Arrange cards) was opened or closed, so the app can let the phone's back gesture through in one swipe. */
    @JavascriptInterface
    fun settingsOpen(open: Boolean) {
        main.post { onSettingsOpen(open) }
    }

    /** Tapping the Next alarm tile: open the phone's Clock app. */
    @JavascriptInterface
    fun openClock() {
        main.post(onOpenClock)
    }
}
