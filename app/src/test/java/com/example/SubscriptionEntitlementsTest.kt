package com.example

import com.example.core.security.SubscriptionEntitlements
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SubscriptionEntitlementsTest {

    private val dayMs = 86_400_000L
    private val baseNow = 1_750_000_000_000L

    private fun sub(
        planCode: String,
        status: String = "ACTIVE",
        renewsAt: Long = baseNow + 20L * dayMs,
        graceEndsAt: Long? = null
    ) = SubscriptionEntity(
        id = "sub_1",
        userId = "user_1",
        planCode = planCode,
        billingCycle = "MONTHLY",
        status = status,
        startedAt = baseNow - 10L * dayMs,
        renewsAt = renewsAt,
        graceEndsAt = graceEndsAt
    )

    @Test
    fun `default quotas match canonical 5-quota plan tiers`() {
        val free = SubscriptionEntitlements.defaultPlanQuotas("FREE")
        assertEquals(20, free.maxProducts)
        assertEquals(1, free.maxBusinesses)
        assertEquals(1, free.maxBranches)
        assertEquals(2, free.maxStaff)
        assertEquals(5, free.monthlyExportLimit)

        val starter = SubscriptionEntitlements.defaultPlanQuotas("STARTER")
        assertEquals(500, starter.maxProducts)
        assertEquals(1, starter.maxBusinesses)
        assertEquals(2, starter.maxBranches)
        assertEquals(5, starter.maxStaff)
        assertEquals(50, starter.monthlyExportLimit)

        val pro = SubscriptionEntitlements.defaultPlanQuotas("PROFESSIONAL")
        assertTrue(SubscriptionEntitlements.isUnlimitedQuota(pro.maxProducts))
        assertEquals(3, pro.maxBusinesses)
        assertEquals(5, pro.maxBranches)
        assertEquals(20, pro.maxStaff)
        assertTrue(SubscriptionEntitlements.isUnlimitedQuota(pro.monthlyExportLimit))

        val bizPlus = SubscriptionEntitlements.defaultPlanQuotas("BUSINESS_PLUS")
        assertTrue(SubscriptionEntitlements.isUnlimitedQuota(bizPlus.maxProducts))
        assertEquals(10, bizPlus.maxBusinesses)
        assertTrue(SubscriptionEntitlements.isUnlimitedQuota(bizPlus.maxBranches))
        assertTrue(SubscriptionEntitlements.isUnlimitedQuota(bizPlus.maxStaff))
        assertTrue(SubscriptionEntitlements.isUnlimitedQuota(bizPlus.monthlyExportLimit))
    }

    @Test
    fun `paid plan inside renewal window stays active with full quotas`() {
        val ent = SubscriptionEntitlements.resolveEffectiveEntitlements(
            subscription = sub(planCode = "STARTER", status = "ACTIVE", renewsAt = baseNow + 10L * dayMs),
            plans = emptyList(),
            nowMs = baseNow
        )

        assertEquals("STARTER", ent.effectivePlanCode)
        assertEquals("ACTIVE", ent.effectiveStatus)
        assertTrue(ent.isPaidTier)
        assertFalse(ent.isGracePeriod)
        assertFalse(ent.downgradedToFree)
        assertEquals(500, ent.limits.maxProducts)
        assertEquals(2, ent.limits.maxBranches)
        assertEquals(5, ent.limits.maxStaff)
        assertEquals(50, ent.limits.monthlyExportLimit)
    }

    @Test
    fun `paid plan overdue within 5-day grace preserves paid quotas and flags grace`() {
        val renewsAt = baseNow - 2L * dayMs // 2 days overdue (< 5 day default grace)
        val ent = SubscriptionEntitlements.resolveEffectiveEntitlements(
            subscription = sub(planCode = "PROFESSIONAL", status = "ACTIVE", renewsAt = renewsAt),
            plans = emptyList(),
            nowMs = baseNow
        )

        assertEquals("PROFESSIONAL", ent.effectivePlanCode)
        assertEquals("GRACE", ent.effectiveStatus)
        assertTrue(ent.isGracePeriod)
        assertFalse(ent.isExpired)
        assertFalse(ent.downgradedToFree)
        assertEquals(3, ent.graceDaysRemaining)
        assertEquals(5, ent.limits.maxBranches)
        assertEquals(20, ent.limits.maxStaff)
    }

    @Test
    fun `paid plan overdue past grace automatically downgrades effective quotas to FREE`() {
        val renewsAt = baseNow - 7L * dayMs // 7 days overdue (> 5 day grace)
        val ent = SubscriptionEntitlements.resolveEffectiveEntitlements(
            subscription = sub(planCode = "STARTER", status = "ACTIVE", renewsAt = renewsAt),
            plans = emptyList(),
            nowMs = baseNow
        )

        assertEquals("STARTER", ent.rawPlanCode)
        assertEquals("FREE", ent.effectivePlanCode)
        assertEquals("EXPIRED", ent.effectiveStatus)
        assertTrue(ent.isExpired)
        assertTrue(ent.downgradedToFree)
        assertFalse(ent.isPaidTier)
        assertEquals(20, ent.limits.maxProducts)
        assertEquals(1, ent.limits.maxBranches)
        assertEquals(2, ent.limits.maxStaff)
        assertEquals(5, ent.limits.monthlyExportLimit)
    }

    @Test
    fun `explicitly cancelled paid plan reverts to FREE limits immediately`() {
        val ent = SubscriptionEntitlements.resolveEffectiveEntitlements(
            subscription = sub(planCode = "BUSINESS_PLUS", status = "CANCELLED", renewsAt = baseNow + 20L * dayMs),
            plans = emptyList(),
            nowMs = baseNow
        )

        assertEquals("BUSINESS_PLUS", ent.rawPlanCode)
        assertEquals("FREE", ent.effectivePlanCode)
        assertEquals("CANCELLED", ent.effectiveStatus)
        assertTrue(ent.downgradedToFree)
        assertEquals(1, ent.limits.maxBusinesses)
    }

    @Test
    fun `dynamic firestore plan overrides are applied when present`() {
        val customStarter = SubscriptionPlanEntity(
            id = "plan_starter",
            code = "STARTER",
            name = "Starter Plus",
            monthlyPriceMinor = 250_000L,
            annualPriceMinor = 2_500_000L,
            maxProducts = 750,
            maxBusinesses = 2,
            maxBranches = 4,
            maxStaff = 8,
            monthlyExportLimit = 100,
            featuresSummary = "Custom"
        )
        val ent = SubscriptionEntitlements.resolveEffectiveEntitlements(
            subscription = sub(planCode = "STARTER", status = "ACTIVE"),
            plans = listOf(customStarter),
            nowMs = baseNow
        )

        assertEquals("Starter Plus", ent.effectivePlan.name)
        assertEquals(750, ent.limits.maxProducts)
        assertEquals(2, ent.limits.maxBusinesses)
        assertEquals(4, ent.limits.maxBranches)
        assertEquals(8, ent.limits.maxStaff)
        assertEquals(100, ent.limits.monthlyExportLimit)
    }
}
