package app.chargedock

/** Builds the JavaScript call that hands the notification counts to the dock page. */
object NotificationJs {
    fun script(items: List<AppCount>): String =
        "window.setNotifications([" +
            items.joinToString(",") { "{\"app\":${JsText.quote(it.app)},\"count\":${it.count}}" } +
            "])"
}
