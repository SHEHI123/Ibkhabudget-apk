"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import {
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateOnly, formatDateTime, formatMoney, generateInvoiceNumber } from "@/lib/finance";
import { BillingCycle, SubscriptionPlan } from "@/lib/types";
import { initiateSubscriptionPaymentRecord } from "@/lib/workspace-service";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_PAYMENT_API_URL ?? "";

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

function normalizePaymentOrigin(raw: string): string {
  let clean = raw.trim().replace(/\/+$/, "");
  if (!clean) return "";
  if (!/^https?:\/\//i.test(clean)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(clean);
    clean = `${isLocal ? "http" : "https"}://${clean}`;
  }
  try {
    const u = new URL(clean);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return `${u.protocol}//${u.host}`;
  } catch {
    return "";
  }
}

export default function BillingPage() {
  const {
    db,
    firebaseUser,
    activeBusiness,
    isBusinessOwner,
    hasPermission,
    subscriptionPlans,
    activeSubscription,
    subscriptionPayments,
    notify
  } = useWorkspace();

  const [cycle, setCycle] = useState<BillingCycle>(
    activeSubscription?.billingCycle ?? "MONTHLY"
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [remotePaymentUrl, setRemotePaymentUrl] = useState<string>("");
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ibkha_payment_api_url") || DEFAULT_API_BASE;
    }
    return DEFAULT_API_BASE;
  });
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
  const currentPlanCode = activeSubscription?.planCode ?? "FREE";
  const currentStatus = activeSubscription?.status ?? "ACTIVE";
  const canManageBilling = isBusinessOwner && hasPermission("BILLING");

  const resolvedApiBase = useMemo(() => {
    return (
      normalizePaymentOrigin(apiBaseUrl) ||
      normalizePaymentOrigin(remotePaymentUrl) ||
      normalizePaymentOrigin(DEFAULT_API_BASE)
    );
  }, [apiBaseUrl, remotePaymentUrl]);

  const activeReference = useMemo(() => {
    if (!pendingRef) return null;
    return subscriptionPayments.find((p) => p.reference === pendingRef) ?? null;
  }, [pendingRef, subscriptionPayments]);

  // Listen to public_site_config/homepage for published publicPaymentBaseUrl
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      doc(db, "public_site_config", "homepage"),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const pubUrl = normalizePaymentOrigin(String(data.publicPaymentBaseUrl ?? ""));
        if (pubUrl) {
          setRemotePaymentUrl(pubUrl);
          setApiBaseUrl((prev) => prev || pubUrl);
        }
      },
      () => {}
    );
    return () => unsub();
  }, [db]);

  async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 18000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  const handleVerifyReference = useCallback(
    async (refCode: string, explicitBase?: string) => {
      if (!firebaseUser) return;
      const cleanBase = normalizePaymentOrigin(explicitBase || resolvedApiBase);
      if (!cleanBase) {
        notify("Configure your Payment Server URL first to verify payment.", "error");
        setShowUrlModal(true);
        return;
      }

      setVerifying(true);
      try {
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetchWithTimeout(`${cleanBase}/api/payments/verify-reference`, {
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
    [firebaseUser, resolvedApiBase, notify]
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

  async function startPayVesselCheckout(plan: SubscriptionPlan, explicitBase?: string) {
    if (!db || !firebaseUser || !canManageBilling) return;
    const cleanBase = normalizePaymentOrigin(explicitBase || resolvedApiBase);
    if (!cleanBase) {
      setSelectedPlan(plan);
      setShowUrlModal(true);
      return;
    }

    const amountMinor =
      cycle === "ANNUAL" ? plan.annualPriceMinor : plan.monthlyPriceMinor;
    const reference = generateInvoiceNumber("SUB");

    setProcessingPlanCode(plan.code);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("ibkha_payment_api_url", cleanBase);
      }
      setApiBaseUrl(cleanBase);

      const idToken = await firebaseUser.getIdToken();
      const returnUrl =
        typeof window !== "undefined" ? `${window.location.origin}/app/billing` : "";

      const resp = await fetchWithTimeout(`${cleanBase}/api/payments/initialize`, {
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

      // Fallback inline virtual account modal if checkoutUrl wasn't returned
      setSelectedPlan(plan);
      setShowUrlModal(false);
      setPendingRef(payload.reference || reference);
      setPendingMode(payload.mode ?? "LIVE");
      setPayvesselAccounts(resolvedBanks);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Payment server timed out. Check your Admin server URL and try again."
          : friendlyFirebaseError(err);
      notify(msg, "error");
    } finally {
      setProcessingPlanCode(null);
    }
  }

  function handleUrlModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizePaymentOrigin(apiBaseUrl);
    if (!clean) {
      notify(
        "Enter your valid IBKHABUDGET Admin backend URL (e.g. https://admin.ibkhabudget.com).",
        "error"
      );
      return;
    }
    setApiBaseUrl(clean);
    if (typeof window !== "undefined") {
      localStorage.setItem("ibkha_payment_api_url", clean);
    }
    const planToRun = selectedPlan;
    setShowUrlModal(false);
    if (planToRun) {
      void startPayVesselCheckout(planToRun, clean);
    } else {
      notify("Payment backend URL saved.", "success");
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
          <h1 className="font-display text-2xl font-bold">Plans, Quotas & PayVessel Billing</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Click Pay with PayVessel to complete payment via Checkout or Bank Transfer and return automatically
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedPlan(null);
              setShowUrlModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold text-brand-muted hover:text-brand-text dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <Settings className="h-3.5 w-3.5" />
            {resolvedApiBase ? "Payment Server Configured" : "Set Payment Server"}
          </button>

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
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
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
              <StatusPill label={currentStatus} tone="success" />
            </div>
            {activeSubscription && (
              <p className="mt-1.5 text-xs text-emerald-100">
                Billing: {activeSubscription.billingCycle} • Renews{" "}
                {formatDateOnly(activeSubscription.renewsAt)}
              </p>
            )}
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 text-xs backdrop-blur">
            <p className="font-semibold text-emerald-200">Powered by PayVessel</p>
            <p className="mt-0.5 text-white/90">
              Seamless PayVessel checkout & instant verification — shared across Android & Web.
            </p>
          </div>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {subscriptionPlans.map((plan) => {
          const priceMinor =
            cycle === "ANNUAL" ? plan.annualPriceMinor : plan.monthlyPriceMinor;
          const isCurrent = plan.code === currentPlanCode;
          const isBusy = processingPlanCode === plan.code;
          return (
            <div
              key={plan.code}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm ${
                isCurrent
                  ? "border-brand-emerald bg-emerald-50/50 dark:border-emerald-700 dark:bg-emerald-950/20"
                  : "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold">{plan.name}</h3>
                  {isCurrent && <StatusPill label="ACTIVE" tone="success" />}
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
                    <CheckCircle2 className="h-3.5 w-3.5 text-brand-emerald" />
                    {plan.maxProducts < 0 ? "Unlimited products" : `Up to ${plan.maxProducts} products`}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-brand-emerald" />
                    {plan.maxBusinesses >= 99
                      ? "Unlimited shops"
                      : `${plan.maxBusinesses} business(es)`}
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={
                  !canManageBilling || isCurrent || priceMinor === 0 || Boolean(processingPlanCode)
                }
                onClick={() => void startPayVesselCheckout(plan)}
                className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                  isCurrent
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
                ) : isCurrent ? (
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
                <th className="px-4 py-3">Plan & Cycle</th>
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
                    {p.verificationStatus === "PENDING_WEBHOOK" ? (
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

      {/* Payment Server URL Modal (shown only when unset or manually requested) */}
      {showUrlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <Settings className="h-5 w-5 text-brand-emerald" /> Payment Server URL
              </h2>
              <button type="button" onClick={() => setShowUrlModal(false)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleUrlModalSubmit} className="space-y-3">
              <p className="text-xs text-brand-muted">
                Enter your IBKHABUDGET Admin backend domain (once saved in Admin → Platform Config, this fills automatically for all customers).
              </p>
              <input
                type="text"
                required
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
                placeholder="https://your-admin-backend.vercel.app"
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-brand-emerald py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {selectedPlan ? "Save & Continue to PayVessel Checkout" : "Save Payment URL"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fallback Virtual Account Modal (if a custom response has banks without checkoutUrl) */}
      {selectedPlan && payvesselAccount && !showUrlModal && (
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

              <div className="space-y-2 rounded-xl bg-white p-3 dark:bg-brand-darkSurface">
                <div className="flex items-center justify-between">
                  <span className="text-brand-muted">Bank Name</span>
                  <strong>{payvesselAccount.bankName}</strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-brand-muted">Account Number</span>
                  <button
                    type="button"
                    onClick={() => copyText("Account Number", payvesselAccount.accountNumber)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-surfaceTint px-2.5 py-1 font-mono text-sm font-bold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                  >
                    {payvesselAccount.accountNumber}
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-brand-muted">Reference</span>
                  <span className="font-mono text-[11px]">{pendingRef}</span>
                </div>
              </div>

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
