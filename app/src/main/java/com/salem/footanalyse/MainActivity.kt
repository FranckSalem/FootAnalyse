package com.salem.footanalyse

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private val io = Executors.newFixedThreadPool(3)

    // Lecture du texte des captures d'écran, directement sur le téléphone (sans internet).
    private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

    private val pickImages =
        registerForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(5)) { uris ->
            if (uris.isNullOrEmpty()) deliverOcr(JSONObject().put("cancel", true))
            else runOcr(uris)
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        // Android 15 et 16 imposent l'affichage bord à bord : on le gère proprement.
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#0B1522"))
        setContentView(web)

        // Évite que le contenu passe sous la barre d'état, la barre de navigation ou le clavier.
        ViewCompat.setOnApplyWindowInsetsListener(web) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true      // sauvegarde des données (bankroll, journal…)
            allowFileAccess = false
            allowContentAccess = false
        }

        web.addJavascriptInterface(NetBridge(), "AndroidNet")
        web.addJavascriptInterface(OcrBridge(), "AndroidOcr")
        web.addJavascriptInterface(ShareBridge(), "AndroidShare")

        web.webViewClient = object : WebViewClient() {
            // Les liens externes (Flashscore, SofaScore, Google) s'ouvrent dans le navigateur.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.scheme == "http" || uri.scheme == "https") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (e: Exception) {
                        // Aucun navigateur disponible : on ignore le lien au lieu de fermer l'application.
                    }
                    return true
                }
                return false
            }
        }

        onBackPressedDispatcher.addCallback(this) {
            if (web.canGoBack()) web.goBack() else finish()
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("file:///android_asset/index.html")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        io.shutdownNow()
        try { recognizer.close() } catch (e: Exception) { }
        web.destroy()
        super.onDestroy()
    }

    /** Connexion internet native vers API-Football (évite les blocages CORS de la WebView). */
    inner class NetBridge {
        @JavascriptInterface
        fun get(id: Int, url: String, key: String) {
            if (!url.startsWith("https://v3.football.api-sports.io/")) {
                deliver(id, -1, "Adresse non autorisée")
                return
            }
            io.execute {
                try {
                    val c = URL(url).openConnection() as HttpURLConnection
                    c.setRequestProperty("x-apisports-key", key)
                    c.setRequestProperty("Accept", "application/json")
                    c.connectTimeout = 15000
                    c.readTimeout = 20000
                    val code = c.responseCode
                    val stream = if (code in 200..299) c.inputStream else c.errorStream
                    val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
                    c.disconnect()
                    deliver(id, code, body)
                } catch (e: Exception) {
                    deliver(id, -1, "Pas de connexion internet. Vérifiez vos données mobiles ou le Wi-Fi.")
                }
            }
        }
    }

    /** Choix des captures d'écran depuis la galerie. */
    inner class OcrBridge {
        @JavascriptInterface
        fun pick() {
            runOnUiThread {
                try {
                    pickImages.launch(
                        PickVisualMediaRequest.Builder()
                            .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            .build()
                    )
                } catch (e: Exception) {
                    deliverOcr(JSONObject().put("error", "Impossible d'ouvrir la galerie."))
                }
            }
        }
    }

    /** Partage d'un texte (sauvegarde des données) vers WhatsApp, Drive, e-mail… */
    inner class ShareBridge {
        @JavascriptInterface
        fun text(title: String, body: String) {
            runOnUiThread {
                try {
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, title)
                        putExtra(Intent.EXTRA_TEXT, body)
                    }
                    startActivity(Intent.createChooser(send, title))
                } catch (e: Exception) { }
            }
        }
    }

    /** Lit chaque image l'une après l'autre et renvoie les lignes de texte avec leur position. */
    private fun runOcr(uris: List<Uri>) {
        val lines = JSONArray()
        fun step(i: Int, yOffset: Int) {
            if (i >= uris.size) {
                deliverOcr(JSONObject().put("lines", lines).put("images", uris.size))
                return
            }
            val image = try {
                InputImage.fromFilePath(this, uris[i])
            } catch (e: Exception) {
                deliverOcr(JSONObject().put("error", "L'image ${i + 1} n'a pas pu être ouverte."))
                return
            }
            recognizer.process(image)
                .addOnSuccessListener { result ->
                    for (block in result.textBlocks) {
                        for (line in block.lines) {
                            val b = line.boundingBox ?: continue
                            lines.put(
                                JSONObject()
                                    .put("t", line.text)
                                    .put("x", b.left)
                                    .put("y", b.top + yOffset)
                                    .put("w", b.width())
                                    .put("h", b.height())
                                    .put("img", i)
                            )
                        }
                    }
                    step(i + 1, yOffset + image.height + 400)
                }
                .addOnFailureListener {
                    deliverOcr(JSONObject().put("error", "La lecture de l'image ${i + 1} a échoué."))
                }
        }
        step(0, 0)
    }

    private fun deliverOcr(obj: JSONObject) {
        val js = "window.__ocrCb && window.__ocrCb(${JSONObject.quote(obj.toString())})"
        runOnUiThread { if (!isFinishing) web.evaluateJavascript(js, null) }
    }

    private fun deliver(id: Int, status: Int, body: String) {
        val js = "window.__netCb($id,$status,${JSONObject.quote(body)})"
        runOnUiThread { if (!isFinishing) web.evaluateJavascript(js, null) }
    }
}
