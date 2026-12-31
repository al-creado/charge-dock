package app.chargedock

import android.content.Context
import android.content.pm.ActivityInfo
import android.os.Handler
import android.os.Looper
import android.view.OrientationEventListener

/**
 * Follows how the phone is held, calmly: [onQuarter] gets 0, 90 or 270 only after the phone has stayed in the new position
 * for [HOLD_MS], and never for upside down. The first position is reported at once, so the dock opens the right way round.
 */
class SteadyOrientation(context: Context, private val onQuarter: (Int) -> Unit) {
    private val main = Handler(Looper.getMainLooper())
    private var current: Int? = null
    private var pending: Int? = null
    private val settle = Runnable { pending?.let { report(it) } }

    private val sensor = object : OrientationEventListener(context) {
        override fun onOrientationChanged(orientation: Int) {
            if (orientation == ORIENTATION_UNKNOWN) return   // lying flat: keep the last position
            val quarter = OrientationMath.steadyQuarter(orientation, current)
            when {
                current == null -> report(quarter)
                quarter == current -> cancel()
                quarter != pending -> { cancel(); pending = quarter; main.postDelayed(settle, HOLD_MS) }
            }
        }
    }

    /** Returns false if the phone has no sensor for this. */
    fun start(): Boolean {
        if (!sensor.canDetectOrientation()) return false
        sensor.enable()
        return true
    }

    fun stop() {
        sensor.disable()
        cancel()
    }

    private fun report(quarter: Int) {
        pending = null
        current = quarter
        onQuarter(quarter)
    }

    private fun cancel() {
        main.removeCallbacks(settle)
        pending = null
    }

    companion object {
        private const val HOLD_MS = 700L

        /** The window orientation that matches a quarter turn of the phone. */
        fun windowOrientation(quarter: Int): Int = when (quarter) {
            90 -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE
            270 -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            else -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
    }
}
