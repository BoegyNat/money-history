package com.moneyhistory.sync

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class SyncConfig(
    val apiUrl: String,
    val apiToken: String,
    val autoSyncEnabled: Boolean,
    val watchScb: Boolean,
    val watchKbank: Boolean,
    val watchDime: Boolean,
    val watchPaoTang: Boolean,
    val watchScreenshots: Boolean,
)

class SyncStore(context: Context) {
    private val prefs = context.getSharedPreferences("mh_sync_prefs", Context.MODE_PRIVATE)

    fun loadConfig(): SyncConfig = SyncConfig(
        apiUrl = prefs.getString("api_url", "") ?: "",
        apiToken = prefs.getString("api_token", "") ?: "",
        autoSyncEnabled = prefs.getBoolean("auto_sync", true),
        watchScb = prefs.getBoolean("watch_scb", true),
        watchKbank = prefs.getBoolean("watch_kbank", true),
        watchDime = prefs.getBoolean("watch_dime", true),
        watchPaoTang = prefs.getBoolean("watch_paotang", true),
        watchScreenshots = prefs.getBoolean("watch_screenshots", false),
    )

    fun saveConfig(cfg: SyncConfig) {
        prefs.edit()
            .putString("api_url", cfg.apiUrl.trim().trimEnd('/'))
            .putString("api_token", cfg.apiToken.trim())
            .putBoolean("auto_sync", cfg.autoSyncEnabled)
            .putBoolean("watch_scb", cfg.watchScb)
            .putBoolean("watch_kbank", cfg.watchKbank)
            .putBoolean("watch_dime", cfg.watchDime)
            .putBoolean("watch_paotang", cfg.watchPaoTang)
            .putBoolean("watch_screenshots", cfg.watchScreenshots)
            .apply()
    }

    fun isAlreadyUploaded(mediaId: String): Boolean {
        val set = prefs.getStringSet("uploaded_ids", emptySet()) ?: emptySet()
        return set.contains(mediaId)
    }

    fun markUploaded(mediaId: String) {
        val existing = (prefs.getStringSet("uploaded_ids", emptySet()) ?: emptySet()).toMutableSet()
        existing.add(mediaId)
        // Keep last 2000 IDs bounded
        val bounded = if (existing.size > 2000) existing.toList().takeLast(1500).toSet() else existing
        prefs.edit().putStringSet("uploaded_ids", bounded).apply()
    }

    fun getLastSyncTimestampSec(): Long {
        // Default: scan only slips from last 7 days on first run to avoid flooding years of old images
        val defaultStart = (System.currentTimeMillis() / 1000L) - (7L * 24L * 3600L)
        return prefs.getLong("last_sync_sec", defaultStart)
    }

    fun setLastSyncTimestampSec(epochSec: Long) {
        prefs.edit().putLong("last_sync_sec", epochSec).apply()
    }

    fun appendLog(message: String) {
        val raw = prefs.getString("sync_logs", "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        val entry = JSONObject().apply {
            put("ts", System.currentTimeMillis())
            put("msg", message)
        }
        val next = JSONArray()
        next.put(entry)
        for (i in 0 until minOf(arr.length(), 29)) {
            next.put(arr.get(i))
        }
        prefs.edit().putString("sync_logs", next.toString()).apply()
    }

    fun getLogs(): List<String> {
        val raw = prefs.getString("sync_logs", "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { return emptyList() }
        val out = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            out.add(obj.optString("msg"))
        }
        return out
    }
}
