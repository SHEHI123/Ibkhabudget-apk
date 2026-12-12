"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, RefreshCw, Sparkles, X } from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateOnly, formatDateTime, formatMoney, generateInvoiceNumber } from "@/lib/finance";
import { BillingCycle, SubscriptionPlan } from "@/lib/types";
import { initiateSubscriptionPaymentRecord } from "@/lib/workspace-service";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_PAYMENT_API_URL ?? "";

export default function BillingPage() {
  const {
    db,
    firebaseUser,
    activeBusiness,
    subscriptionPlans,
    activeSubscription,
    subscriptionPayments,
    notify
  } = useWorkspace();

  const [cycle, setCycle] = useState<BillingCycle>(
    activeSubscription?.billingCycle ?? "MONTHLY"
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [provider, setProvider] = useState<"PAYSTACK" | "FLUTTERWAVE">("PAYSTACK");
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ibkha_payment_api_url") || DEFAULT_API_BASE;
    }
    return DEFAULT_API_BASE;
  });
  const [processing, setProcessing] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<string | null>(null);

  const currentPlanCode = activeSubscription?.planCode ?? "FREE";
  const currentStatus = activeSubscription?.status ?? "ACTIVE";

  const activeReference = useMemo(() => {
    if (!pendingRef) return null;
    return subscriptionPayments.find((p) => p.reference === pendingRef) ?? null;
  }, [pendingRef, subscriptionPayments]);

  async function handleStartCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !selectedPlan) return;
    const cleanBase = apiBaseUrl.trim().replace(/\/+$/, "");
    if (!cleanBase) {
      notify(
        "Enter your IBKHABUDGET payment backend URL (e.g., https://your-admin-domain.com) or configure NEXT_PUBLIC_PAYMENT_API_URL.",
        "error"
      );
      return;
    }

    const amountMinor =
      cycle === "ANNUAL" ? selectedPlan.annualPriceMinor : selectedPlan.monthlyPriceMinor;
    const reference = generateInvoiceNumber("SUB");

    setProcessing(true);
    setCheckoutUrl(null);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("ibkha_payment_api_url", cleanBase);
      }

      await initiateSubscriptionPaymentRecord(db, {
        userId: firebaseUser.uid,
        planCode: selectedPlan.code,
        billingCycle: cycle,
        amountMinor,
        provider,
        reference
      });

      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch(`${cleanBase}/api/payments/initialize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          planCode: selectedPlan.code,
          billingCycle: cycle,
          provider,
          businessId: activeBusiness?.id ?? "",
          reference
        })
      });

      const payload = (await resp.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        error?: string;
      };

      if (!resp.ok || !payload.checkoutUrl) {
        throw new Error(payload.error || `Payment initialization failed (HTTP ${resp.status})`);
      }

      setPendingRef(reference);
      setCheckoutUrl(payload.checkoutUrl);
      notify("Secure payment link generated. Complete checkout in the gateway tab.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Plans, Quotas & Billing</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Shared subscription across your Android app and web portal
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
            <p className="font-semibold text-emerald-200">Synced with Android</p>
            <p className="mt-0.5 text-white/90">
              Upgrades unlock both mobile & customer web instantly after webhook verification.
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
                disabled={isCurrent || priceMinor === 0}
                onClick={() => {
                  setSelectedPlan(plan);
                  setCheckoutUrl(null);
                  setPendingRef(null);
                }}
                className={`mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                  isCurrent
                    ? "bg-brand-surfaceTint text-brand-muted dark:bg-brand-darkSurfaceVariant"
                    : priceMinor === 0
                      ? "border border-brand-border text-brand-muted dark:border-brand-darkBorder"
                      : "bg-brand-emerald text-white hover:bg-emerald-700"
                }`}
              >
                {isCurrent ? (
                  "Current Plan"
                ) : priceMinor === 0 ? (
                  "Included by Default"
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" /> Choose {plan.name}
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
            Subscription Payment History ({subscriptionPayments.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Plan & Cycle</th>
                <th className="px-4 py-3">Gateway</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {subscriptionPayments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono font-bold">{p.reference}</td>
                  <td className="px-4 py-3">
                    {p.planCode} • {p.billingCycle}
                  </td>
                  <td className="px-4 py-3">{p.provider}</td>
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
                  <td className="px-4 py-3 text-right text-brand-muted">
                    {formatDateTime(p.createdAt)}
                  </td>
                </tr>
              ))}
              {subscriptionPayments.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-brand-muted">
                    No subscription payments initiated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Checkout Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <CreditCard className="h-5 w-5 text-brand-emerald" /> Upgrade to {selectedPlan.name}
              </h2>
              <button type="button" onClick={() => setSelectedPlan(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-brand-bg p-3.5 text-xs dark:bg-brand-darkBg">
              <div className="flex justify-between">
                <span>Billing Cycle</span>
                <strong>{cycle}</strong>
              </div>
              <div className="mt-1 flex justify-between text-sm font-bold text-brand-emerald">
                <span>Total Due</span>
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

            <form onSubmit={handleStartCheckout} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Payment Gateway</label>
                <div className="grid grid-cols-2 gap-2">
                  {(["PAYSTACK", "FLUTTERWAVE"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setProvider(g)}
                      className={`rounded-xl py-2.5 text-xs font-bold ${
                        provider === g
                          ? "bg-brand-deep text-white"
                          : "border border-brand-border dark:border-brand-darkBorder"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Payment Server URL
                </label>
                <input
                  type="url"
                  required
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="https://your-admin-backend.example.com"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
                <p className="mt-1 text-[11px] text-brand-muted">
                  Payments are initialized and verified securely on the IBKHABUDGET payment server.
                </p>
              </div>

              {!checkoutUrl ? (
                <button
                  type="submit"
                  disabled={processing}
                  className="w-full rounded-xl bg-brand-emerald py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {processing ? "Initializing Secure Checkout..." : `Pay via ${provider}`}
                </button>
              ) : (
                <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Checkout ready! Reference: <span className="font-mono">{pendingRef}</span>
                  </p>
                  <a
                    href={checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-emerald py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Open Gateway Checkout <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <span>
                      Status:{" "}
                      <strong>{activeReference?.verificationStatus ?? "PENDING_WEBHOOK"}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-brand-muted">
                      <RefreshCw className="h-3 w-3" /> Updates live automatically
                    </span>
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
