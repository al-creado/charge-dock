package app.chargedock

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent

/** Opens the phone's own battery settings, where a charge limit can be switched off. Needs no permission. */
object BatterySettings {
    /** True if the settings page opened. [context] may be an activity or a service (the screen saver), so the new task flag is set. */
    fun open(context: Context): Boolean = try {
        context.startActivity(Intent(Intent.ACTION_POWER_USAGE_SUMMARY).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (e: ActivityNotFoundException) {
        false
    }
}
