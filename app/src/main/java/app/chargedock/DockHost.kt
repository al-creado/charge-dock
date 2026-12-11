package app.chargedock

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/** What the dock page can ask of the app: leave the dock, or open the Clock app. Exposed to the page as `DockHost`. */
class DockHost(private val onExit: () -> Unit, private val onOpenClock: () -> Unit) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun exit() {
        main.post(onExit)
    }

    /** Tapping the Next alarm tile: open the phone's Clock app. */
    @JavascriptInterface
    fun openClock() {
        main.post(onOpenClock)
    }
}
