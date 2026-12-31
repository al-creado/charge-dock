package app.chargedock

import org.junit.Assert.assertEquals
import org.junit.Test

class OrientationMathTest {
    @Test
    fun snapsTheSensorAngleToTheNearestQuarterTurn() {
        val expected = mapOf(0 to 0, 44 to 0, 45 to 90, 134 to 90, 135 to 180, 224 to 180, 225 to 270, 314 to 270, 315 to 0, 359 to 0, 360 to 0)
        for ((angle, snapped) in expected) assertEquals("angle $angle", snapped, OrientationMath.snap(angle))
    }

    @Test
    fun the_dock_never_settles_upside_down() {
        for (angle in 135..224) for (held in listOf(0, 90, 270)) assertEquals(held, OrientationMath.steadyQuarter(angle, held))
        assertEquals(0, OrientationMath.steadyQuarter(180, null))
    }

    @Test
    fun a_half_way_tilt_changes_nothing_but_a_clear_turn_does() {
        for (angle in listOf(31, 45, 59, 121)) for (held in listOf(0, 90, 270)) assertEquals("angle $angle", held, OrientationMath.steadyQuarter(angle, held))
        for ((angle, quarter) in mapOf(0 to 0, 30 to 0, 330 to 0, 60 to 90, 120 to 90, 240 to 270, 300 to 270)) for (held in listOf(0, 90, 270)) assertEquals("angle $angle", quarter, OrientationMath.steadyQuarter(angle, held))
        assertEquals(90, OrientationMath.steadyQuarter(50, null))
    }

    @Test
    fun upright_phone_in_a_portrait_window_needs_no_turn() {
        assertEquals(0, OrientationMath.contentRotation(displayRotation = 0, deviceAngle = 0))
    }

    @Test
    fun phone_on_its_side_in_a_portrait_window_turns_the_dock_to_landscape() {
        // The window is stuck in portrait (rotation 0) but the phone is turned: the dock must turn the other way.
        assertEquals(-90, OrientationMath.contentRotation(displayRotation = 0, deviceAngle = 90))
        assertEquals(90, OrientationMath.contentRotation(displayRotation = 0, deviceAngle = 270))
    }

    @Test
    fun upside_down_phone_turns_the_dock_all_the_way_round() {
        assertEquals(180, OrientationMath.contentRotation(displayRotation = 0, deviceAngle = 180))
    }

    @Test
    fun when_the_system_already_follows_the_phone_nothing_more_is_needed() {
        assertEquals(0, OrientationMath.contentRotation(displayRotation = 1, deviceAngle = 270))
        assertEquals(0, OrientationMath.contentRotation(displayRotation = 3, deviceAngle = 90))
        assertEquals(0, OrientationMath.contentRotation(displayRotation = 2, deviceAngle = 180))
    }

    @Test
    fun a_landscape_window_with_an_upright_phone_turns_the_dock_back_to_portrait() {
        assertEquals(-90, OrientationMath.contentRotation(displayRotation = 1, deviceAngle = 0))
    }

    @Test
    fun results_are_always_one_of_four_turns() {
        for (rotation in 0..3) for (angle in 0..359) {
            assertEquals(true, OrientationMath.contentRotation(rotation, angle) in listOf(-90, 0, 90, 180))
        }
    }
}
