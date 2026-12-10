package com.example.core.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

object MediaStorageHelper {
    private const val MAX_DIMENSION_PX = 1080
    private const val JPEG_QUALITY = 86

    /**
     * Copies a temporary Photo Picker (content://) or external URI into app-private
     * internal storage (`filesDir/media/<folder>/...`), scaling large images down so they
     * render reliably across app restarts, receipts, and PDF reports.
     */
    suspend fun persistImage(
        context: Context,
        sourceUri: Uri,
        folder: String = "images"
    ): String? = withContext(Dispatchers.IO) {
        val raw = sourceUri.toString()
        if (raw.startsWith("http://", ignoreCase = true) || raw.startsWith("https://", ignoreCase = true)) {
            return@withContext raw
        }
        val mediaRoot = File(context.filesDir, "media/$folder")
        if (!mediaRoot.exists()) mediaRoot.mkdirs()

        if (raw.startsWith("file://")) {
            val existingFile = sourceUri.path?.let { File(it) }
            if (existingFile != null && existingFile.exists() &&
                existingFile.absolutePath.startsWith(context.filesDir.absolutePath)
            ) {
                return@withContext raw
            }
        }

        val destFile = File(mediaRoot, "${folder}_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}.jpg")
        val decodedBitmap = decodeSampledBitmap(context, sourceUri, MAX_DIMENSION_PX)
        if (decodedBitmap != null) {
            FileOutputStream(destFile).use { out ->
                decodedBitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
            }
            decodedBitmap.recycle()
            return@withContext Uri.fromFile(destFile).toString()
        }

        // Fallback raw stream copy if BitmapFactory could not decode directly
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
     * Decodes a local `file://`, file path, or `content://` image URI into a Bitmap
     * suitable for embedding in PDF receipts and reports.
     */
    fun loadBitmap(context: Context, uriString: String?, maxDimensionPx: Int = 360): Bitmap? {
        if (uriString.isNullOrBlank()) return null
        return runCatching {
            val parsed = Uri.parse(uriString)
            when (parsed.scheme?.lowercase()) {
                "file", null -> {
                    val file = File(parsed.path ?: uriString)
                    if (!file.exists()) return null
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeFile(file.absolutePath, bounds)
                    val sample = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxDimensionPx, maxDimensionPx)
                    val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                    BitmapFactory.decodeFile(file.absolutePath, opts)
                }
                "content" -> decodeSampledBitmap(context, parsed, maxDimensionPx)
                else -> null
            }
        }.getOrNull()
    }

    /**
     * Resolves a stored image string into a safe Coil model (`File` for local files if present,
     * remote URL string, or `Uri` if readable).
     */
    fun resolveCoilModel(uriString: String?): Any? {
        if (uriString.isNullOrBlank()) return null
        val trimmed = uriString.trim()
        return when {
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

    private fun scaleDownIfNeeded(bitmap: Bitmap, maxDim: Int): Bitmap {
        val w = bitmap.width
        val h = bitmap.height
        val largest = maxOf(w, h)
        if (largest <= maxDim) return bitmap
        val ratio = maxDim.toFloat() / largest.toFloat()
        val targetW = (w * ratio).toInt().coerceAtLeast(1)
        val targetH = (h * ratio).toInt().coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
        if (scaled !== bitmap) bitmap.recycle()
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
