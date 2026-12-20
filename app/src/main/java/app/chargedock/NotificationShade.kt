package app.chargedock

import android.content.Context

/**
 * Pulls the notification shade down, so a notification from another app (the phone's own Charging Assistant, with its
 * "Charge to full this time" button) is on screen to tap. The app cannot read or press anything in it.
 *
 * Android has no public call for this, so it uses the status bar service's own method, which has existed on every Android
 * version so far. If a phone refuses, [expand] returns false and the caller falls back to something else.
 */
object NotificationShade {
    fun expand(context: Context): Boolean = try {
        val service = context.getSystemService("statusbar")
        if (service == null) {
            false
        } else {
            service.javaClass.getMethod("expandNotificationsPanel").invoke(service)
            true
        }
    } catch (e: Exception) {
        false
    }
}
