package app.chargedock

/**
 * Decides when the navigation bar coming back means "the user swiped up from the bottom edge to leave the dock".
 *
 * The bar is hidden while the dock is on screen, and a swipe from the bottom edge shows it again. But the bar is also
 * visible whenever the dock comes back to the front from another app (the Clock app, for example). That is not a swipe,
 * so it must not close the dock. The detector therefore only counts a visible bar as a swipe when the dock is in front,
 * has the focus, and has seen the bar hidden since it last came to the front.
 */
class BarSwipeDetector {
    private var hiddenSinceFront = false

    /** The dock is leaving the front (another app opens, the screen turns off): forget that the bar was hidden. */
    fun reset() {
        hiddenSinceFront = false
    }

    /**
     * Called each time the window insets change. [barVisible] is whether the navigation bar is showing, [dockInFront]
     * whether the dock is resumed and has the window focus. Returns true when the dock should close.
     */
    fun onNavigationBar(barVisible: Boolean, dockInFront: Boolean): Boolean {
        if (!dockInFront) return false
        if (!barVisible) {
            hiddenSinceFront = true
            return false
        }
        return hiddenSinceFront
    }
}
