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
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

object GoogleAuthHelper {
    private const val TAG = "GoogleAuthHelper"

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
