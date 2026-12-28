package androidx.webkit

class WebViewAssetLoader {
    fun interface PathHandler { fun handle(path: String): android.webkit.WebResourceResponse? }
    class AssetsPathHandler(context: android.content.Context) : PathHandler { override fun handle(path: String): android.webkit.WebResourceResponse? = null }
    class Builder { fun addPathHandler(path: String, handler: PathHandler): Builder = this; fun build() = WebViewAssetLoader() }
    fun shouldInterceptRequest(url: android.net.Uri): android.webkit.WebResourceResponse? = null
}
