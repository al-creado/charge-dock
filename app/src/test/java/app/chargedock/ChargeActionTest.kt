package app.chargedock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChargeActionTest {
    @Test
    fun recognisesTheNothingButton() {
        assertTrue(ChargeAction.isChargeToFull("Charge to full this time"))
        assertTrue(ChargeAction.isChargeToFull("  CHARGE TO FULL THIS TIME  "))
        assertTrue(ChargeAction.isChargeToFull("Charge to\u00a0full\nthis time"))
        assertTrue(ChargeAction.isChargeToFull("Charge to full"))
        assertTrue(ChargeAction.isChargeToFull("Charge fully this time"))
    }

    @Test
    fun ignoresOtherButtons() {
        for (label in listOf("Reply", "Mark as read", "Snooze", "Open", "Dismiss", "Turn off battery protection", "Charge", "Full screen")) {
            assertFalse(label, ChargeAction.isChargeToFull(label))
        }
    }

    @Test
    fun ignoresNothingAtAll() {
        assertFalse(ChargeAction.isChargeToFull(null))
        assertFalse(ChargeAction.isChargeToFull(""))
        assertFalse(ChargeAction.isChargeToFull("   "))
    }

    @Test
    fun ignoresALongTextThatMerelyMentionsIt() {
        assertFalse(ChargeAction.isChargeToFull("Your phone is paused. You can choose to charge to full this time if you like, or leave it."))
    }

    @Test
    fun accessScriptIsAPlainCall() {
        assertEquals("window.setNotificationAccess(true)", AccessJs.script(true))
        assertEquals("window.setNotificationAccess(false)", AccessJs.script(false))
    }
}
