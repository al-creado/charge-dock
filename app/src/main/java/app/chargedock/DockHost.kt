package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the dock page can ask of the app: leave the dock, or open the Clock app. Exposed to the page as `DockHost`. */
class DockHost(private val onExit: () -> Unit, private val onOpenClock: () -> Unit, private val onHaptic: () -> Unit) {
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

    /** Tapping the Next alarm tile: open the phone's Clock app. */
    @JavascriptInterface
    fun openClock() {
        main.post(onOpenClock)
    }
}
