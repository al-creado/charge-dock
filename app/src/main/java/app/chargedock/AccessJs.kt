package app.chargedock

/** The JavaScript call that tells the front page and the dock whether notification access is on. */
object AccessJs {
    fun script(granted: Boolean): String = "window.setNotificationAccess($granted)"
}
