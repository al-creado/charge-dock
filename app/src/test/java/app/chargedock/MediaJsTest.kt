package app.chargedock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MediaJsTest {
    @Test
    fun nothingPlaying() = assertEquals("window.setNowPlaying(null)", MediaJs.script(null))

    @Test
    fun aSong() = assertEquals(
        "window.setNowPlaying({\"title\":\"Song\",\"artist\":\"Band\",\"playing\":true,\"position\":61000,\"duration\":180000})",
        MediaJs.script(NowPlaying(" Song ", "Band", true, 61000, 180000)),
    )

    @Test
    fun titlesCannotBreakOutOfTheCall() {
        val js = MediaJs.script(NowPlaying("\"}); alert(1); //", "a\u2028b", false, -1, -1))
        assertTrue(js, js.startsWith("window.setNowPlaying({\"title\":\"\\\"}); alert(1); //\",\"artist\":\"a\\u2028b\""))
    }

    @Test
    fun veryLongTitlesAreCut() = assertTrue(MediaJs.script(NowPlaying("x".repeat(5000), "", true, 0, 0)).length < 400)
}
