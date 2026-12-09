package com.example

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class RegistrationFlowTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun `onboarding transitions to Google sign in gate`() {
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("onboarding_skip_button").fetchSemanticsNodes().isNotEmpty()
        }

        // Skip onboarding -> GoogleAuthGateScreen
        composeRule.onNodeWithTag("onboarding_skip_button").performClick()
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("google_sign_in_button").fetchSemanticsNodes().isNotEmpty() &&
                composeRule.onAllNodesWithTag("auth_tab_sign_in").fetchSemanticsNodes().isNotEmpty() &&
                composeRule.onAllNodesWithText("Sign in with Google").fetchSemanticsNodes().isNotEmpty()
        }

        composeRule.onNodeWithTag("google_sign_in_button").assertIsDisplayed()
        composeRule.onNodeWithText("Sign in with Google").assertIsDisplayed()

        // Switch to Create Account tab -> Continue with Google to Create Account CTA
        composeRule.onNodeWithTag("auth_tab_create_account").performClick()
        composeRule.waitUntil(timeoutMillis = 4000) {
            composeRule.onAllNodesWithText("Continue with Google to Create Account").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Continue with Google to Create Account").assertIsDisplayed()
    }
}
