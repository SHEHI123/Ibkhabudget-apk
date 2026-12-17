package com.example.core.security

import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import kotlin.math.ceil
import kotlin.math.max

data class PlanQuotas(
    val maxProducts: Int, // < 0 means unlimited
    val maxBusinesses: Int, // < 0 means unlimited
    val maxBranches: Int, // < 0 means unlimited
    val maxStaff: Int, // < 0 means unlimited
    val monthlyExportLimit: Int // < 0 means unlimited
)

data class PlanCapabilities(
    val featureBulkImport: Boolean = false,
    val featureQuotes: Boolean = false,
    val featureWholesale: Boolean = false,
    val featureStarterReports: Boolean = false,
    val featureCashShifts: Boolean = false,
    val featureAutoReorder: Boolean = false,
    val featureDeepAnalytics: Boolean = false,
    val featureBranchTransfers: Boolean = false,
    val featureAuditExport: Boolean = false
)

data class EffectiveEntitlements(
    val rawPlanCode: String,
    val effectivePlanCode: String,
    val effectivePlan: SubscriptionPlanEntity,
    val effectiveStatus: String, // ACTIVE, GRACE, EXPIRED, CANCELLED
    val isPaidTier: Boolean,
    val isGracePeriod: Boolean,
    val isExpired: Boolean,
    val downgradedToFree: Boolean,
    val daysUntilRenewal: Int?,
    val graceDaysRemaining: Int?,
    val graceEndsAt: Long?,
    val limits: PlanQuotas,
    val capabilities: PlanCapabilities
)

object SubscriptionEntitlements {
    const val DEFAULT_GRACE_PERIOD_DAYS = 5
    private const val DAY_MS = 86_400_000L

    fun defaultPlanCapabilities(planCode: String): PlanCapabilities =
        when (planCode.trim().uppercase()) {
            "STARTER" -> PlanCapabilities(
                featureBulkImport = true,
                featureQuotes = true,
                featureWholesale = true,
                featureStarterReports = true
            )
            "PROFESSIONAL" -> PlanCapabilities(
                featureBulkImport = true,
                featureQuotes = true,
                featureWholesale = true,
                featureStarterReports = true,
                featureCashShifts = true,
                featureAutoReorder = true,
                featureDeepAnalytics = true
            )
            "BUSINESS_PLUS" -> PlanCapabilities(
                featureBulkImport = true,
                featureQuotes = true,
                featureWholesale = true,
                featureStarterReports = true,
                featureCashShifts = true,
                featureAutoReorder = true,
                featureDeepAnalytics = true,
                featureBranchTransfers = true,
                featureAuditExport = true
            )
            else -> PlanCapabilities()
        }

    fun resolvePlanCapabilities(
        planCode: String,
        plan: SubscriptionPlanEntity? = null
    ): PlanCapabilities {
        if (plan == null) return defaultPlanCapabilities(planCode)
        return PlanCapabilities(
            featureBulkImport = plan.featureBulkImport,
            featureQuotes = plan.featureQuotes,
            featureWholesale = plan.featureWholesale,
            featureStarterReports = plan.featureStarterReports,
            featureCashShifts = plan.featureCashShifts,
            featureAutoReorder = plan.featureAutoReorder,
            featureDeepAnalytics = plan.featureDeepAnalytics,
            featureBranchTransfers = plan.featureBranchTransfers,
            featureAuditExport = plan.featureAuditExport
        )
    }

    fun defaultPlans(): List<SubscriptionPlanEntity> = listOf(
        SubscriptionPlanEntity(
            id = "plan_free",
            code = "FREE",
            name = "Free Plan",
            monthlyPriceMinor = 0L,
            annualPriceMinor = 0L,
            maxProducts = 20,
            maxBusinesses = 1,
            maxBranches = 1,
            maxStaff = 2,
            monthlyExportLimit = 5,
            featureBulkImport = false,
            featureQuotes = false,
            featureWholesale = false,
            featureStarterReports = false,
            featureCashShifts = false,
            featureAutoReorder = false,
            featureDeepAnalytics = false,
            featureBranchTransfers = false,
            featureAuditExport = false,
            featuresSummary = "Up to 20 products, 1 shop, 1 branch, 2 staff, 5 exports/mo & core P&L"
        ),
        SubscriptionPlanEntity(
            id = "plan_starter",
            code = "STARTER",
            name = "Starter Plan",
            monthlyPriceMinor = 200_000L,
            annualPriceMinor = 2_000_000L,
            maxProducts = 500,
            maxBusinesses = 1,
            maxBranches = 2,
            maxStaff = 5,
            monthlyExportLimit = 50,
            featureBulkImport = true,
            featureQuotes = true,
            featureWholesale = true,
            featureStarterReports = true,
            featureCashShifts = false,
            featureAutoReorder = false,
            featureDeepAnalytics = false,
            featureBranchTransfers = false,
            featureAuditExport = false,
            featuresSummary = "500 products, 2 branches, 5 staff, 50 exports, CSV import, Proforma Quotes, Wholesale & Tax/Aging reports"
        ),
        SubscriptionPlanEntity(
            id = "plan_pro",
            code = "PROFESSIONAL",
            name = "Professional Plan",
            monthlyPriceMinor = 500_000L,
            annualPriceMinor = 5_000_000L,
            maxProducts = -1,
            maxBusinesses = 3,
            maxBranches = 5,
            maxStaff = 20,
            monthlyExportLimit = -1,
            featureBulkImport = true,
            featureQuotes = true,
            featureWholesale = true,
            featureStarterReports = true,
            featureCashShifts = true,
            featureAutoReorder = true,
            featureDeepAnalytics = true,
            featureBranchTransfers = false,
            featureAuditExport = false,
            featuresSummary = "Unlimited products & exports, 3 shops, 5 branches, 20 staff, Cash Shifts Z-Report, Auto Reorder & Deep Analytics"
        ),
        SubscriptionPlanEntity(
            id = "plan_biz_plus",
            code = "BUSINESS_PLUS",
            name = "Business Plus",
            monthlyPriceMinor = 1_000_000L,
            annualPriceMinor = 10_000_000L,
            maxProducts = -1,
            maxBusinesses = 10,
            maxBranches = -1,
            maxStaff = -1,
            monthlyExportLimit = -1,
            featureBulkImport = true,
            featureQuotes = true,
            featureWholesale = true,
            featureStarterReports = true,
            featureCashShifts = true,
            featureAutoReorder = true,
            featureDeepAnalytics = true,
            featureBranchTransfers = true,
            featureAuditExport = true,
            featuresSummary = "10 shops, unlimited branches & staff, Branch Transfers, Multi-Shop Executive Rollup & Accountant Audit Pack"
        )
    )

    fun defaultPlanQuotas(planCode: String): PlanQuotas =
        when (planCode.trim().uppercase()) {
            "STARTER" -> PlanQuotas(
                maxProducts = 500,
                maxBusinesses = 1,
                maxBranches = 2,
                maxStaff = 5,
                monthlyExportLimit = 50
            )
            "PROFESSIONAL" -> PlanQuotas(
                maxProducts = -1,
                maxBusinesses = 3,
                maxBranches = 5,
                maxStaff = 20,
                monthlyExportLimit = -1
            )
            "BUSINESS_PLUS" -> PlanQuotas(
                maxProducts = -1,
                maxBusinesses = 10,
                maxBranches = -1,
                maxStaff = -1,
                monthlyExportLimit = -1
            )
            else -> PlanQuotas(
                maxProducts = 20,
                maxBusinesses = 1,
                maxBranches = 1,
                maxStaff = 2,
                monthlyExportLimit = 5
            )
        }

    fun isUnlimitedQuota(limit: Int): Boolean = limit < 0 || limit >= 999_999

    fun toMaxLimitOrUnlimited(limit: Int): Int =
        if (isUnlimitedQuota(limit)) Int.MAX_VALUE else limit.coerceAtLeast(0)

    fun formatQuotaValue(limit: Int): String =
        if (isUnlimitedQuota(limit)) "Unlimited" else limit.toString()

    fun resolvePlanQuotas(
        planCode: String,
        plans: List<SubscriptionPlanEntity>
    ): Pair<SubscriptionPlanEntity, PlanQuotas> {
        val code = planCode.trim().ifBlank { "FREE" }.uppercase()
        val defaults = defaultPlans()
        val defaultPlan = defaults.firstOrNull { it.code == code } ?: defaults.first()
        val matched = plans.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: defaultPlan

        val quotas = PlanQuotas(
            maxProducts = matched.maxProducts,
            maxBusinesses = matched.maxBusinesses,
            maxBranches = matched.maxBranches,
            maxStaff = matched.maxStaff,
            monthlyExportLimit = matched.monthlyExportLimit
        )
        return matched.copy(
            maxProducts = quotas.maxProducts,
            maxBusinesses = quotas.maxBusinesses,
            maxBranches = quotas.maxBranches,
            maxStaff = quotas.maxStaff,
            monthlyExportLimit = quotas.monthlyExportLimit
        ) to quotas
    }

    fun resolveEffectiveEntitlements(
        subscription: SubscriptionEntity?,
        plans: List<SubscriptionPlanEntity>,
        nowMs: Long = System.currentTimeMillis(),
        gracePeriodDays: Int = DEFAULT_GRACE_PERIOD_DAYS
    ): EffectiveEntitlements {
        val rawPlanCode = subscription?.planCode?.trim()?.ifBlank { "FREE" }?.uppercase() ?: "FREE"
        val isPaidRaw = rawPlanCode != "FREE"
        val rawStatus = when (val s = subscription?.status?.trim()?.uppercase() ?: "ACTIVE") {
            "GRACE_PERIOD" -> "GRACE"
            else -> s
        }
        val renewsAt = subscription?.renewsAt ?: (nowMs + 365L * DAY_MS)
        val graceWindowMs = gracePeriodDays.coerceAtLeast(0) * DAY_MS
        val graceEndsAt = if (subscription?.graceEndsAt != null && subscription.graceEndsAt > renewsAt) {
            subscription.graceEndsAt
        } else {
            renewsAt + graceWindowMs
        }

        val effectiveStatus = when {
            !isPaidRaw -> if (rawStatus == "CANCELLED") "CANCELLED" else "ACTIVE"
            rawStatus == "EXPIRED" || rawStatus == "CANCELLED" -> rawStatus
            rawStatus == "GRACE" -> if (nowMs > graceEndsAt) "EXPIRED" else "GRACE"
            else -> when {
                nowMs <= renewsAt -> if (rawStatus == "PENDING_VERIFICATION") "ACTIVE" else rawStatus
                nowMs <= graceEndsAt -> "GRACE"
                else -> "EXPIRED"
            }
        }

        val isExpired = isPaidRaw && (effectiveStatus == "EXPIRED" || effectiveStatus == "CANCELLED")
        val isGracePeriod = isPaidRaw && effectiveStatus == "GRACE"
        val downgradedToFree = isPaidRaw && isExpired
        val effectivePlanCode = if (downgradedToFree) "FREE" else rawPlanCode

        val (effectivePlan, limits) = resolvePlanQuotas(effectivePlanCode, plans)
        val capabilities = PlanCapabilities(
            featureBulkImport = effectivePlan.featureBulkImport,
            featureQuotes = effectivePlan.featureQuotes,
            featureWholesale = effectivePlan.featureWholesale,
            featureStarterReports = effectivePlan.featureStarterReports,
            featureCashShifts = effectivePlan.featureCashShifts,
            featureAutoReorder = effectivePlan.featureAutoReorder,
            featureDeepAnalytics = effectivePlan.featureDeepAnalytics,
            featureBranchTransfers = effectivePlan.featureBranchTransfers,
            featureAuditExport = effectivePlan.featureAuditExport
        )

        val daysUntilRenewal = if (isPaidRaw && subscription != null) {
            ceil((renewsAt - nowMs).toDouble() / DAY_MS.toDouble()).toInt()
        } else null

        val graceDaysRemaining = if (isGracePeriod) {
            max(0, ceil((graceEndsAt - nowMs).toDouble() / DAY_MS.toDouble()).toInt())
        } else null

        return EffectiveEntitlements(
            rawPlanCode = rawPlanCode,
            effectivePlanCode = effectivePlanCode,
            effectivePlan = effectivePlan,
            effectiveStatus = effectiveStatus,
            isPaidTier = effectivePlanCode != "FREE",
            isGracePeriod = isGracePeriod,
            isExpired = isExpired,
            downgradedToFree = downgradedToFree,
            daysUntilRenewal = daysUntilRenewal,
            graceDaysRemaining = graceDaysRemaining,
            graceEndsAt = if (isPaidRaw) graceEndsAt else null,
            limits = limits,
            capabilities = capabilities
        )
    }
}
