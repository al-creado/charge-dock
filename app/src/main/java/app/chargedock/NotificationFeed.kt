package app.chargedock

import android.content.Context
import android.webkit.WebView
import androidx.core.app.NotificationManagerCompat

/** While the dock is showing, tells the page whether notification access is on and keeps its Notifications card up to date. */
class NotificationFeed(private val context: Context, private val webView: WebView) {
    private var started = false
    private var pageLoaded = false
    private val listener: (List<AppCount>) -> Unit = { push() }

    fun start() {
        if (started) return
        started = true
        NotificationHub.addListener(listener)
        if (granted()) ChargingNotificationListener.reconnectIfNeeded(context)
        push()
    }

    fun stop() {
        if (!started) return
        started = false
        NotificationHub.removeListener(listener)
    }

    fun onPageLoaded() {
        pageLoaded = true
        push()
    }

    private fun granted() = NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

    private fun push() {
        if (!pageLoaded) return
        val granted = granted()
        webView.evaluateJavascript(AccessJs.script(granted), null)
        if (granted) webView.evaluateJavascript(NotificationJs.script(NotificationHub.latest), null)
    }
}
