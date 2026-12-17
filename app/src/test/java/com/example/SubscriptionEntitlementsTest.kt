package com.example

import com.example.core.finance.BranchProductInput
import com.example.core.finance.BranchSaleInput
import com.example.core.finance.DebtInput
import com.example.core.finance.FinanceEngine
import com.example.core.finance.ProductStockInput
import com.example.core.finance.SaleItemAnalyticsInput
import com.example.core.finance.StaffSaleInput
import com.example.core.finance.TaxSaleInput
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

    @Test
    fun `9 plan capabilities match tier matrix and revoke cleanly when expired`() {
        val free = SubscriptionEntitlements.resolveEffectiveEntitlements(null, emptyList(), baseNow)
        assertFalse(free.capabilities.featureBulkImport)
        assertFalse(free.capabilities.featureQuotes)
        assertFalse(free.capabilities.featureWholesale)
        assertFalse(free.capabilities.featureStarterReports)
        assertFalse(free.capabilities.featureCashShifts)
        assertFalse(free.capabilities.featureAutoReorder)
        assertFalse(free.capabilities.featureDeepAnalytics)
        assertFalse(free.capabilities.featureBranchTransfers)
        assertFalse(free.capabilities.featureAuditExport)

        val starter = SubscriptionEntitlements.resolveEffectiveEntitlements(sub("STARTER"), emptyList(), baseNow)
        assertTrue(starter.capabilities.featureBulkImport)
        assertTrue(starter.capabilities.featureQuotes)
        assertTrue(starter.capabilities.featureWholesale)
        assertTrue(starter.capabilities.featureStarterReports)
        assertFalse(starter.capabilities.featureCashShifts)
        assertFalse(starter.capabilities.featureAutoReorder)
        assertFalse(starter.capabilities.featureDeepAnalytics)
        assertFalse(starter.capabilities.featureBranchTransfers)
        assertFalse(starter.capabilities.featureAuditExport)

        val pro = SubscriptionEntitlements.resolveEffectiveEntitlements(sub("PROFESSIONAL"), emptyList(), baseNow)
        assertTrue(pro.capabilities.featureCashShifts)
        assertTrue(pro.capabilities.featureAutoReorder)
        assertTrue(pro.capabilities.featureDeepAnalytics)
        assertFalse(pro.capabilities.featureBranchTransfers)
        assertFalse(pro.capabilities.featureAuditExport)

        val bizPlus = SubscriptionEntitlements.resolveEffectiveEntitlements(sub("BUSINESS_PLUS"), emptyList(), baseNow)
        assertTrue(bizPlus.capabilities.featureBranchTransfers)
        assertTrue(bizPlus.capabilities.featureAuditExport)

        val expiredPro = SubscriptionEntitlements.resolveEffectiveEntitlements(
            subscription = sub("PROFESSIONAL", status = "ACTIVE", renewsAt = baseNow - 8L * dayMs),
            plans = emptyList(),
            nowMs = baseNow
        )
        assertEquals("FREE", expiredPro.effectivePlanCode)
        assertFalse(expiredPro.capabilities.featureCashShifts)
        assertFalse(expiredPro.capabilities.featureBulkImport)
    }

    @Test
    fun `finance engine computes tiered analytics and parses product CSV accurately`() {
        val breakdown = FinanceEngine.computeExpenseBreakdown(
            listOf("Rent" to 60_000L, "Fuel" to 30_000L, "Fuel" to 10_000L)
        )
        assertEquals(2, breakdown.size)
        assertEquals("Rent", breakdown.first().category)
        assertEquals(60.0, breakdown.first().sharePercent, 0.1)

        val aging = FinanceEngine.computeDebtAging(
            debts = listOf(
                DebtInput("d1", "Amina", 10_000L, 0L, baseNow + 2 * dayMs, baseNow - 3 * dayMs),
                DebtInput("d2", "Bola", 20_000L, 0L, baseNow - 10 * dayMs, baseNow - 20 * dayMs),
                DebtInput("d3", "Chidi", 30_000L, 5_000L, baseNow - 70 * dayMs, baseNow - 80 * dayMs)
            ),
            paidByDebtId = mapOf("d2" to 5_000L),
            nowMs = baseNow
        )
        assertEquals(50_000L, aging.totalOutstandingMinor)
        assertEquals(10_000L, aging.buckets[0].amountMinor)
        assertEquals(15_000L, aging.buckets[1].amountMinor)
        assertEquals(25_000L, aging.buckets[3].amountMinor)
        assertEquals("Chidi", aging.overdueAccounts.first().customerName)

        val intel = FinanceEngine.computeProductIntelligence(
            validSaleIds = setOf("s1"),
            items = listOf(
                SaleItemAnalyticsInput("s1", "p1", "Rice 50kg", 2.0, 120_000L, 90_000L),
                SaleItemAnalyticsInput("s_rev", "p1", "Rice 50kg", 1.0, 60_000L, 45_000L)
            )
        )
        assertEquals(1, intel.size)
        assertEquals(30_000L, intel.first().profitMinor)
        assertEquals(25.0, intel.first().marginPercent, 0.1)

        val stockHealth = FinanceEngine.computeDeadAndExpiringStock(
            products = listOf(
                ProductStockInput("p1", "Milk", "tin", 10.0, 1_000L, baseNow + 5 * dayMs, false),
                ProductStockInput("p2", "Kettle", "pcs", 2.0, 5_000L, null, false)
            ),
            recentValidSaleIds = setOf("s1"),
            saleProductLinks = listOf("s1" to "p1"),
            nowMs = baseNow
        )
        assertEquals(10_000L, stockHealth.expiringRiskMinor)
        assertEquals(10_000L, stockHealth.deadStockLockedMinor)

        val staff = FinanceEngine.computeStaffPerformance(
            listOf(
                StaffSaleInput("Zainab", "COMPLETED", 50_000L, 1_000L),
                StaffSaleInput("Zainab", "REVERSED", 20_000L, 0L)
            )
        )
        assertEquals(1, staff.first().salesCount)
        assertEquals(1, staff.first().reversalsCount)
        assertEquals(50_000L, staff.first().revenueMinor)

        val branches = FinanceEngine.computeBranchComparison(
            branches = listOf("b1" to "Main", "b2" to "Annex"),
            sales = listOf(BranchSaleInput("b1", "COMPLETED", 100_000L, 60_000L)),
            expenses = listOf("b1" to 15_000L),
            products = listOf(BranchProductInput("b1", false, 5_000L, 4.0))
        )
        assertEquals(25_000L, branches.first { it.branchId == "b1" }.netProfitMinor)
        assertEquals(20_000L, branches.first { it.branchId == "b1" }.stockValueMinor)

        val tax = FinanceEngine.computeTaxSummary(
            listOf(
                TaxSaleInput("COMPLETED", 100_000L, 0L, 7_500L),
                TaxSaleInput("REVERSED", 50_000L, 0L, 3_750L)
            )
        )
        assertEquals(1, tax.taxedInvoicesCount)
        assertEquals(7_500L, tax.vatCollectedMinor)

        val csv = FinanceEngine.parseProductCsv(
            "name,category,sku,barcode,cost,selling,wholesale,qty,min,unit\nPeak Milk,Dairy,PK-1,,450,550,500,24,5,tin"
        )
        assertEquals(1, csv.rows.size)
        assertEquals(0, csv.errors.size)
        assertEquals(45_000L, csv.rows.first().purchasePriceMinor)
        assertEquals(55_000L, csv.rows.first().sellingPriceMinor)
        assertEquals(50_000L, csv.rows.first().wholesalePriceMinor)
    }
}
