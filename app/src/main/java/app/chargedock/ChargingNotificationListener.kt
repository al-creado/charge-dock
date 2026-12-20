package app.chargedock

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Looks for the phone's own "Charge to full this time" button, so the dock's Charge to 100% button can press it.
 *
 * Android shows this service every notification, so the privacy rules here are strict: for each one it reads only the
 * labels of its buttons, to find that one button. It reads no titles and no message text, stores nothing and sends nothing.
 * Only the button's press handle and the notification's key are kept in memory, and they are dropped when the
 * notification goes away.
 */
class ChargingNotificationListener : NotificationListenerService() {
    override fun onListenerConnected() {
        val active = try { activeNotifications } catch (e: SecurityException) { null } ?: return
        active.forEach(::remember)
    }

    override fun onListenerDisconnected() = ChargeToFullHub.clear()

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn != null) remember(sbn)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn != null) ChargeToFullHub.forget(sbn.key)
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
