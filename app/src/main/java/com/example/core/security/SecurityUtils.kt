package com.example.core.security

import android.util.Base64
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

object SecurityUtils {
    private const val ITERATIONS = 12000
    private const val KEY_LENGTH = 256
    private val random = SecureRandom()

    fun newUuid(): String = UUID.randomUUID().toString()

    fun generateSku(prefix: String = "IBK"): String {
        val code = UUID.randomUUID().toString().substring(0, 6).uppercase()
        return "$prefix-$code"
    }

    fun generateInvoiceNumber(prefix: String = "INV"): String {
        val ts = (System.currentTimeMillis() / 1000L).toString().takeLast(6)
        val suffix = (100..999).random()
        return "$prefix-$ts-$suffix"
    }

    fun generateEan13Barcode(): String {
        val base = "615" + (100000000..999999999).random().toString()
        var sum = 0
        for (i in base.indices) {
            val digit = base[i].digitToInt()
            sum += if (i % 2 == 0) digit else digit * 3
        }
        val check = (10 - (sum % 10)) % 10
        return base + check.toString()
    }

    fun hashSecret(secret: String): String {
        val salt = ByteArray(16)
        random.nextBytes(salt)
        val hash = pbkdf2(secret.toCharArray(), salt)
        val saltB64 = Base64.encodeToString(salt, Base64.NO_WRAP)
        val hashB64 = Base64.encodeToString(hash, Base64.NO_WRAP)
        return "$saltB64:$hashB64"
    }

    fun verifySecret(secret: String, stored: String): Boolean {
        val parts = stored.split(":")
        if (parts.size != 2) return false
        return try {
            val salt = Base64.decode(parts[0], Base64.NO_WRAP)
            val expected = Base64.decode(parts[1], Base64.NO_WRAP)
            val actual = pbkdf2(secret.toCharArray(), salt)
            if (actual.size != expected.size) return false
            var diff = 0
            for (i in actual.indices) {
                diff = diff or (actual[i].toInt() xor expected[i].toInt())
            }
            diff == 0
        } catch (_: Exception) {
            false
        }
    }

    private fun pbkdf2(chars: CharArray, salt: ByteArray): ByteArray {
        val spec = PBEKeySpec(chars, salt, ITERATIONS, KEY_LENGTH)
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    }

    fun sha256Hex(input: String): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        val bytes = digest.digest(input.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun verifyOperatorPin(pin: String, storedHash: String?): Boolean {
        if (storedHash.isNullOrBlank()) return false
        val trimmed = storedHash.trim()
        return if (trimmed.contains(":")) {
            verifySecret(pin, trimmed)
        } else {
            sha256Hex(pin).equals(trimmed, ignoreCase = true)
        }
    }

    private val EMAIL_REGEX = Regex("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")

    fun isValidEmail(email: String): Boolean {
        val trimmed = email.trim()
        return EMAIL_REGEX.matches(trimmed)
    }
}
