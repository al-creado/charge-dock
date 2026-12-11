package app.chargedock

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import android.webkit.WebView

/** Watches the phone's ambient light sensor while the dock is showing and tells the page how bright the room is. */
class LightFeed(context: Context, private val webView: WebView) {
    private val manager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val sensor: Sensor? = manager.getDefaultSensor(Sensor.TYPE_LIGHT)
    private var registered = false
    private var pageLoaded = false
    private var latest: String? = null
    private var lastSent: Float? = null
    private var lastSentAt = 0L

    private val listener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            val lux = event.values.firstOrNull() ?: return
            val now = SystemClock.elapsedRealtime()
            if (!LightJs.shouldSend(lastSent, lux, now - lastSentAt)) return
            lastSent = lux
            lastSentAt = now
            val script = LightJs.script(lux)
            latest = script
            if (pageLoaded) webView.evaluateJavascript(script, null)
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
    }

    /** Phones without a light sensor simply never report; the page then dims by the clock only. */
    fun start() {
        if (registered || sensor == null) return
        manager.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        registered = true
    }

    fun stop() {
        if (!registered) return
        manager.unregisterListener(listener)
        registered = false
        lastSent = null   // the next start sends a fresh reading straight away
    }

    /** Called when the page has loaded: sends the latest reading, which may have arrived earlier. */
    fun onPageLoaded() {
        pageLoaded = true
        latest?.let { webView.evaluateJavascript(it, null) }
    }
}
