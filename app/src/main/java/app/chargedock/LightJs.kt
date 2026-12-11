package app.chargedock

import java.util.Locale

/** Builds the JavaScript call that hands the room's light level to the dock page, and decides when a new reading is worth sending. */
object LightJs {
    /** `window.setAmbientLight(lux)`. Numbers never follow the device locale. */
    fun script(lux: Float): String = "window.setAmbientLight(" + String.format(Locale.ROOT, "%.1f", lux) + ")"

    private const val MIN_GAP_MS = 2_000L
    private const val MIN_STEP_LUX = 1f
    private const val MIN_STEP_FRACTION = 0.2f

    /**
     * The sensor reports constantly. The first reading is always sent; after that a reading is sent only if at least two
     * seconds have passed and the light changed by a fifth (or one lux, whichever is more), so the page is not flooded.
     */
    fun shouldSend(lastSent: Float?, lux: Float, msSinceLastSent: Long): Boolean {
        if (lux.isNaN() || lux < 0f) return false
        if (lastSent == null) return true
        if (msSinceLastSent < MIN_GAP_MS) return false
        return Math.abs(lux - lastSent) >= maxOf(MIN_STEP_LUX, lastSent * MIN_STEP_FRACTION)
    }
}
