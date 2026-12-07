package com.example

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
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
    fun `user can register account and register business end to end`() {
        composeRule.mainClock.advanceTimeBy(1500)
        composeRule.waitUntil(timeoutMillis = 5000) {
            composeRule.onAllNodesWithTag("onboarding_skip_button").fetchSemanticsNodes().isNotEmpty()
        }

        // Skip onboarding -> LoginScreen
        composeRule.onNodeWithTag("onboarding_skip_button").performClick()
        composeRule.waitUntil(timeoutMillis = 5000) {
            composeRule.onAllNodesWithTag("go_to_register_button").fetchSemanticsNodes().isNotEmpty()
        }

        // Scroll to Register button on LoginScreen and navigate to RegisterScreen
        composeRule.onNodeWithTag("go_to_register_button").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 5000) {
            composeRule.onAllNodesWithTag("register_name_input").fetchSemanticsNodes().isNotEmpty()
        }

        // Verify validation blocks empty submission
        composeRule.onNodeWithTag("register_submit_button").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 3000) {
            composeRule.onAllNodesWithText("Full name is required").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Full name is required").assertIsDisplayed()

        // Verify invalid email is rejected
        composeRule.onNodeWithTag("register_name_input").performScrollTo().performTextInput("Kano Merchant")
        composeRule.onNodeWithTag("register_email_input").performScrollTo().performTextInput("not-an-email")
        composeRule.onNodeWithTag("register_phone_input").performScrollTo().performTextInput("08012345678")
        composeRule.onNodeWithTag("register_password_input").performScrollTo().performTextInput("123")
        composeRule.onNodeWithTag("register_submit_button").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 3000) {
            composeRule.onAllNodesWithText("Enter a valid email address").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Enter a valid email address").assertIsDisplayed()

        // Fix email, verify short password is rejected
        composeRule.onNodeWithTag("register_email_input").performScrollTo().performTextReplacement("merchant@ibkha.ng")
        composeRule.onNodeWithTag("register_submit_button").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 3000) {
            composeRule.onAllNodesWithText("Password must be at least 6 characters").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Password must be at least 6 characters").assertIsDisplayed()

        // Fix password and submit valid registration
        composeRule.onNodeWithTag("register_password_input").performScrollTo().performTextReplacement("securepass")
        composeRule.onNodeWithTag("register_submit_button").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("biz_name_input").fetchSemanticsNodes().isNotEmpty()
        }

        // Verify empty business name is blocked
        composeRule.onNodeWithTag("biz_register_submit").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 3000) {
            composeRule.onAllNodesWithText("Business name is required").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Business name is required").assertIsDisplayed()

        // Register business and verify Dashboard renders the new business
        composeRule.onNodeWithTag("biz_name_input").performScrollTo().performTextInput("Kano Supermart")
        composeRule.onNodeWithTag("biz_register_submit").performScrollTo().performClick()
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("notifications_button").fetchSemanticsNodes().isNotEmpty()
        }

        composeRule.onNodeWithText("Kano Supermart").assertIsDisplayed()
    }
}
