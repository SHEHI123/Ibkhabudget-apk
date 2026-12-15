package com.example

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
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
    fun `onboarding transitions to dual Google and Email auth gate`() {
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("onboarding_skip_button").fetchSemanticsNodes().isNotEmpty()
        }

        // Skip onboarding -> GoogleAuthGateScreen
        composeRule.onNodeWithTag("onboarding_skip_button").performClick()
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("google_sign_in_button").fetchSemanticsNodes().isNotEmpty() &&
                composeRule.onAllNodesWithText("Continue with Google").fetchSemanticsNodes().isNotEmpty()
        }

        // Google Sign-In remains optional at top
        composeRule.onNodeWithTag("google_sign_in_button").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("Continue with Google").performScrollTo().assertIsDisplayed()

        // Email/Password Sign In & Create Account tabs match website auth
        composeRule.onNodeWithTag("auth_tab_sign_in").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("auth_tab_register").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("auth_email_input").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("auth_password_input").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("auth_submit_sign_in").performScrollTo().assertIsDisplayed()

        // Switching to Create Account reveals Full Name and Confirm Password
        composeRule.onNodeWithTag("auth_tab_register").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 3000) {
            composeRule.onAllNodesWithTag("auth_fullname_input").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithTag("auth_fullname_input").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("auth_confirm_password_input").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("auth_submit_register").performScrollTo().assertIsDisplayed()
    }
}
