package app.chargedock

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Optional, and off until the user turns on notification access. It does two things:
 *  - counts the notifications showing, per app, for the dock's Notifications card;
 *  - looks for the phone's own "Charge to full this time" button, so the Charge to 100% button can press it.
 *
 * Android shows this service every notification, so the privacy rules here are strict: for each one it reads only which
 * app posted it and the labels of its buttons. It reads no titles and no message text, stores nothing and sends nothing.
 * Only the names, the counts, that button's press handle and its notification's key are kept in memory.
 */
class ChargingNotificationListener : NotificationListenerService() {
    override fun onListenerConnected() {
        active()?.forEach(::remember)
        recount()
    }

    override fun onListenerDisconnected() {
        ChargeToFullHub.clear()
        NotificationHub.update(emptyList())
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn != null) remember(sbn)
        recount()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn != null) ChargeToFullHub.forget(sbn.key)
        recount()
    }

    private fun active(): Array<StatusBarNotification>? = try { activeNotifications } catch (e: SecurityException) { null }

    private fun recount() {
        val labels = (active() ?: return).filter(::counts).map { appLabel(it.packageName) }
        NotificationHub.update(NotificationCounts.fromLabels(labels))
    }

    // Skip ongoing ones (music, downloads), group summaries (they repeat the children), and our own.
    private fun counts(sbn: StatusBarNotification): Boolean =
        !sbn.isOngoing &&
            sbn.packageName != packageName &&
            (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY) == 0

    private fun appLabel(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (e: Exception) {
        NotificationCounts.fallbackName(pkg)   // an app we are not allowed to look up (no launcher icon)
    }

    private fun remember(sbn: StatusBarNotification) {
        val actions = sbn.notification.actions ?: return
        for (button in actions) {
            if (ChargeAction.isChargeToFull(button.title)) {
                button.actionIntent?.let { ChargeToFullHub.set(sbn.key, it) }
                return
            }
        }
    }
}
