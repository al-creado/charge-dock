package app.chargedock

/**
 * How far to turn the dock so it is upright for the person holding the phone, even when Android keeps the screen saver's
 * window in portrait.
 */
object OrientationMath {
    /**
     * The phone's tilt as [android.view.OrientationEventListener] reports it (0..359, clockwise from upright),
     * snapped to 0, 90, 180 or 270.
     */
    fun snap(deviceAngle: Int): Int = when (((deviceAngle % 360) + 360) % 360) {
        in 45..134 -> 90
        in 135..224 -> 180
        in 225..314 -> 270
        else -> 0
    }

    /**
     * The quarter turn the dock should settle on: 0 (upright), 90 or 270 (either side), never upside down. Between two
     * positions, or upside down, it keeps [current]. With no [current] yet it takes the nearest one.
     */
    fun steadyQuarter(deviceAngle: Int, current: Int?): Int {
        val quarter = snap(deviceAngle)
        val off = Math.abs((((deviceAngle - quarter) % 360) + 540) % 360 - 180)   // degrees away from that quarter
        if (quarter != 180 && (current == null || off <= 30)) return quarter
        return current ?: 0
    }

    /**
     * Degrees (clockwise) to turn the content: -90, 0, 90 or 180. [displayRotation] is the window's current
     * Surface.ROTATION_* (0..3), which counts the other way from the phone's own tilt: a phone tilted to 270 is ROTATION_90.
     * When the system already rotates the window to match the phone, the answer is 0.
     */
    fun contentRotation(displayRotation: Int, deviceAngle: Int): Int {
        val raw = ((-(displayRotation * 90 + snap(deviceAngle)) % 360) + 360) % 360
        return if (raw == 270) -90 else raw
    }
}
