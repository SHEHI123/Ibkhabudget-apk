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
    val limits: PlanQuotas
)

object SubscriptionEntitlements {
    const val DEFAULT_GRACE_PERIOD_DAYS = 5
    private const val DAY_MS = 86_400_000L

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
            featuresSummary = "Up to 20 products, 1 shop, 1 branch, 2 staff, 5 monthly PDF/Excel exports"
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
            featuresSummary = "Up to 500 products, 1 shop, 2 branches, 5 staff, 50 monthly PDF/Excel exports, cloud sync"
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
            featuresSummary = "Unlimited products, 3 shops, 5 branches, 20 staff, unlimited exports, barcode scanner & analytics"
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
            featuresSummary = "Unlimited products, 10 shops, unlimited branches & staff, unlimited exports & priority support"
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
            limits = limits
        )
    }
}
