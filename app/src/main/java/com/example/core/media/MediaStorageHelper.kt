package com.example.core.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

object MediaStorageHelper {
    private const val MAX_CLOUD_DIM_PX = 360
    private const val FALLBACK_CLOUD_DIM_PX = 240
    private const val MAX_SYNC_DATA_URI_CHARS = 140_000
    const val MAX_FIRESTORE_IMAGE_URI_CHARS = 160_000

    private val DATA_IMAGE_REGEX =
        Regex("^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$")

    /**
     * Returns true when [raw] is empty, an HTTP(S) URL, or a compressed base64 data URI
     * accepted by Firestore security rules.
     */
    fun isValidSyncedImageUri(raw: String?): Boolean {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return true
        if (trimmed.length > MAX_FIRESTORE_IMAGE_URI_CHARS) return false
        val lower = trimmed.lowercase()
        if (lower.startsWith("https://") || lower.startsWith("http://")) return true
        return DATA_IMAGE_REGEX.matches(trimmed)
    }

    /**
     * Decodes a picked or local image URI, flattens alpha onto white, compresses it into
     * a compact `data:image/jpeg;base64,...` string (`<= 140k` chars) for cross-platform
     * Firebase Firestore sync (Android + Customer Website), and falls back to HTTP(S) or
     * valid existing data URIs unchanged.
     */
    suspend fun persistImage(
        context: Context,
        sourceUri: Uri,
        folder: String = "images"
    ): String? = withContext(Dispatchers.IO) {
        val raw = sourceUri.toString().trim()
        if (raw.startsWith("http://", ignoreCase = true) || raw.startsWith("https://", ignoreCase = true)) {
            return@withContext raw.takeIf { it.length <= MAX_FIRESTORE_IMAGE_URI_CHARS }
        }
        if (DATA_IMAGE_REGEX.matches(raw) && raw.length <= MAX_FIRESTORE_IMAGE_URI_CHARS) {
            return@withContext raw
        }

        val bitmap = when {
            raw.startsWith("file://", ignoreCase = true) || raw.startsWith("/") -> {
                val path = if (raw.startsWith("/")) raw else sourceUri.path
                path?.let { decodeFileSampledBitmap(File(it), MAX_CLOUD_DIM_PX) }
            }
            else -> decodeSampledBitmap(context, sourceUri, MAX_CLOUD_DIM_PX)
        }

        if (bitmap != null) {
            val encoded = encodeBitmapToDataUri(bitmap)
            bitmap.recycle()
            if (encoded != null) return@withContext encoded
        }

        // Fallback to local file copy only if BitmapFactory could not decode (won't sync to cloud)
        val mediaRoot = File(context.filesDir, "media/$folder")
        if (!mediaRoot.exists()) mediaRoot.mkdirs()
        val destFile = File(mediaRoot, "${folder}_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}.jpg")
        runCatching {
            context.contentResolver.openInputStream(sourceUri)?.use { input ->
                FileOutputStream(destFile).use { output ->
                    input.copyTo(output)
                }
            }
            if (destFile.exists() && destFile.length() > 0L) Uri.fromFile(destFile).toString() else null
        }.getOrNull()
    }

    /**
     * Decodes a `data:image/...;base64,...`, `file://`, file path, or `content://` image URI
     * into a Bitmap suitable for embedding in PDF receipts and reports.
     */
    fun loadBitmap(context: Context, uriString: String?, maxDimensionPx: Int = 360): Bitmap? {
        if (uriString.isNullOrBlank()) return null
        val trimmed = uriString.trim()
        return runCatching {
            if (trimmed.startsWith("data:image/", ignoreCase = true)) {
                val bytes = decodeDataUriBytes(trimmed) ?: return null
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
                val sample = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDimensionPx, maxDimensionPx)
                val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts) ?: return null
                return@runCatching scaleDownIfNeeded(bmp, maxDimensionPx)
            }
            val parsed = Uri.parse(trimmed)
            when (parsed.scheme?.lowercase()) {
                "file", null -> {
                    val file = File(parsed.path ?: trimmed)
                    decodeFileSampledBitmap(file, maxDimensionPx)
                }
                "content" -> decodeSampledBitmap(context, parsed, maxDimensionPx)
                else -> null
            }
        }.getOrNull()
    }

    /**
     * Resolves a stored image string into a safe Coil model (`ByteArray` for synced base64
     * data URIs, `File` for local files if present, remote URL string, or `Uri` if readable).
     */
    fun resolveCoilModel(uriString: String?): Any? {
        if (uriString.isNullOrBlank()) return null
        val trimmed = uriString.trim()
        return when {
            trimmed.startsWith("data:image/", ignoreCase = true) -> decodeDataUriBytes(trimmed)
            trimmed.startsWith("https://", ignoreCase = true) ||
                trimmed.startsWith("http://", ignoreCase = true) -> trimmed
            trimmed.startsWith("file://", ignoreCase = true) -> {
                val path = Uri.parse(trimmed).path ?: return null
                val f = File(path)
                if (f.exists()) f else null
            }
            trimmed.startsWith("/") -> {
                val f = File(trimmed)
                if (f.exists()) f else null
            }
            else -> Uri.parse(trimmed)
        }
    }

    private fun decodeDataUriBytes(dataUri: String): ByteArray? {
        val commaIdx = dataUri.indexOf("base64,")
        if (commaIdx < 0) return null
        val b64 = dataUri.substring(commaIdx + 7)
        if (b64.isBlank()) return null
        return runCatching { Base64.decode(b64, Base64.DEFAULT) }.getOrNull()
    }

    private fun encodeBitmapToDataUri(source: Bitmap): String? {
        val opaque = flattenTransparencyToWhite(source)
        val candidate360 = scaleDownIfNeeded(opaque, MAX_CLOUD_DIM_PX, recycleInput = false)
        tryQualities(candidate360, intArrayOf(82, 68, 54, 42))?.let {
            if (candidate360 !== source) candidate360.recycle()
            if (opaque !== source && opaque !== candidate360) opaque.recycle()
            return it
        }
        val candidate240 = scaleDownIfNeeded(candidate360, FALLBACK_CLOUD_DIM_PX, recycleInput = (candidate360 !== source))
        if (opaque !== source && opaque !== candidate240 && !opaque.isRecycled) opaque.recycle()
        val res = tryQualities(candidate240, intArrayOf(64, 48, 36))
        if (candidate240 !== source && !candidate240.isRecycled) candidate240.recycle()
        return res
    }

    private fun tryQualities(bitmap: Bitmap, qualities: IntArray): String? {
        val baos = ByteArrayOutputStream()
        for (q in qualities) {
            baos.reset()
            bitmap.compress(Bitmap.CompressFormat.JPEG, q, baos)
            val dataUri = "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            if (dataUri.length <= MAX_SYNC_DATA_URI_CHARS) {
                return dataUri
            }
        }
        return null
    }

    private fun flattenTransparencyToWhite(source: Bitmap): Bitmap {
        if (!source.hasAlpha()) return source
        val out = Bitmap.createBitmap(source.width.coerceAtLeast(1), source.height.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        canvas.drawColor(Color.WHITE)
        canvas.drawBitmap(source, 0f, 0f, null)
        return out
    }

    private fun decodeFileSampledBitmap(file: File, maxDim: Int): Bitmap? {
        if (!file.exists()) return null
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            val sample = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDim, maxDim)
            val opts = BitmapFactory.Options().apply { inSampleSize = sample }
            val bmp = BitmapFactory.decodeFile(file.absolutePath, opts) ?: return null
            scaleDownIfNeeded(bmp, maxDim)
        }.getOrNull()
    }

    private fun decodeSampledBitmap(context: Context, uri: Uri, maxDim: Int): Bitmap? {
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, bounds)
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDim, maxDim)
            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            val bmp = context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, decodeOpts)
            } ?: return null
            scaleDownIfNeeded(bmp, maxDim)
        }.getOrNull()
    }

    private fun scaleDownIfNeeded(bitmap: Bitmap, maxDim: Int, recycleInput: Boolean = true): Bitmap {
        val w = bitmap.width
        val h = bitmap.height
        val largest = maxOf(w, h)
        if (largest <= maxDim) return bitmap
        val ratio = maxDim.toFloat() / largest.toFloat()
        val targetW = (w * ratio).toInt().coerceAtLeast(1)
        val targetH = (h * ratio).toInt().coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
        if (recycleInput && scaled !== bitmap) bitmap.recycle()
        return scaled
    }

    private fun calculateInSampleSize(width: Int, height: Int, reqWidth: Int, reqHeight: Int): Int {
        var inSampleSize = 1
        if (height > reqHeight || width > reqWidth) {
            val halfHeight = height / 2
            val halfWidth = width / 2
            while ((halfHeight / inSampleSize) >= reqHeight && (halfWidth / inSampleSize) >= reqWidth) {
                inSampleSize *= 2
            }
        }
        return inSampleSize.coerceAtLeast(1)
    }
}
