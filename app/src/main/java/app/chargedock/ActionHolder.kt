package app.chargedock

/**
 * Remembers the one notification button the app wants to press, and which notification it belongs to, so that when that
 * notification goes away the button is forgotten. Thread-safe: notifications arrive on one thread, a press on another.
 */
class ActionHolder<T : Any> {
    private val lock = Any()
    private var key: String? = null
    private var action: T? = null

    fun set(newKey: String, newAction: T) = synchronized(lock) {
        key = newKey
        action = newAction
    }

    /** The notification [removedKey] went away: forget the button if it was that notification's. */
    fun forget(removedKey: String) = synchronized(lock) {
        if (key == removedKey) {
            key = null
            action = null
        }
    }

    fun clear() = synchronized(lock) {
        key = null
        action = null
    }

    fun get(): T? = synchronized(lock) { action }
}
