package com.moneyhistory.sync

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit

data class UploadOutcome(
    val status: String, // QUEUED | DUPLICATE | ERROR
    val message: String,
)

object SlipUploader {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(50, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    fun buildWatchedFolderKeywords(cfg: SyncConfig): List<String> {
        val folders = mutableListOf<String>()
        if (cfg.watchScb) folders.addAll(listOf("scb", "scb easy"))
        if (cfg.watchKbank) folders.addAll(listOf("k plus", "kplus", "kbank", "make by kbank"))
        if (cfg.watchDime) folders.addAll(listOf("dime"))
        if (cfg.watchPaoTang) folders.addAll(listOf("paotang", "krungthai"))
        if (cfg.watchScreenshots) folders.add("screenshots")
        return folders
    }

    private fun compressUriToJpeg(context: Context, uri: Uri): ByteArray? {
        val rawStream = context.contentResolver.openInputStream(uri) ?: return null
        val original = rawStream.use { BitmapFactory.decodeStream(it) } ?: return null

        val maxWidth = 1280
        val scaled = if (original.width > maxWidth) {
            val ratio = maxWidth.toFloat() / original.width.toFloat()
            val targetH = (original.height * ratio).toInt().coerceAtLeast(1)
            Bitmap.createScaledBitmap(original, maxWidth, targetH, true).also {
                if (it != original) original.recycle()
            }
        } else {
            original
        }

        val baos = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, 88, baos)
        scaled.recycle()
        return baos.toByteArray()
    }

    fun uploadSlipUri(
        context: Context,
        cfg: SyncConfig,
        uri: Uri,
        fileName: String,
    ): UploadOutcome {
        if (cfg.apiUrl.isBlank() || cfg.apiToken.isBlank()) {
            return UploadOutcome("ERROR", "ยังไม่ได้ตั้งค่า Server URL หรือ API Token")
        }

        val jpegBytes = compressUriToJpeg(context, uri)
            ?: return UploadOutcome("ERROR", "อ่านไฟล์ภาพไม่ได้: $fileName")

        val body = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart(
                "file",
                fileName,
                jpegBytes.toRequestBody("image/jpeg".toMediaType())
            )
            .addFormDataPart("channel", "ANDROID_APP")
            .build()

        val req = Request.Builder()
            .url("${cfg.apiUrl.trimEnd('/')}/api/slips/ingest")
            .header("Authorization", "Bearer ${cfg.apiToken}")
            .post(body)
            .build()

        return try {
            client.newCall(req).execute().use { resp ->
                val text = resp.body?.string() ?: "{}"
                val json = try { JSONObject(text) } catch (_: Exception) { JSONObject() }
                val st = json.optString("status")
                when {
                    resp.code == 201 && st == "QUEUED" -> {
                        val slip = json.optJSONObject("slip")
                        val amt = slip?.optString("parsedAmount", "") ?: ""
                        val note = slip?.optString("parsedNote", "") ?: ""
                        UploadOutcome("QUEUED", "ส่งเข้า Inbox แล้ว: ฿$amt ${note.take(24)}".trim())
                    }
                    resp.isSuccessful && st == "DUPLICATE" -> {
                        UploadOutcome("DUPLICATE", "ข้ามสลิปซ้ำ: $fileName")
                    }
                    else -> {
                        val err = json.optString("error", "HTTP ${resp.code}")
                        UploadOutcome("ERROR", "$fileName: $err")
                    }
                }
            }
        } catch (e: Exception) {
            UploadOutcome("ERROR", "เชื่อมต่อไม่สำเร็จ: ${e.message ?: "network error"}")
        }
    }

    fun scanAndUploadNewSlips(context: Context): Triple<Int, Int, Int> {
        val store = SyncStore(context)
        val cfg = store.loadConfig()
        if (cfg.apiUrl.isBlank() || cfg.apiToken.isBlank()) return Triple(0, 0, 0)

        val folderKeywords = buildWatchedFolderKeywords(cfg)
        if (folderKeywords.isEmpty()) return Triple(0, 0, 0)

        val sinceSec = store.getLastSyncTimestampSec()
        val projection = mutableListOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.DATE_ADDED,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projection.add(MediaStore.Images.Media.RELATIVE_PATH)
        } else {
            @Suppress("DEPRECATION")
            projection.add(MediaStore.Images.Media.DATA)
        }

        val selection = "${MediaStore.Images.Media.DATE_ADDED} >= ?"
        val selectionArgs = arrayOf(sinceSec.toString())
        val sortOrder = "${MediaStore.Images.Media.DATE_ADDED} ASC"

        var queued = 0
        var dupes = 0
        var errors = 0
        var latestSeen = sinceSec

        context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            selection,
            selectionArgs,
            sortOrder
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
            val pathCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                cursor.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
            } else {
                @Suppress("DEPRECATION")
                cursor.getColumnIndex(MediaStore.Images.Media.DATA)
            }

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val idStr = id.toString()
                if (store.isAlreadyUploaded(idStr)) continue

                val pathStr = if (pathCol >= 0) (cursor.getString(pathCol) ?: "").lowercase() else ""
                val nameStr = cursor.getString(nameCol) ?: "slip_$id.jpg"
                val addedSec = cursor.getLong(dateCol)

                val matchesFolder = folderKeywords.any { kw -> pathStr.contains(kw) }
                if (!matchesFolder) continue

                val uri = ContentUris.withAppendedId(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    id
                )

                val outcome = uploadSlipUri(context, cfg, uri, nameStr)
                when (outcome.status) {
                    "QUEUED" -> {
                        queued++
                        store.markUploaded(idStr)
                        store.appendLog("✓ ${outcome.message}")
                        if (addedSec > latestSeen) latestSeen = addedSec
                    }
                    "DUPLICATE" -> {
                        dupes++
                        store.markUploaded(idStr)
                        if (addedSec > latestSeen) latestSeen = addedSec
                    }
                    else -> {
                        errors++
                        store.appendLog("✗ ${outcome.message}")
                    }
                }
            }
        }

        if (queued > 0 || dupes > 0) {
            store.setLastSyncTimestampSec(latestSeen)
        }
        return Triple(queued, dupes, errors)
    }
}
