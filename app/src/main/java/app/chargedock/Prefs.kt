package app.chargedock

import android.content.Context

/** The few choices the app keeps natively (the dock page keeps its own settings in the page). */
object Prefs {
    private const val FILE = "charge_dock"
    private const val KEEP_ON_LOCK_SCREEN = "keep_on_lock_screen"

    /** Whether the dock should show above the lock screen while it is open. Off by default. */
    fun keepOnLockScreen(context: Context): Boolean =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getBoolean(KEEP_ON_LOCK_SCREEN, false)

    fun setKeepOnLockScreen(context: Context, on: Boolean) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putBoolean(KEEP_ON_LOCK_SCREEN, on).apply()
    }
}
