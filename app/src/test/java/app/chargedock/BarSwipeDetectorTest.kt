package app.chargedock

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BarSwipeDetectorTest {
    @Test
    fun theBarShowingAfterBeingHiddenIsASwipe() {
        val d = BarSwipeDetector()
        assertFalse(d.onNavigationBar(barVisible = false, dockInFront = true))   // the dock hides the bar
        assertTrue(d.onNavigationBar(barVisible = true, dockInFront = true))     // the user swipes up from the edge
    }

    @Test
    fun theBarShowingBeforeItWasEverHiddenIsNotASwipe() {
        val d = BarSwipeDetector()
        assertFalse(d.onNavigationBar(barVisible = true, dockInFront = true))   // the first insets of a fresh dock
    }

    @Test
    fun comingBackFromAnotherAppIsNotASwipe() {
        // The bug: open the Clock app from the dock, press back, and the dock closed itself.
        val d = BarSwipeDetector()
        assertFalse(d.onNavigationBar(barVisible = false, dockInFront = true))   // the dock is showing, bar hidden
        d.reset()                                                                 // the Clock app opens, the dock leaves the front
        assertFalse(d.onNavigationBar(barVisible = true, dockInFront = false))   // the Clock app has its own bar
        assertFalse(d.onNavigationBar(barVisible = true, dockInFront = true))    // back in the dock: the bar is still showing for a moment
        assertFalse(d.onNavigationBar(barVisible = false, dockInFront = true))   // the dock hides it again
        assertTrue(d.onNavigationBar(barVisible = true, dockInFront = true))     // and a real swipe works again
    }

    @Test
    fun readingsWhileNotInFrontAreIgnored() {
        val d = BarSwipeDetector()
        assertFalse(d.onNavigationBar(barVisible = false, dockInFront = false))  // does not count as "hidden"
        assertFalse(d.onNavigationBar(barVisible = true, dockInFront = true))
    }

    @Test
    fun aSwipeStillClosesAfterTheBarWasHiddenAgainAndAgain() {
        val d = BarSwipeDetector()
        d.onNavigationBar(barVisible = false, dockInFront = true)
        assertTrue(d.onNavigationBar(barVisible = true, dockInFront = true))
        assertTrue(d.onNavigationBar(barVisible = true, dockInFront = true))   // still a swipe if reported again
    }
}
