// The AndroidX signatures the app uses, for the compile check only.
package androidx.core.view

import android.view.View
import android.view.Window

fun interface OnApplyWindowInsetsListener { fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat }

object ViewCompat {
    @JvmStatic fun setOnApplyWindowInsetsListener(view: View, listener: OnApplyWindowInsetsListener?) {}
    @JvmStatic fun onApplyWindowInsets(view: View, insets: WindowInsetsCompat): WindowInsetsCompat = insets
}
object WindowCompat { @JvmStatic fun setDecorFitsSystemWindows(window: Window, fits: Boolean) {} }
class WindowInsetsCompat {
    fun isVisible(typeMask: Int): Boolean = false
    fun getInsets(typeMask: Int): androidx.core.graphics.Insets = TODO()
    object Type {
        fun systemBars(): Int = 0
        fun navigationBars(): Int = 0
        fun displayCutout(): Int = 0
    }
    companion object { @JvmField val CONSUMED = WindowInsetsCompat() }
}
class WindowInsetsControllerCompat(window: Window, view: View) {
    var systemBarsBehavior: Int = 0
    var isAppearanceLightStatusBars: Boolean = false
    var isAppearanceLightNavigationBars: Boolean = false
    fun hide(types: Int) {}
    fun show(types: Int) {}
    companion object { const val BEHAVIOR_DEFAULT = 1; const val BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE = 2 }
}
