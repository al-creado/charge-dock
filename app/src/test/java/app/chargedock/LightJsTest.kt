package app.chargedock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale

class LightJsTest {
    @Test
    fun scriptRoundsToOneDecimal() {
        assertEquals("window.setAmbientLight(3.0)", LightJs.script(3f))
        assertEquals("window.setAmbientLight(120.5)", LightJs.script(120.46f))
    }

    @Test
    fun ignoresDeviceLocale() {
        val saved = Locale.getDefault()
        try {
            Locale.setDefault(Locale.GERMANY)
            assertEquals("window.setAmbientLight(3.5)", LightJs.script(3.5f))
        } finally {
            Locale.setDefault(saved)
        }
    }

    @Test
    fun theFirstReadingIsAlwaysSent() {
        assertTrue(LightJs.shouldSend(null, 0f, 0))
        assertTrue(LightJs.shouldSend(null, 300f, 0))
    }

    @Test
    fun badReadingsAreNeverSent() {
        assertFalse(LightJs.shouldSend(null, Float.NaN, 5000))
        assertFalse(LightJs.shouldSend(10f, -1f, 5000))
    }

    @Test
    fun waitsTwoSecondsBetweenReadings() {
        assertFalse(LightJs.shouldSend(10f, 100f, 1_999))
        assertTrue(LightJs.shouldSend(10f, 100f, 2_000))
    }

    @Test
    fun smallChangesAreSkipped() {
        assertFalse(LightJs.shouldSend(100f, 110f, 5_000))   // 10 percent
        assertTrue(LightJs.shouldSend(100f, 120f, 5_000))    // a fifth
        assertFalse(LightJs.shouldSend(2f, 2.8f, 5_000))     // under one lux
        assertTrue(LightJs.shouldSend(2f, 3f, 5_000))
    }
}
