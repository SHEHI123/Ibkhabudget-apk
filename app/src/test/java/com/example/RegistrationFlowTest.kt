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
    fun `onboarding transitions to unified Continue with Google gate`() {
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("onboarding_skip_button").fetchSemanticsNodes().isNotEmpty()
        }

        // Skip onboarding -> GoogleAuthGateScreen
        composeRule.onNodeWithTag("onboarding_skip_button").performClick()
        composeRule.waitUntil(timeoutMillis = 8000) {
            composeRule.onAllNodesWithTag("google_sign_in_button").fetchSemanticsNodes().isNotEmpty() &&
                composeRule.onAllNodesWithText("Continue with Google").fetchSemanticsNodes().isNotEmpty()
        }

        composeRule.onNodeWithTag("google_sign_in_button").assertIsDisplayed()
        composeRule.onNodeWithText("Continue with Google").assertIsDisplayed()
        assert(composeRule.onAllNodesWithTag("auth_tab_sign_in").fetchSemanticsNodes().isEmpty())
        assert(composeRule.onAllNodesWithTag("auth_tab_create_account").fetchSemanticsNodes().isEmpty())
    }
}
