package app.chargedock

/** What is playing: shown on the dock and then forgotten. Times are in milliseconds, or -1 when the player does not say. */
data class NowPlaying(val title: String, val artist: String, val playing: Boolean, val positionMs: Long, val durationMs: Long)

/** Builds the JavaScript call that hands the page what is playing, or null for nothing. */
object MediaJs {
    private const val MAX_TEXT = 200

    fun script(now: NowPlaying?): String {
        if (now == null) return "window.setNowPlaying(null)"
        return "window.setNowPlaying({\"title\":${text(now.title)},\"artist\":${text(now.artist)}," +
            "\"playing\":${now.playing},\"position\":${now.positionMs},\"duration\":${now.durationMs}})"
    }

    private fun text(s: String) = JsText.quote(s.trim().take(MAX_TEXT))
}
