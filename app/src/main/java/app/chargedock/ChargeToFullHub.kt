package app.chargedock

import android.app.PendingIntent

/** Holds the phone's "Charge to full this time" button, when the notification listener has seen it, and presses it. */
object ChargeToFullHub {
    private val holder = ActionHolder<PendingIntent>()

    fun set(key: String, action: PendingIntent) = holder.set(key, action)

    fun forget(key: String) = holder.forget(key)

    fun clear() = holder.clear()

    /** Looks through the notifications on screen now; set by the listener while Android has it connected. */
    @Volatile
    var rescan: (() -> Unit)? = null

    /** True if the button was pressed. False if there is no such button on screen (or it has been cancelled). */
    fun press(): Boolean {
        rescan?.invoke()   // a fresh look, in case the notification was missed or replaced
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
