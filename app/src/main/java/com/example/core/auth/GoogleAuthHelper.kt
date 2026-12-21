package com.example.core.auth

import android.content.Context
import android.util.Log
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.Credential
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.example.R
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseAuthWeakPasswordException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

object GoogleAuthHelper {
    private const val TAG = "GoogleAuthHelper"

    @Volatile
    private var pendingRegEmail: String? = null
    @Volatile
    private var pendingRegName: String? = null

    fun peekPendingFullName(email: String?): String? {
        val norm = email?.trim()?.lowercase().orEmpty()
        val storedEmail = pendingRegEmail
        val storedName = pendingRegName
        return if (norm.isNotBlank() && storedEmail == norm && !storedName.isNullOrBlank()) {
            storedName
        } else {
            null
        }
    }

    fun clearPendingFullName() {
        pendingRegEmail = null
        pendingRegName = null
    }

    fun friendlyAuthError(err: Throwable): String {
        return when (err) {
            is FirebaseAuthUserCollisionException ->
                "An account with this email already exists. Sign in or tap Continue with Google."
            is FirebaseAuthWeakPasswordException ->
                "Password must be at least 6 characters long."
            is FirebaseAuthInvalidUserException ->
                "No account found for this email. Create an account or tap Continue with Google."
            is FirebaseAuthInvalidCredentialsException ->
                "Invalid email or password. If you signed up with Google, tap Continue with Google."
            is FirebaseNetworkException ->
                "Network error. Check your internet connection and try again."
            is FirebaseAuthException -> when (err.errorCode) {
                "ERROR_OPERATION_NOT_ALLOWED" ->
                    "Email/Password sign-in is not enabled in Firebase Authentication Console. Enable Email/Password or use Continue with Google."
                "ERROR_TOO_MANY_REQUESTS" ->
                    "Too many attempts. Please wait a moment and try again."
                "ERROR_INVALID_EMAIL" ->
                    "Please enter a valid email address."
                else -> err.localizedMessage ?: "Authentication failed. Please try again."
            }
            else -> err.localizedMessage ?: "Authentication failed. Please try again."
        }
    }

    suspend fun signInWithEmail(email: String, password: String): Result<FirebaseUser> {
        val cleanEmail = email.trim().lowercase()
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(cleanEmail).matches()) {
            return Result.failure(IllegalArgumentException("Enter a valid email address."))
        }
        if (password.isEmpty()) {
            return Result.failure(IllegalArgumentException("Enter your password."))
        }
        return try {
            clearPendingFullName()
            val authResult = Firebase.auth.signInWithEmailAndPassword(cleanEmail, password).await()
            val user = authResult.user ?: error("Sign-in succeeded but no user was returned.")
            Result.success(user)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(IllegalStateException(friendlyAuthError(e), e))
        }
    }

    suspend fun registerWithEmail(
        fullName: String,
        email: String,
        password: String
    ): Result<FirebaseUser> {
        val cleanName = fullName.trim()
        val cleanEmail = email.trim().lowercase()
        if (cleanName.length < 2) {
            return Result.failure(IllegalArgumentException("Enter your full name (at least 2 characters)."))
        }
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(cleanEmail).matches()) {
            return Result.failure(IllegalArgumentException("Enter a valid email address."))
        }
        if (password.length < 6) {
            return Result.failure(IllegalArgumentException("Password must be at least 6 characters."))
        }
        return try {
            pendingRegEmail = cleanEmail
            pendingRegName = cleanName.take(120)
            val authResult = Firebase.auth.createUserWithEmailAndPassword(cleanEmail, password).await()
            val user = authResult.user ?: error("Account creation succeeded but no user was returned.")
            runCatching {
                user.updateProfile(
                    UserProfileChangeRequest.Builder()
                        .setDisplayName(cleanName.take(120))
                        .build()
                ).await()
            }
            runCatching { user.sendEmailVerification().await() }
            Result.success(user)
        } catch (e: CancellationException) {
            clearPendingFullName()
            throw e
        } catch (e: Exception) {
            clearPendingFullName()
            Result.failure(IllegalStateException(friendlyAuthError(e), e))
        }
    }

    /**
     * Creates a Firebase Auth email/password account for a staff member using an isolated
     * secondary FirebaseApp instance so the signed-in owner is never logged out.
     * Never stores or logs the password.
     */
    suspend fun createStaffAuthAccount(
        context: Context,
        fullName: String,
        email: String,
        password: String
    ): Result<String> {
        val cleanName = fullName.trim().take(120)
        val cleanEmail = email.trim().lowercase()
        if (cleanName.isBlank()) {
            return Result.failure(IllegalArgumentException("Enter the staff member's full name."))
        }
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(cleanEmail).matches()) {
            return Result.failure(IllegalArgumentException("Enter a valid staff email address."))
        }
        if (password.length < 6) {
            return Result.failure(IllegalArgumentException("Staff password must be at least 6 characters."))
        }

        val options = runCatching { FirebaseApp.getInstance().options }.getOrNull()
            ?: return Result.failure(IllegalStateException("Firebase is not initialized yet. Please try again."))

        val appName = "ibkha-staff-creator-${System.currentTimeMillis()}"
        var secondaryApp: FirebaseApp? = null
        return try {
            secondaryApp = FirebaseApp.initializeApp(context.applicationContext, options, appName)
            val secondaryAuth = FirebaseAuth.getInstance(secondaryApp)
            val authResult = secondaryAuth.createUserWithEmailAndPassword(cleanEmail, password).await()
            val staffUser = authResult.user
                ?: return Result.failure(IllegalStateException("Staff account could not be created."))
            val staffUid = staffUser.uid
            if (cleanName.isNotEmpty()) {
                runCatching {
                    staffUser.updateProfile(
                        UserProfileChangeRequest.Builder()
                            .setDisplayName(cleanName)
                            .build()
                    ).await()
                }
            }
            runCatching { secondaryAuth.signOut() }
            Result.success(staffUid)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            val msg = if (e is FirebaseAuthUserCollisionException) {
                "An account with this email already exists. Leave the password blank to invite them so they can sign in with their existing password or Google."
            } else {
                friendlyAuthError(e)
            }
            Result.failure(IllegalStateException(msg, e))
        } finally {
            runCatching { secondaryApp?.delete() }
        }
    }

    suspend fun sendPasswordReset(email: String): Result<Unit> {
        val cleanEmail = email.trim().lowercase()
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(cleanEmail).matches()) {
            return Result.failure(IllegalArgumentException("Enter a valid email address."))
        }
        return try {
            Firebase.auth.sendPasswordResetEmail(cleanEmail).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(IllegalStateException(friendlyAuthError(e), e))
        }
    }

    suspend fun attemptAutoSignIn(context: Context): Result<FirebaseUser?> {
        val existing = runCatching { Firebase.auth.currentUser }.getOrNull()
        if (existing != null) return Result.success(existing)

        return try {
            val credentialManager = CredentialManager.create(context)
            val option = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(true)
                .setServerClientId(context.getString(R.string.default_web_client_id))
                .setAutoSelectEnabled(true)
                .build()
            val request = GetCredentialRequest.Builder()
                .addCredentialOption(option)
                .build()
            val response = withTimeoutOrNull(3_500L) {
                credentialManager.getCredential(context, request)
            } ?: return Result.success(null)
            val user = exchangeCredentialForFirebaseUser(response.credential)
            Result.success(user)
        } catch (e: CancellationException) {
            throw e
        } catch (_: NoCredentialException) {
            Result.success(null)
        } catch (e: GetCredentialException) {
            Log.w(TAG, "Auto sign-in skipped: ${e.message}")
            Result.success(null)
        } catch (e: Exception) {
            Log.w(TAG, "Auto sign-in error: ${e.message}")
            Result.success(null)
        }
    }

    suspend fun exchangeCredentialForFirebaseUser(credential: Credential): FirebaseUser {
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val googleCred = GoogleIdTokenCredential.createFrom(credential.data)
            val firebaseCred = GoogleAuthProvider.getCredential(googleCred.idToken, null)
            val authResult = Firebase.auth.signInWithCredential(firebaseCred).await()
            return authResult.user ?: error("Firebase authentication returned no user")
        }
        error("Unsupported credential type: ${credential.type}")
    }

    suspend fun signOutWithCredentialClear(
        context: Context,
        onTeardownBeforeSignOut: suspend () -> Unit = {}
    ) {
        clearPendingFullName()
        withContext(NonCancellable) {
            runCatching { onTeardownBeforeSignOut() }
            runCatching {
                val cm = CredentialManager.create(context)
                cm.clearCredentialState(ClearCredentialStateRequest())
            }
            runCatching { Firebase.auth.signOut() }
        }
    }
}

@Composable
fun GoogleSignInButton(
    isLoadingExternal: Boolean = false,
    onSignedIn: (FirebaseUser) -> Unit,
    onError: (String) -> Unit,
    modifier: Modifier = Modifier,
    buttonText: String = "Continue with Google"
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var isLoadingLocal by remember { mutableStateOf(false) }
    val busy = isLoadingLocal || isLoadingExternal

    Button(
        onClick = {
            if (busy) return@Button
            isLoadingLocal = true
            scope.launch {
                try {
                    val credentialManager = CredentialManager.create(context)
                    val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(
                        context.getString(R.string.default_web_client_id)
                    ).build()
                    val request = GetCredentialRequest.Builder()
                        .addCredentialOption(signInWithGoogleOption)
                        .build()
                    val result = credentialManager.getCredential(context, request)
                    val user = GoogleAuthHelper.exchangeCredentialForFirebaseUser(result.credential)
                    isLoadingLocal = false
                    onSignedIn(user)
                } catch (_: GetCredentialCancellationException) {
                    Log.w("Auth", "User cancelled credential prompt")
                    isLoadingLocal = false
                } catch (e: CancellationException) {
                    isLoadingLocal = false
                    throw e
                } catch (e: GetCredentialException) {
                    isLoadingLocal = false
                    onError(e.message ?: "Google Sign-In failed. Check network and try again.")
                } catch (e: Exception) {
                    isLoadingLocal = false
                    onError(e.message ?: "Sign-in failed")
                }
            }
        },
        enabled = !busy,
        modifier = modifier
            .fillMaxWidth()
            .height(54.dp)
            .testTag("google_sign_in_button"),
        shape = RoundedCornerShape(14.dp)
    ) {
        if (busy) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
            Spacer(modifier = Modifier.width(10.dp))
            Text("Signing in...")
        } else {
            Icon(Icons.Default.AccountCircle, contentDescription = null, modifier = Modifier.size(22.dp))
            Spacer(modifier = Modifier.width(10.dp))
            Text(buttonText)
        }
    }
}
