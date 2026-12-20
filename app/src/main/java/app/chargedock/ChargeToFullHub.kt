package app.chargedock

import android.app.PendingIntent

/** Holds the phone's "Charge to full this time" button, when the notification listener has seen it, and presses it. */
object ChargeToFullHub {
    private val holder = ActionHolder<PendingIntent>()

    fun set(key: String, action: PendingIntent) = holder.set(key, action)

    fun forget(key: String) = holder.forget(key)

    fun clear() = holder.clear()

    /** True if the button was pressed. False if there is no such button on screen (or it has been cancelled). */
    fun press(): Boolean {
        val action = holder.get() ?: return false
        return try {
            action.send()
            true
        } catch (e: PendingIntent.CanceledException) {
            holder.clear()
            false
        }
    }
}
