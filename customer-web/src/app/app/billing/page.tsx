"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  formatQuotaValue,
  isUnlimitedQuota,
  resolvePlanQuotas
} from "@/lib/entitlements";
import { exportSubscriptionReceiptPdf } from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateOnly, formatDateTime, formatMoney, generateInvoiceNumber } from "@/lib/finance";
import { BillingCycle, SubscriptionPlan } from "@/lib/types";
import { initiateSubscriptionPaymentRecord } from "@/lib/workspace-service";

interface PayVesselBankAccount {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  expireDate?: string;
}

interface PayVesselInitResponse {
  ok?: boolean;
  provider?: string;
  mode?: string;
  reference?: string;
  trackingReference?: string;
  amountMinor?: number;
  amountNaira?: number;
  currency?: string;
  checkoutUrl?: string;
  primaryBank?: PayVesselBankAccount | null;
  banks?: PayVesselBankAccount[];
  error?: string;
}

export default function BillingPage() {
  const {
    db,
    firebaseUser,
    userProfile,
    businesses,
    activeBusiness,
    branches,
    products,
    members,
    isBusinessOwner,
    hasPermission,
    subscriptionPlans,
    activeSubscription,
    entitlements,
    subscriptionPayments,
    monthlyExportCount,
    notify
  } = useWorkspace();

  const [cycle, setCycle] = useState<BillingCycle>(
    activeSubscription?.billingCycle ?? "MONTHLY"
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [processingPlanCode, setProcessingPlanCode] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [returnNotice, setReturnNotice] = useState<{
    tone: "info" | "success" | "warning";
    reference: string;
    text: string;
  } | null>(null);
  const [payvesselAccounts, setPayvesselAccounts] = useState<PayVesselBankAccount[]>([]);
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [pendingMode, setPendingMode] = useState<string>("LIVE");
  const handledCallbackRef = useRef<string | null>(null);

  const payvesselAccount = payvesselAccounts[0] ?? null;
  const currentPlanCode = entitlements.effectivePlanCode;
  const currentStatus = entitlements.effectiveStatus;
  const canManageBilling = isBusinessOwner && hasPermission("BILLING");

  const activeProductsCount = useMemo(
    () => products.filter((p) => !p.archived).length,
    [products]
  );
  const ownedBusinessesCount = useMemo(
    () => businesses.filter((b) => b.ownerUserId === firebaseUser?.uid).length,
    [businesses, firebaseUser?.uid]
  );
  const activeStaffCount = useMemo(
    () => members.filter((m) => m.active).length,
    [members]
  );

  const usageMeters = useMemo(
    () => [
      { label: "Products", used: activeProductsCount, limit: entitlements.limits.maxProducts },
      { label: "Businesses", used: ownedBusinessesCount, limit: entitlements.limits.maxBusinesses },
      { label: "Branches", used: branches.length, limit: entitlements.limits.maxBranches },
      { label: "Active Staff", used: activeStaffCount, limit: entitlements.limits.maxStaff },
      {
        label: "Monthly Exports",
        used: monthlyExportCount,
        limit: entitlements.limits.monthlyExportLimit
      }
    ],
    [
      activeProductsCount,
      ownedBusinessesCount,
      branches.length,
      activeStaffCount,
      monthlyExportCount,
      entitlements.limits
    ]
  );

  const activeReference = useMemo(() => {
    if (!pendingRef) return null;
    return subscriptionPayments.find((p) => p.reference === pendingRef) ?? null;
  }, [pendingRef, subscriptionPayments]);

  async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  const handleVerifyReference = useCallback(
    async (refCode: string) => {
      if (!firebaseUser) return;

      setVerifying(true);
      try {
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetchWithTimeout("/api/payments/verify-reference", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({ reference: refCode })
        });
        const data = (await resp.json().catch(() => ({}))) as {
          verified?: boolean;
          planCode?: string;
          message?: string;
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || `Verification failed (HTTP ${resp.status})`);
        }
        if (data.verified) {
          const successMsg = `Payment verified! ${data.planCode ?? ""} plan is now active.`;
          setReturnNotice({
            tone: "success",
            reference: refCode,
            text: successMsg
          });
          notify(successMsg, "success");
        } else {
          const pendingMsg =
            data.message ||
            "Transfer not confirmed yet. Complete payment and tap Check Status again.";
          setReturnNotice({
            tone: "warning",
            reference: refCode,
            text: pendingMsg
          });
          notify(pendingMsg, "info");
        }
      } catch (err) {
        const errMsg = friendlyFirebaseError(err);
        setReturnNotice({
          tone: "warning",
          reference: refCode,
          text: errMsg
        });
        notify(errMsg, "error");
      } finally {
        setVerifying(false);
      }
    },
    [firebaseUser, notify]
  );

  // Detect return callback from PayVessel (?payvessel_ref=...&payvessel_status=...)
  useEffect(() => {
    if (typeof window === "undefined" || !firebaseUser) return;
    const sp = new URLSearchParams(window.location.search);
    const returnedRef = (sp.get("payvessel_ref") || sp.get("reference") || "").trim();
    const returnedStatus = (sp.get("payvessel_status") || "").trim().toLowerCase();
    if (!returnedRef || handledCallbackRef.current === returnedRef) return;

    handledCallbackRef.current = returnedRef;
    window.history.replaceState({}, "", "/app/billing");

    if (returnedStatus === "cancelled") {
      setReturnNotice({
        tone: "warning",
        reference: returnedRef,
        text: `PayVessel checkout (${returnedRef}) was cancelled before completion. If you already transferred funds, click Check Status below.`
      });
      return;
    }

    setReturnNotice({
      tone: "info",
      reference: returnedRef,
      text: `Confirming PayVessel payment ${returnedRef}...`
    });
    void handleVerifyReference(returnedRef);
  }, [firebaseUser, handleVerifyReference]);

  async function startPayVesselCheckout(plan: SubscriptionPlan) {
    if (!db || !firebaseUser || !canManageBilling) return;

    const amountMinor =
      cycle === "ANNUAL" ? plan.annualPriceMinor : plan.monthlyPriceMinor;
    const reference = generateInvoiceNumber("SUB");

    setProcessingPlanCode(plan.code);
    try {
      const idToken = await firebaseUser.getIdToken();
      const returnUrl =
        typeof window !== "undefined" ? `${window.location.origin}/app/billing` : "";

      const resp = await fetchWithTimeout("/api/payments/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          planCode: plan.code,
          billingCycle: cycle,
          provider: "PAYVESSEL",
          businessId: activeBusiness?.id ?? "",
          phoneNumber: activeBusiness?.phone?.trim() || undefined,
          reference,
          returnUrl
        })
      });

      const payload = (await resp.json().catch(() => ({}))) as PayVesselInitResponse;
      const resolvedBanks =
        Array.isArray(payload.banks) && payload.banks.length > 0
          ? payload.banks.filter((b) => Boolean(b.accountNumber))
          : payload.primaryBank?.accountNumber
            ? [payload.primaryBank]
            : [];
      const primaryBank = resolvedBanks[0] ?? null;

      if (!resp.ok || (!payload.checkoutUrl && !primaryBank?.accountNumber)) {
        throw new Error(
          payload.error || `PayVessel checkout initialization failed (HTTP ${resp.status})`
        );
      }

      // Mirror pending payment locally if Firestore rules allow
      await initiateSubscriptionPaymentRecord(db, {
        userId: firebaseUser.uid,
        planCode: plan.code,
        billingCycle: cycle,
        amountMinor,
        provider: "PAYVESSEL",
        reference: payload.reference || reference,
        trackingReference: payload.trackingReference ?? reference,
        virtualAccountNumber: primaryBank?.accountNumber ?? "",
        virtualBankName: primaryBank?.bankName ?? "",
        virtualAccountName: primaryBank?.accountName ?? "",
        accountExpiresAt: primaryBank?.expireDate
      }).catch(() => {});

      if (payload.checkoutUrl) {
        notify("Redirecting to PayVessel Checkout...", "info");
        window.location.assign(payload.checkoutUrl);
        return;
      }

      // Inline virtual account fallback if response omitted checkoutUrl
      setSelectedPlan(plan);
      setPendingRef(payload.reference || reference);
      setPendingMode(payload.mode ?? "LIVE");
      setPayvesselAccounts(resolvedBanks);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "PayVessel request timed out. Please try again."
          : friendlyFirebaseError(err);
      notify(msg, "error");
    } finally {
      setProcessingPlanCode(null);
    }
  }

  function copyText(label: string, val: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).then(
        () => notify(`${label} copied: ${val}`, "success"),
        () => notify("Unable to copy automatically.", "error")
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Plans, Quotas &amp; PayVessel Billing</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Monitor live workspace usage, upgrade with PayVessel, or download official receipts
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-brand-border bg-white p-1 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          {(["MONTHLY", "ANNUAL"] as BillingCycle[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCycle(c)}
              className={`rounded-lg px-4 py-1.5 text-xs font-bold ${
                cycle === c
                  ? "bg-brand-deep text-white dark:bg-brand-emerald"
                  : "text-brand-muted"
              }`}
            >
              {c === "MONTHLY" ? "Monthly" : "Annual (2 Months Free)"}
            </button>
          ))}
        </div>
      </div>

      {returnNotice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-xs ${
            returnNotice.tone === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
              : returnNotice.tone === "info"
                ? "border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-200"
                : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {verifying ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : returnNotice.tone === "success" ? (
              <ShieldCheck className="h-4 w-4 shrink-0" />
            ) : (
              <RefreshCw className="h-4 w-4 shrink-0" />
            )}
            <div>
              <p className="font-bold">PayVessel Return ({returnNotice.reference})</p>
              <p className="mt-0.5">{returnNotice.text}</p>
            </div>
          </div>

          {returnNotice.tone !== "success" && (
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerifyReference(returnNotice.reference)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-deep px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${verifying ? "animate-spin" : ""}`} />
              Check Status Again
            </button>
          )}
        </div>
      )}

      {(entitlements.isGracePeriod || entitlements.downgradedToFree) && (
        <div
          className={`flex flex-wrap items-start gap-3 rounded-2xl border p-4 text-xs ${
            entitlements.downgradedToFree
              ? "border-red-300 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
              : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">
              {entitlements.downgradedToFree
                ? `${entitlements.rawPlanCode} Plan Expired — Free Limits Applied`
                : `Grace Period Active (${entitlements.graceDaysRemaining ?? 0} day(s) left)`}
            </p>
            <p className="mt-0.5">
              {entitlements.downgradedToFree
                ? "Your previous records remain safe, and adding new items above Free quotas is paused until you renew with PayVessel below."
                : `Your ${entitlements.rawPlanCode} renewal date has passed. Renew below before your grace window ends to avoid dropping to Free limits.`}
            </p>
          </div>
        </div>
      )}

      {!canManageBilling && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-bold">Owner Billing Only</p>
            <p className="mt-0.5">
              You are signed in as a staff member for {activeBusiness?.name}. Only the business
              owner ({activeBusiness?.ownerName}) can upgrade or renew the workspace subscription.
            </p>
          </div>
        </div>
      )}

      {/* Active Subscription Card */}
      <div className="rounded-2xl bg-gradient-to-br from-brand-deep via-[#164A37] to-[#0D2E22] p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-emerald-200">
              Current Subscription
            </p>
            <div className="mt-1 flex items-center gap-3">
              <h2 className="font-display text-2xl font-bold">{currentPlanCode} PLAN</h2>
              <StatusPill
                label={currentStatus}
                tone={
                  entitlements.downgradedToFree
                    ? "danger"
                    : entitlements.isGracePeriod
                      ? "warning"
                      : "success"
                }
              />
            </div>
            {activeSubscription && (
              <p className="mt-1.5 text-xs text-emerald-100">
                {entitlements.downgradedToFree
                  ? `Previous tier: ${entitlements.rawPlanCode} • Expired ${formatDateOnly(activeSubscription.renewsAt)}`
                  : `Billing: ${activeSubscription.billingCycle} • Renews ${formatDateOnly(activeSubscription.renewsAt)}`}
              </p>
            )}
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 text-xs backdrop-blur">
            <p className="font-semibold text-emerald-200">Powered by PayVessel</p>
            <p className="mt-0.5 text-white/90">
              Instant PalmPay &amp; 9PSB Bank Transfer &amp; Checkout — shared across Android &amp; Web.
            </p>
          </div>
        </div>

        {/* Live Usage Meters */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {usageMeters.map((m) => {
            const unlimited = isUnlimitedQuota(m.limit);
            const pct = unlimited
              ? 100
              : m.limit > 0
                ? Math.min(100, Math.round((m.used / m.limit) * 100))
                : 100;
            const atOrOver = !unlimited && m.used >= m.limit;
            const nearCap = !unlimited && !atOrOver && pct >= 80;
            return (
              <div
                key={m.label}
                className="rounded-xl border border-white/15 bg-black/20 p-3 backdrop-blur"
              >
                <div className="flex items-center justify-between text-[11px] text-emerald-100">
                  <span>{m.label}</span>
                  <span className="font-bold tabular-nums text-white">
                    {m.used} / {formatQuotaValue(m.limit)}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className={`h-full rounded-full ${
                      atOrOver
                        ? "bg-red-400"
                        : nearCap
                          ? "bg-amber-300"
                          : "bg-emerald-400"
                    }`}
                    style={{ width: `${unlimited ? 28 : Math.max(pct, m.used > 0 ? 6 : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {subscriptionPlans.map((plan) => {
          const priceMinor =
            cycle === "ANNUAL" ? plan.annualPriceMinor : plan.monthlyPriceMinor;
          const resolvedPlan = resolvePlanQuotas(plan.code, subscriptionPlans);
          const quotas = resolvedPlan.quotas;
          const planCaps = resolvedPlan.capabilities;
          const capabilityBullets = [
            planCaps.featureBulkImport ? "Bulk CSV product import" : null,
            planCaps.featureQuotes ? "Proforma quotes & 1-click convert" : null,
            planCaps.featureWholesale ? "Wholesale tier pricing in POS" : null,
            planCaps.featureStarterReports ? "Expense, debt aging & VAT reports" : null,
            planCaps.featureCashShifts ? "Cashier cash shifts & Z-Reports" : null,
            planCaps.featureAutoReorder ? "1-click low-stock auto-reorder" : null,
            planCaps.featureDeepAnalytics ? "Margin leaderboard & dead stock AI" : null,
            planCaps.featureBranchTransfers ? "Multi-branch P&L, transfers & rollup" : null,
            planCaps.featureAuditExport ? "1-click accountant audit workbook" : null
          ].filter((x): x is string => Boolean(x));
          const isEffectiveCurrent = plan.code === currentPlanCode;
          const isRenewTarget =
            plan.code === entitlements.rawPlanCode &&
            (entitlements.isGracePeriod || entitlements.downgradedToFree) &&
            plan.code !== "FREE";
          const disableAction =
            !canManageBilling ||
            (isEffectiveCurrent && !isRenewTarget) ||
            priceMinor === 0 ||
            Boolean(processingPlanCode);
          const isBusy = processingPlanCode === plan.code;

          return (
            <div
              key={plan.code}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm ${
                isEffectiveCurrent
                  ? "border-brand-emerald bg-emerald-50/50 dark:border-emerald-700 dark:bg-emerald-950/20"
                  : "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold">{plan.name}</h3>
                  {isEffectiveCurrent && (
                    <StatusPill
                      label={entitlements.isGracePeriod ? "GRACE" : "ACTIVE"}
                      tone={entitlements.isGracePeriod ? "warning" : "success"}
                    />
                  )}
                </div>
                <p className="mt-3 font-display text-2xl font-bold tabular-nums text-brand-deep dark:text-brand-emeraldLight">
                  {priceMinor === 0 ? "Free" : formatMoney(priceMinor, "NGN")}
                  {priceMinor > 0 && (
                    <span className="text-xs font-normal text-brand-muted">
                      /{cycle === "ANNUAL" ? "yr" : "mo"}
                    </span>
                  )}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                  {plan.featuresSummary}
                </p>
                <ul className="mt-4 space-y-1.5 text-xs">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                    {isUnlimitedQuota(quotas.maxProducts)
                      ? "Unlimited products"
                      : `Up to ${quotas.maxProducts} products`}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                    {isUnlimitedQuota(quotas.maxBusinesses) || quotas.maxBusinesses >= 99
                      ? "Unlimited businesses"
                      : `${quotas.maxBusinesses} business(es)`}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                    {isUnlimitedQuota(quotas.maxBranches)
                      ? "Unlimited branches"
                      : `Up to ${quotas.maxBranches} branch(es)`}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                    {isUnlimitedQuota(quotas.maxStaff)
                      ? "Unlimited staff members"
                      : `Up to ${quotas.maxStaff} staff members`}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                    {isUnlimitedQuota(quotas.monthlyExportLimit)
                      ? "Unlimited PDF & Excel exports"
                      : `${quotas.monthlyExportLimit} monthly PDF/Excel exports`}
                  </li>
                  {capabilityBullets.map((capLabel) => (
                    <li key={capLabel} className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                      {capLabel}
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={disableAction}
                onClick={() => void startPayVesselCheckout(plan)}
                className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                  isEffectiveCurrent && !isRenewTarget
                    ? "bg-brand-surfaceTint text-brand-muted dark:bg-brand-darkSurfaceVariant"
                    : priceMinor === 0 || !canManageBilling
                      ? "border border-brand-border text-brand-muted opacity-60 dark:border-brand-darkBorder"
                      : "bg-brand-emerald text-white hover:bg-emerald-700"
                }`}
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Redirecting to PayVessel...
                  </>
                ) : isRenewTarget ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" /> Renew with PayVessel
                  </>
                ) : isEffectiveCurrent ? (
                  "Current Plan"
                ) : priceMinor === 0 ? (
                  "Included by Default"
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" /> Pay with PayVessel
                    <ExternalLink className="h-3 w-3" />
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Payment History Table */}
      <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="border-b border-brand-border px-5 py-3 dark:border-brand-darkBorder">
          <h2 className="font-display text-sm font-bold">
            PayVessel Subscription History ({subscriptionPayments.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Plan &amp; Cycle</th>
                <th className="px-4 py-3">Channel / Virtual Account</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {subscriptionPayments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono font-bold">{p.reference}</p>
                    <p className="text-[10px] text-brand-muted">{formatDateTime(p.createdAt)}</p>
                  </td>
                  <td className="px-4 py-3">
                    {p.planCode} • {p.billingCycle}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{p.provider}</span>
                    {p.virtualAccountNumber && (
                      <p className="font-mono text-[11px] text-brand-muted">
                        {p.virtualBankName} • {p.virtualAccountNumber}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill
                      label={p.verificationStatus}
                      tone={
                        p.verificationStatus === "VERIFIED"
                          ? "success"
                          : p.verificationStatus === "FAILED"
                            ? "danger"
                            : "warning"
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    {formatMoney(p.amountMinor, "NGN")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {p.verificationStatus === "VERIFIED" ? (
                      <button
                        type="button"
                        onClick={() =>
                          exportSubscriptionReceiptPdf({
                            payment: p,
                            customerName:
                              userProfile?.fullName ||
                              firebaseUser?.displayName ||
                              activeBusiness?.ownerName ||
                              "Customer",
                            customerEmail:
                              userProfile?.email || firebaseUser?.email || "",
                            businessName: activeBusiness?.name
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-surfaceTint px-2.5 py-1 text-[11px] font-bold text-brand-deep hover:bg-brand-emeraldContainer dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                      >
                        <Download className="h-3 w-3" /> Receipt
                      </button>
                    ) : p.verificationStatus === "PENDING_WEBHOOK" ? (
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={() => void handleVerifyReference(p.reference)}
                        className="rounded-lg bg-brand-surfaceTint px-2.5 py-1 text-[11px] font-bold text-brand-deep hover:bg-brand-emeraldContainer dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                      >
                        Check Status
                      </button>
                    ) : (
                      <span className="text-[11px] text-brand-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {subscriptionPayments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-brand-muted">
                    No PayVessel payments initiated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Virtual Account Fallback (shown only if checkoutUrl was not returned) */}
      {selectedPlan && payvesselAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <CreditCard className="h-5 w-5 text-brand-emerald" /> PayVessel Checkout
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlan(null);
                  setPayvesselAccounts([]);
                }}
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-emerald-950 dark:text-emerald-200">
                  <Building2 className="h-4 w-4" /> Transfer Exact Amount To:
                </span>
                <StatusPill label={pendingMode} tone="success" />
              </div>

              {payvesselAccounts.map((bank) => (
                <div
                  key={`${bank.bankCode}_${bank.accountNumber}`}
                  className="space-y-2 rounded-xl bg-white p-3 dark:bg-brand-darkSurface"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-brand-muted">Bank Name</span>
                    <strong>{bank.bankName}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-brand-muted">Account Number</span>
                    <button
                      type="button"
                      onClick={() => copyText("Account Number", bank.accountNumber)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-surfaceTint px-2.5 py-1 font-mono text-sm font-bold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                    >
                      {bank.accountNumber}
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-brand-muted">Reference</span>
                    <span className="font-mono text-[11px]">{pendingRef}</span>
                  </div>
                </div>
              ))}

              {activeReference?.verificationStatus === "VERIFIED" ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-600 p-3 font-bold text-white">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  Payment Verified! Your {selectedPlan.name} plan is active.
                </div>
              ) : (
                <button
                  type="button"
                  disabled={verifying || !pendingRef}
                  onClick={() => pendingRef && void handleVerifyReference(pendingRef)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-deep py-2.5 text-xs font-bold text-white hover:bg-brand-deepHover disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${verifying ? "animate-spin" : ""}`} />
                  {verifying ? "Verifying with PayVessel..." : "I Have Paid — Verify Now"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
