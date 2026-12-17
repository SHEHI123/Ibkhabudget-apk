import { DEFAULT_PLANS } from "./firestore-mappers";
import { PlanCapabilities, Subscription, SubscriptionPlan, SubscriptionStatus } from "./types";

export const DEFAULT_GRACE_PERIOD_DAYS = 5;
const DAY_MS = 86_400_000;

export interface PlanQuotas {
  maxProducts: number; // < 0 means unlimited
  maxBusinesses: number; // < 0 means unlimited
  maxBranches: number; // < 0 means unlimited
  maxStaff: number; // < 0 means unlimited
  monthlyExportLimit: number; // < 0 means unlimited
}

export interface EffectiveEntitlements {
  rawPlanCode: string;
  effectivePlanCode: string;
  effectivePlan: SubscriptionPlan;
  effectiveStatus: SubscriptionStatus;
  isPaidTier: boolean;
  isGracePeriod: boolean;
  isExpired: boolean;
  downgradedToFree: boolean;
  daysUntilRenewal: number | null;
  graceDaysRemaining: number | null;
  graceEndsAt: number | null;
  limits: PlanQuotas;
  capabilities: PlanCapabilities;
}

export function defaultPlanCapabilities(planCode: string): PlanCapabilities {
  switch ((planCode || "FREE").toUpperCase()) {
    case "STARTER":
      return {
        featureBulkImport: true,
        featureQuotes: true,
        featureWholesale: true,
        featureStarterReports: true,
        featureCashShifts: false,
        featureAutoReorder: false,
        featureDeepAnalytics: false,
        featureBranchTransfers: false,
        featureAuditExport: false
      };
    case "PROFESSIONAL":
      return {
        featureBulkImport: true,
        featureQuotes: true,
        featureWholesale: true,
        featureStarterReports: true,
        featureCashShifts: true,
        featureAutoReorder: true,
        featureDeepAnalytics: true,
        featureBranchTransfers: false,
        featureAuditExport: false
      };
    case "BUSINESS_PLUS":
      return {
        featureBulkImport: true,
        featureQuotes: true,
        featureWholesale: true,
        featureStarterReports: true,
        featureCashShifts: true,
        featureAutoReorder: true,
        featureDeepAnalytics: true,
        featureBranchTransfers: true,
        featureAuditExport: true
      };
    default:
      return {
        featureBulkImport: false,
        featureQuotes: false,
        featureWholesale: false,
        featureStarterReports: false,
        featureCashShifts: false,
        featureAutoReorder: false,
        featureDeepAnalytics: false,
        featureBranchTransfers: false,
        featureAuditExport: false
      };
  }
}

export function defaultPlanQuotas(planCode: string): PlanQuotas {
  switch (planCode.toUpperCase()) {
    case "STARTER":
      return {
        maxProducts: 500,
        maxBusinesses: 1,
        maxBranches: 2,
        maxStaff: 5,
        monthlyExportLimit: 50
      };
    case "PROFESSIONAL":
      return {
        maxProducts: -1,
        maxBusinesses: 3,
        maxBranches: 5,
        maxStaff: 20,
        monthlyExportLimit: -1
      };
    case "BUSINESS_PLUS":
      return {
        maxProducts: -1,
        maxBusinesses: 10,
        maxBranches: -1,
        maxStaff: -1,
        monthlyExportLimit: -1
      };
    default:
      return {
        maxProducts: 20,
        maxBusinesses: 1,
        maxBranches: 1,
        maxStaff: 2,
        monthlyExportLimit: 5
      };
  }
}

export function isUnlimitedQuota(limit: number): boolean {
  return limit < 0 || limit >= 999_999;
}

export function formatQuotaValue(limit: number): string {
  return isUnlimitedQuota(limit) ? "Unlimited" : String(limit);
}

export function resolvePlanQuotas(
  planCode: string,
  plans: SubscriptionPlan[]
): { plan: SubscriptionPlan; quotas: PlanQuotas; capabilities: PlanCapabilities } {
  const code = (planCode || "FREE").toUpperCase();
  const defaults = DEFAULT_PLANS.find((p) => p.code === code) ?? DEFAULT_PLANS[0];
  const matched = plans.find((p) => p.code.toUpperCase() === code) ?? defaults;
  const fallback = defaultPlanQuotas(code);
  const capFallback = defaultPlanCapabilities(code);

  const quotas: PlanQuotas = {
    maxProducts:
      typeof matched.maxProducts === "number" ? matched.maxProducts : fallback.maxProducts,
    maxBusinesses:
      typeof matched.maxBusinesses === "number" ? matched.maxBusinesses : fallback.maxBusinesses,
    maxBranches:
      typeof matched.maxBranches === "number" ? matched.maxBranches : fallback.maxBranches,
    maxStaff: typeof matched.maxStaff === "number" ? matched.maxStaff : fallback.maxStaff,
    monthlyExportLimit:
      typeof matched.monthlyExportLimit === "number"
        ? matched.monthlyExportLimit
        : fallback.monthlyExportLimit
  };

  const capabilities: PlanCapabilities = {
    featureBulkImport:
      typeof matched.featureBulkImport === "boolean"
        ? matched.featureBulkImport
        : capFallback.featureBulkImport,
    featureQuotes:
      typeof matched.featureQuotes === "boolean"
        ? matched.featureQuotes
        : capFallback.featureQuotes,
    featureWholesale:
      typeof matched.featureWholesale === "boolean"
        ? matched.featureWholesale
        : capFallback.featureWholesale,
    featureStarterReports:
      typeof matched.featureStarterReports === "boolean"
        ? matched.featureStarterReports
        : capFallback.featureStarterReports,
    featureCashShifts:
      typeof matched.featureCashShifts === "boolean"
        ? matched.featureCashShifts
        : capFallback.featureCashShifts,
    featureAutoReorder:
      typeof matched.featureAutoReorder === "boolean"
        ? matched.featureAutoReorder
        : capFallback.featureAutoReorder,
    featureDeepAnalytics:
      typeof matched.featureDeepAnalytics === "boolean"
        ? matched.featureDeepAnalytics
        : capFallback.featureDeepAnalytics,
    featureBranchTransfers:
      typeof matched.featureBranchTransfers === "boolean"
        ? matched.featureBranchTransfers
        : capFallback.featureBranchTransfers,
    featureAuditExport:
      typeof matched.featureAuditExport === "boolean"
        ? matched.featureAuditExport
        : capFallback.featureAuditExport
  };

  return {
    plan: {
      ...matched,
      ...quotas,
      ...capabilities
    },
    quotas,
    capabilities
  };
}

export function resolveEffectiveEntitlements(
  subscription: Subscription | null,
  plans: SubscriptionPlan[],
  nowMs: number = Date.now(),
  gracePeriodDays: number = DEFAULT_GRACE_PERIOD_DAYS
): EffectiveEntitlements {
  const rawPlanCode = (subscription?.planCode || "FREE").toUpperCase();
  const isPaidRaw = rawPlanCode !== "FREE";
  const rawStatus = (subscription?.status || "ACTIVE").toUpperCase() as SubscriptionStatus;
  const renewsAt = subscription?.renewsAt ?? nowMs + 365 * DAY_MS;
  const graceWindowMs = Math.max(0, gracePeriodDays) * DAY_MS;
  const graceEndsAt =
    typeof subscription?.graceEndsAt === "number" && subscription.graceEndsAt > renewsAt
      ? subscription.graceEndsAt
      : renewsAt + graceWindowMs;

  let effectiveStatus: SubscriptionStatus = rawStatus;

  if (!isPaidRaw) {
    effectiveStatus = rawStatus === "CANCELLED" ? "CANCELLED" : "ACTIVE";
  } else if (rawStatus === "EXPIRED" || rawStatus === "CANCELLED") {
    effectiveStatus = rawStatus;
  } else if (rawStatus === "GRACE") {
    effectiveStatus = nowMs > graceEndsAt ? "EXPIRED" : "GRACE";
  } else {
    // ACTIVE or PENDING_VERIFICATION on a paid plan
    if (nowMs <= renewsAt) {
      effectiveStatus = rawStatus === "PENDING_VERIFICATION" ? "ACTIVE" : rawStatus;
    } else if (nowMs <= graceEndsAt) {
      effectiveStatus = "GRACE";
    } else {
      effectiveStatus = "EXPIRED";
    }
  }

  const isExpired =
    isPaidRaw && (effectiveStatus === "EXPIRED" || effectiveStatus === "CANCELLED");
  const isGracePeriod = isPaidRaw && effectiveStatus === "GRACE";
  const downgradedToFree = isPaidRaw && isExpired;
  const effectivePlanCode = downgradedToFree ? "FREE" : rawPlanCode;

  const { plan: effectivePlan, quotas: limits, capabilities } = resolvePlanQuotas(
    effectivePlanCode,
    plans
  );

  const daysUntilRenewal =
    isPaidRaw && subscription?.renewsAt
      ? Math.ceil((renewsAt - nowMs) / DAY_MS)
      : null;

  const graceDaysRemaining = isGracePeriod
    ? Math.max(0, Math.ceil((graceEndsAt - nowMs) / DAY_MS))
    : null;

  return {
    rawPlanCode,
    effectivePlanCode,
    effectivePlan,
    effectiveStatus,
    isPaidTier: effectivePlanCode !== "FREE",
    isGracePeriod,
    isExpired,
    downgradedToFree,
    daysUntilRenewal,
    graceDaysRemaining,
    graceEndsAt: isPaidRaw ? graceEndsAt : null,
    limits,
    capabilities
  };
}
