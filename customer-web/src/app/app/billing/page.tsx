"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  RefreshCw,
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
  primaryBank?: PayVesselBankAccount | null;
  banks?: PayVesselBankAccount[];
  error?: string;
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
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ibkha_payment_api_url") || DEFAULT_API_BASE;
    }
    return DEFAULT_API_BASE;
  });
  const [processing, setProcessing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [payvesselAccounts, setPayvesselAccounts] = useState<PayVesselBankAccount[]>([]);
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [pendingMode, setPendingMode] = useState<string>("LIVE");

  const payvesselAccount = payvesselAccounts[0] ?? null;
  const currentPlanCode = activeSubscription?.planCode ?? "FREE";
  const currentStatus = activeSubscription?.status ?? "ACTIVE";
  const canManageBilling = isBusinessOwner && hasPermission("BILLING");

  const activeReference = useMemo(() => {
    if (!pendingRef) return null;
    return subscriptionPayments.find((p) => p.reference === pendingRef) ?? null;
  }, [pendingRef, subscriptionPayments]);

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

  async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleGeneratePayVesselAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !selectedPlan || !canManageBilling) return;
    const cleanBase = normalizePaymentOrigin(apiBaseUrl);
    if (!cleanBase) {
      notify(
        "Enter your valid IBKHABUDGET Admin backend URL (e.g. https://admin.ibkhabudget.com) or configure NEXT_PUBLIC_PAYMENT_API_URL.",
        "error"
      );
      return;
    }
    if (cleanBase !== apiBaseUrl) {
      setApiBaseUrl(cleanBase);
    }

    const amountMinor =
      cycle === "ANNUAL" ? selectedPlan.annualPriceMinor : selectedPlan.monthlyPriceMinor;
    const reference = generateInvoiceNumber("SUB");

    setProcessing(true);
    setPayvesselAccounts([]);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("ibkha_payment_api_url", cleanBase);
      }

      const idToken = await firebaseUser.getIdToken();
      const resp = await fetchWithTimeout(`${cleanBase}/api/payments/initialize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          planCode: selectedPlan.code,
          billingCycle: cycle,
          provider: "PAYVESSEL",
          businessId: activeBusiness?.id ?? "",
          phoneNumber: activeBusiness?.phone?.trim() || undefined,
          reference
        })
      });

      const payload = (await resp.json().catch(() => ({}))) as PayVesselInitResponse;
      const resolvedBanks =
        Array.isArray(payload.banks) && payload.banks.length > 0
          ? payload.banks.filter((b) => Boolean(b.accountNumber))
          : payload.primaryBank?.accountNumber
            ? [payload.primaryBank]
            : [];
      const primaryBank = resolvedBanks[0];
      if (!resp.ok || !primaryBank?.accountNumber) {
        throw new Error(
          payload.error || `PayVessel checkout initialization failed (HTTP ${resp.status})`
        );
      }

      await initiateSubscriptionPaymentRecord(db, {
        userId: firebaseUser.uid,
        planCode: selectedPlan.code,
        billingCycle: cycle,
        amountMinor,
        provider: "PAYVESSEL",
        reference,
        trackingReference: payload.trackingReference ?? reference,
        virtualAccountNumber: primaryBank.accountNumber,
        virtualBankName: primaryBank.bankName,
        virtualAccountName: primaryBank.accountName,
        accountExpiresAt: primaryBank.expireDate
      });

      setPendingRef(reference);
      setPendingMode(payload.mode ?? "LIVE");
      setPayvesselAccounts(resolvedBanks);
      notify(
        "PayVessel bank account generated. Transfer the exact amount to activate your plan.",
        "success"
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? "Payment server timed out. Check your Admin server URL and try again."
          : friendlyFirebaseError(err);
      notify(msg, "error");
    } finally {
      setProcessing(false);
    }
  }

  async function handleVerifyReference(refCode: string) {
    if (!firebaseUser) return;
    const cleanBase = normalizePaymentOrigin(apiBaseUrl);
    if (!cleanBase) {
      notify("Enter your Payment Server URL first to verify payment.", "error");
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
        notify(`Payment verified! ${data.planCode ?? ""} plan is now active.`, "success");
      } else {
        notify(
          data.message || "Transfer not confirmed yet. Complete bank transfer and check again.",
          "info"
        );
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setVerifying(false);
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
            Pay via PayVessel instant bank transfer — shared across Android & Web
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
              Instant virtual account transfers unlock both Android & Web after verification.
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
                disabled={!canManageBilling || isCurrent || priceMinor === 0}
                onClick={() => {
                  setSelectedPlan(plan);
                  setPayvesselAccounts([]);
                  setPendingRef(null);
                }}
                className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                  isCurrent
                    ? "bg-brand-surfaceTint text-brand-muted dark:bg-brand-darkSurfaceVariant"
                    : priceMinor === 0 || !canManageBilling
                      ? "border border-brand-border text-brand-muted opacity-60 dark:border-brand-darkBorder"
                      : "bg-brand-emerald text-white hover:bg-emerald-700"
                }`}
              >
                {isCurrent ? (
                  "Current Plan"
                ) : priceMinor === 0 ? (
                  "Included by Default"
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" /> Pay with PayVessel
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

      {/* PayVessel Virtual Account Checkout Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <CreditCard className="h-5 w-5 text-brand-emerald" /> PayVessel Checkout
              </h2>
              <button type="button" onClick={() => setSelectedPlan(null)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-brand-bg p-3.5 text-xs dark:bg-brand-darkBg">
              <div className="flex justify-between">
                <span>Selected Plan</span>
                <strong>
                  {selectedPlan.name} ({cycle})
                </strong>
              </div>
              <div className="mt-1 flex justify-between text-sm font-bold text-brand-emerald">
                <span>Exact Amount Due</span>
                <span className="font-mono">
                  {formatMoney(
                    cycle === "ANNUAL"
                      ? selectedPlan.annualPriceMinor
                      : selectedPlan.monthlyPriceMinor,
                    "NGN"
                  )}
                </span>
              </div>
            </div>

            <form onSubmit={handleGeneratePayVesselAccount} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Payment Server URL</label>
                <input
                  type="text"
                  required
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="https://your-admin-backend.vercel.app"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
                <p className="mt-1 text-[11px] text-brand-muted">
                  Uses PayVessel credentials securely stored on your IBKHABUDGET Admin backend.
                </p>
              </div>

              {!payvesselAccount ? (
                <button
                  type="submit"
                  disabled={processing}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-emerald py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {processing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Creating Virtual Account...
                    </>
                  ) : (
                    <>
                      <Building2 className="h-4 w-4" /> Generate PayVessel Bank Account
                    </>
                  )}
                </button>
              ) : (
                <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-950 dark:text-emerald-200">
                      Transfer Exact Amount To:
                    </span>
                    <StatusPill label={pendingMode} tone="success" />
                  </div>

                  <div className="space-y-2 rounded-xl bg-white p-3 dark:bg-brand-darkSurface">
                    <div className="flex items-center justify-between">
                      <span className="text-brand-muted">Bank Name</span>
                      <strong className="text-brand-text dark:text-white">
                        {payvesselAccount.bankName}
                      </strong>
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
                      <span className="text-brand-muted">Account Name</span>
                      <span className="font-semibold">{payvesselAccount.accountName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-brand-muted">Reference</span>
                      <span className="font-mono text-[11px]">{pendingRef}</span>
                    </div>
                    {payvesselAccount.expireDate && (
                      <div className="flex items-center justify-between">
                        <span className="text-brand-muted">Expires</span>
                        <span className="text-[11px]">{payvesselAccount.expireDate}</span>
                      </div>
                    )}
                    {payvesselAccounts.length > 1 && (
                      <div className="mt-2 border-t border-brand-border pt-2 dark:border-brand-darkBorder">
                        <p className="mb-1 text-[10px] font-bold uppercase text-brand-muted">
                          Alternative PayVessel Bank Option
                        </p>
                        {payvesselAccounts.slice(1).map((alt) => (
                          <div
                            key={`${alt.bankCode}-${alt.accountNumber}`}
                            className="flex items-center justify-between gap-2 py-0.5 text-[11px]"
                          >
                            <span className="text-brand-muted">{alt.bankName}</span>
                            <button
                              type="button"
                              onClick={() => copyText(alt.bankName, alt.accountNumber)}
                              className="inline-flex items-center gap-1 font-mono font-bold text-brand-deep dark:text-brand-emeraldLight"
                            >
                              {alt.accountNumber}
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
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

                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <span>
                      Status:{" "}
                      <strong>{activeReference?.verificationStatus ?? "PENDING_WEBHOOK"}</strong>
                    </span>
                    <span className="text-brand-muted">Auto-activates on webhook</span>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
