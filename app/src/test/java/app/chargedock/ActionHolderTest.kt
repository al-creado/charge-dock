package app.chargedock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ActionHolderTest {
    @Test
    fun startsEmpty() {
        assertNull(ActionHolder<String>().get())
    }

    @Test
    fun remembersTheLatestAction() {
        val h = ActionHolder<String>()
        h.set("a", "first")
        h.set("b", "second")
        assertEquals("second", h.get())
    }

    @Test
    fun forgetsWhenItsOwnNotificationGoes() {
        val h = ActionHolder<String>()
        h.set("a", "press me")
        h.forget("a")
        assertNull(h.get())
    }

    @Test
    fun ignoresAnotherNotificationGoing() {
        val h = ActionHolder<String>()
        h.set("a", "press me")
        h.forget("other")
        assertEquals("press me", h.get())
    }

    @Test
    fun forgetsAfterANewerNotificationReplacedTheOldOne() {
        val h = ActionHolder<String>()
        h.set("old", "old action")
        h.set("new", "new action")
        h.forget("old")                       // the old one going away must not drop the new one
        assertEquals("new action", h.get())
    }

    @Test
    fun clearEmpties() {
        val h = ActionHolder<String>()
        h.set("a", "x")
        h.clear()
        assertNull(h.get())
    }
}
