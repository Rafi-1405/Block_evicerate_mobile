package com.rafi.blockeviscerate

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Manual-only in-app GitHub Releases APK updater & haptics bridge.
 * Never touches the network unless checkAndDownload() is triggered by the user.
 */
class AppUpdater(private val activity: Activity, private val webView: WebView) {

    private val executor = Executors.newSingleThreadExecutor()

    @JavascriptInterface
    fun vibrate(ms: Int) {
        val dur = ms.coerceIn(10, 250).toLong()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.vibrate(VibrationEffect.createOneShot(dur, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                val v = activity.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(dur, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    v.vibrate(dur)
                }
            }
        } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun checkAndDownload(repo: String, currentVersion: String) {
        val safeRepo = repo.trim().takeIf { Regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$").matches(it) }
        if (safeRepo == null) {
            emit("error", "Invalid GitHub repo format.", 0, true)
            return
        }

        executor.execute {
            try {
                emit("checking", "Contacting GitHub Releases for $safeRepo...", 12, false)
                val apiUrl = URL("https://api.github.com/repos/$safeRepo/releases/latest")
                val conn = (apiUrl.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 12000
                    readTimeout = 15000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "BlockEviscerateMobile/$currentVersion")
                }

                val code = conn.responseCode
                if (code == 404) {
                    emit("uptodate", "v$currentVersion installed. No GitHub Release published yet.", 100, true)
                    conn.disconnect()
                    return@execute
                }
                if (code !in 200..299) {
                    emit("error", "GitHub returned HTTP $code.", 0, true)
                    conn.disconnect()
                    return@execute
                }

                val body = conn.inputStream.bufferedReader().use { it.readText() }
                conn.disconnect()

                val json = JSONObject(body)
                val latestTag = json.optString("tag_name", currentVersion)
                if (!isNewer(latestTag, currentVersion)) {
                    emit("uptodate", "Already up to date (v$currentVersion).", 100, true)
                    return@execute
                }

                val assets = json.optJSONArray("assets")
                var apkUrl: String? = null
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.getJSONObject(i)
                        val name = a.optString("name", "")
                        if (name.endsWith(".apk", ignoreCase = true)) {
                            apkUrl = a.optString("browser_download_url", "")
                            break
                        }
                    }
                }
                if (apkUrl.isNullOrBlank() || !apkUrl.startsWith("https://")) {
                    emit("error", "Release $latestTag found, but no HTTPS .apk asset is attached.", 100, true)
                    return@execute
                }

                emit("downloading", "Downloading $latestTag APK inside app...", 25, false)
                val outDir = File(activity.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(outDir, "BlockEviscerate-$latestTag.apk")
                downloadFile(apkUrl, apkFile) { pct ->
                    emit("downloading", "Downloading $latestTag ($pct%)...", 25 + (pct * 0.7).toInt(), false)
                }

                emit("installing", "Launching Android installer for $latestTag...", 100, true)
                activity.runOnUiThread { installApkInApp(apkFile) }
            } catch (e: Exception) {
                emit("error", "Update failed (offline gameplay unaffected): ${e.message}", 0, true)
            }
        }
    }

    private fun downloadFile(urlStr: String, dest: File, onProgress: (Int) -> Unit) {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = true
            connectTimeout = 15000
            readTimeout = 30000
        }
        val total = conn.contentLengthLong
        conn.inputStream.use { input ->
            FileOutputStream(dest).use { output ->
                val buf = ByteArray(16384)
                var read: Int
                var written = 0L
                var lastPct = -1
                while (input.read(buf).also { read = it } != -1) {
                    output.write(buf, 0, read)
                    written += read
                    if (total > 0) {
                        val pct = ((written * 100) / total).toInt().coerceIn(0, 100)
                        if (pct != lastPct && pct % 5 == 0) {
                            lastPct = pct
                            onProgress(pct)
                        }
                    }
                }
            }
        }
        conn.disconnect()
    }

    private fun installApkInApp(apkFile: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !activity.packageManager.canRequestPackageInstalls()
        ) {
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${activity.packageName}")
            )
            activity.startActivity(permIntent)
            emit("permission", "Enable 'Allow from this source', then tap Check for Updates again.", 100, true)
            return
        }

        val uri = FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(intent)
    }

    private fun isNewer(remoteTag: String, localVer: String): Boolean {
        val r = remoteTag.trimStart('v', 'V').split('.').map { it.toIntOrNull() ?: 0 }
        val l = localVer.trimStart('v', 'V').split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0..2) {
            val rv = r.getOrElse(i) { 0 }
            val lv = l.getOrElse(i) { 0 }
            if (rv > lv) return true
            if (rv < lv) return false
        }
        return false
    }

    private fun emit(state: String, message: String, progress: Int, done: Boolean) {
        val payload = JSONObject().apply {
            put("state", state)
            put("message", message)
            put("progress", progress)
            put("done", done)
            put("ok", state != "error")
        }.toString()
        activity.runOnUiThread {
            webView.evaluateJavascript("window.__bemUpdateCallback && window.__bemUpdateCallback($payload);", null)
        }
    }

    fun shutdown() {
        executor.shutdownNow()
    }
}
