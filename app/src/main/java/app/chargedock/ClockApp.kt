package app.chargedock

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.AlarmClock

/** Opens the phone's own Clock app on its alarms, so tomorrow's alarm can be set from the dock. Needs no permission. */
object ClockApp {
    /** True if a Clock app opened. [context] may be an activity or a service (the screen saver), so the new task flag is set. */
    fun open(context: Context): Boolean = try {
        context.startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (e: ActivityNotFoundException) {
        false
    }
}
