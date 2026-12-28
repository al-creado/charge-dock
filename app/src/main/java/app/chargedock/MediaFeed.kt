package app.chargedock

import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.webkit.WebView

/**
 * While the dock is showing, tells the page what is playing and passes its play, pause and skip buttons on to the player.
 * Android only allows this with notification access. The title and artist are shown and never stored or sent.
 */
class MediaFeed(private val context: Context, private val webView: WebView) {
    private val main = Handler(Looper.getMainLooper())
    private val listener = ComponentName(context, ChargingNotificationListener::class.java)
    private val sessions = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
    private var controllers: List<MediaController> = emptyList()
    private var watching = false
    private var pageLoaded = false
    private var lastScript = ""

    private val sessionsChanged = MediaSessionManager.OnActiveSessionsChangedListener { use(it ?: emptyList()) }
    private val playerChanged = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) = push()
        override fun onMetadataChanged(metadata: MediaMetadata?) = push()
    }

    fun start() {
        if (watching) return
        try {
            sessions.addOnActiveSessionsChangedListener(sessionsChanged, listener, main)
            watching = true
            use(sessions.getActiveSessions(listener))
        } catch (e: SecurityException) {
            push()   // no notification access: nothing to show
        }
    }

    fun stop() {
        if (watching) sessions.removeOnActiveSessionsChangedListener(sessionsChanged)
        watching = false
        use(emptyList())
    }

    fun onPageLoaded() {
        pageLoaded = true
        lastScript = ""
        push()
    }

    /** "toggle", "next" or "previous", from the page. */
    fun command(name: String) {
        main.post {
            val player = current() ?: return@post
            val controls = player.transportControls
            when (name) {
                "toggle" -> if (isPlaying(player)) controls.pause() else controls.play()
                "next" -> controls.skipToNext()
                "previous" -> controls.skipToPrevious()
            }
        }
    }

    private fun use(list: List<MediaController>) {
        controllers.forEach { it.unregisterCallback(playerChanged) }
        controllers = list
        controllers.forEach { it.registerCallback(playerChanged, main) }
        push()
    }

    private fun isPlaying(c: MediaController): Boolean =
        c.playbackState?.state.let { it == PlaybackState.STATE_PLAYING || it == PlaybackState.STATE_BUFFERING }

    // The one that is playing, or else the one that was paused.
    private fun current(): MediaController? =
        controllers.firstOrNull(::isPlaying) ?: controllers.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PAUSED }

    private fun nowPlaying(): NowPlaying? {
        val player = current() ?: return null
        val data = player.metadata ?: return null
        val title = data.getText(MediaMetadata.METADATA_KEY_TITLE)?.toString().orEmpty()
        if (title.isBlank()) return null
        val artist = (data.getText(MediaMetadata.METADATA_KEY_ARTIST) ?: data.getText(MediaMetadata.METADATA_KEY_ALBUM_ARTIST))?.toString().orEmpty()
        val duration = data.getLong(MediaMetadata.METADATA_KEY_DURATION).takeIf { it > 0 } ?: -1L
        val state = player.playbackState
        val playing = isPlaying(player)
        var position = state?.position ?: -1L
        if (position >= 0 && state != null && state.state == PlaybackState.STATE_PLAYING && state.lastPositionUpdateTime > 0) {
            position += ((SystemClock.elapsedRealtime() - state.lastPositionUpdateTime) * state.playbackSpeed).toLong()
        }
        return NowPlaying(title, artist, playing, position, duration)
    }

    private fun push() {
        if (!pageLoaded) return
        val script = MediaJs.script(nowPlaying())
        if (script == lastScript) return
        lastScript = script
        webView.evaluateJavascript(script, null)
    }
}
