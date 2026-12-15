"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck
} from "lucide-react";

interface PayVesselBankItem {
  bankCode?: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  expireDate?: string;
}

interface CheckoutSession {
  reference: string;
  trackingReference: string;
  planCode: string;
  planName: string;
  billingCycle: string;
  amountMinor: number;
  amountNaira: number;
  currency: string;
  verificationStatus: string;
  customerEmail: string;
  customerName: string;
  mode: string;
  publicKey: string;
  banks: PayVesselBankItem[];
  returnUrl: string | null;
  paidRedirectUrl: string | null;
  cancelledRedirectUrl: string | null;
}

declare global {
  interface Window {
    PayvesselCheckout?: {
      open?: (opts: Record<string, unknown>) => void;
      init?: (opts: Record<string, unknown>) => void;
    };
  }
}

function formatNaira(amountMinor: number, currency: string): string {
  const naira = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(naira);
  } catch {
    return `${currency || "NGN"} ${naira.toLocaleString()}`;
  }
}

export default function PayVesselCheckoutView({
  reference,
  token
}: {
  reference: string;
  token: string;
}) {
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [launchingSdk, setLaunchingSdk] = useState(false);
  const [verified, setVerified] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState<string | null>(null);
  const redirectedRef = useRef(false);

  const performRedirect = useCallback((targetUrl: string | null) => {
    if (!targetUrl || redirectedRef.current) return;
    redirectedRef.current = true;
    window.location.replace(targetUrl);
  }, []);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(
        `/api/payments/session?reference=${encodeURIComponent(reference)}&token=${encodeURIComponent(token)}`,
        { cache: "no-store" }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        session?: CheckoutSession;
        error?: string;
      };
      if (!resp.ok || !data.session) {
        throw new Error(data.error || `Unable to load PayVessel session (HTTP ${resp.status})`);
      }
      setSession(data.session);
      if (data.session.verificationStatus === "VERIFIED") {
        setVerified(true);
        setStatusMessage("Payment verified! Redirecting back to IBKHABUDGET...");
        setTimeout(() => performRedirect(data.session?.paidRedirectUrl ?? null), 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load PayVessel checkout.");
    } finally {
      setLoading(false);
    }
  }, [reference, token, performRedirect]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const checkPaymentStatus = useCallback(
    async (silent = false) => {
      if (!reference || !token) return;
      if (!silent) {
        setChecking(true);
        setError(null);
      }
      try {
        const resp = await fetch("/api/payments/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reference, token })
        });
        const data = (await resp.json().catch(() => ({}))) as {
          verified?: boolean;
          redirectUrl?: string | null;
          message?: string;
          error?: string;
        };
        if (!resp.ok) {
          if (!silent) {
            setError(data.error || "Unable to verify PayVessel transaction.");
          }
          return;
        }
        if (data.verified) {
          setVerified(true);
          setStatusMessage(data.message || "Payment confirmed! Returning to IBKHABUDGET...");
          const nextUrl = data.redirectUrl ?? session?.paidRedirectUrl ?? null;
          setTimeout(() => performRedirect(nextUrl), 1000);
        } else if (!silent) {
          setStatusMessage(
            data.message ||
              "Transfer not settled yet. Send the exact amount above and tap I Have Paid."
          );
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : "Network error while checking payment.");
        }
      } finally {
        if (!silent) setChecking(false);
      }
    },
    [reference, token, session?.paidRedirectUrl, performRedirect]
  );

  // Background poll every 5 seconds until verified
  useEffect(() => {
    if (!session || verified || loading) return;
    const timer = setInterval(() => {
      void checkPaymentStatus(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [session, verified, loading, checkPaymentStatus]);

  function openPayVesselCardSdk() {
    if (!session || !session.publicKey) return;
    setLaunchingSdk(true);
    setError(null);

    const launch = () => {
      const sdk = window.PayvesselCheckout;
      const options = {
        key: session.publicKey,
        email: session.customerEmail,
        name: session.customerName,
        amount: session.amountNaira,
        currency: session.currency || "NGN",
        reference: session.reference,
        redirect_url: session.paidRedirectUrl || window.location.href,
        channels: ["CARD", "BANK_TRANSFER"],
        onSuccess: () => {
          void checkPaymentStatus(false);
        },
        onClose: () => {
          setLaunchingSdk(false);
        }
      };
      if (sdk?.open) {
        sdk.open(options);
      } else if (sdk?.init) {
        sdk.init(options);
      } else {
        setLaunchingSdk(false);
        setError("PayVessel card popup could not load. Please use the Bank Transfer option below.");
      }
    };

    if (window.PayvesselCheckout) {
      launch();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://unpkg.com/payvessel-checkout@latest/dist/index.umd.js";
    script.async = true;
    script.onload = launch;
    script.onerror = () => {
      setLaunchingSdk(false);
      setError("PayVessel card SDK could not load. Complete payment via the Bank Transfer account below.");
    };
    document.body.appendChild(script);
  }

  function copyAccount(value: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedAccount(value);
    setTimeout(() => setCopiedAccount((curr) => (curr === value ? null : curr)), 2000);
  }

  const primaryBank = session?.banks[0] ?? null;

  return (
    <div className="min-h-screen bg-[#0D2E22] px-4 py-8 text-[#18231D] flex items-center justify-center">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between border-b border-[#E2EAE5] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#123C2D] text-white">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#16A36A]">
                PayVessel Secure Checkout
              </p>
              <h1 className="text-lg font-bold text-[#18231D]">IBKHABUDGET Subscription</h1>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F7F5] px-3 py-1 text-[11px] font-bold text-[#123C2D]">
            <Lock className="h-3 w-3 text-[#16A36A]" />
            {session?.mode ?? "LIVE"}
          </span>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#16A36A]" />
            <p className="mt-3 text-sm font-semibold text-[#5A6B62]">
              Loading secure PayVessel checkout...
            </p>
          </div>
        ) : error && !session ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
            <button
              type="button"
              onClick={() => window.history.back()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#123C2D] px-4 py-3 text-sm font-bold text-white"
            >
              <ArrowLeft className="h-4 w-4" /> Return to IBKHABUDGET
            </button>
          </div>
        ) : session ? (
          <div className="mt-5 space-y-5">
            <div className="rounded-2xl border border-[#E2EAE5] bg-[#F4F7F5] p-4">
              <div className="flex items-center justify-between text-xs text-[#5A6B62]">
                <span>
                  {session.planName} ({session.billingCycle})
                </span>
                <span className="font-mono font-semibold">{session.reference}</span>
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold text-[#123C2D]">
                {formatNaira(session.amountMinor, session.currency)}
              </p>
              <p className="mt-1 text-xs text-[#5A6B62]">
                Billed to {session.customerEmail}
              </p>
            </div>

            {verified ? (
              <div className="space-y-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-[#16A36A]" />
                <h2 className="text-lg font-bold text-[#123C2D]">Payment Verified!</h2>
                <p className="text-xs text-[#315244]">
                  Your {session.planName} subscription is active. Taking you back to your billing screen...
                </p>
                {session.paidRedirectUrl && (
                  <a
                    href={session.paidRedirectUrl}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#16A36A] px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700"
                  >
                    <ShieldCheck className="h-4 w-4" /> Continue Back to IBKHABUDGET
                  </a>
                )}
              </div>
            ) : (
              <>
                {session.publicKey && (
                  <button
                    type="button"
                    disabled={launchingSdk}
                    onClick={openPayVesselCardSdk}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#16A36A] px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {launchingSdk ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Opening PayVessel Checkout...
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" /> Pay with Card / Online Checkout
                      </>
                    )}
                  </button>
                )}

                {primaryBank && (
                  <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#123C2D]">
                      <Building2 className="h-4 w-4 text-[#16A36A]" />
                      Pay via Instant Bank Transfer
                    </div>
                    <p className="text-xs text-[#3F594C]">
                      Transfer the exact amount above to the dedicated PayVessel account below. This page updates automatically once paid.
                    </p>

                    <div className="space-y-2.5 rounded-xl bg-white p-3.5 text-xs shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-[#5A6B62]">Bank Name</span>
                        <span className="font-bold text-[#18231D]">{primaryBank.bankName}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#5A6B62]">Account Number</span>
                        <button
                          type="button"
                          onClick={() => copyAccount(primaryBank.accountNumber)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#EAF5EE] px-3 py-1.5 font-mono text-base font-extrabold text-[#123C2D]"
                        >
                          {primaryBank.accountNumber}
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {copiedAccount === primaryBank.accountNumber && (
                        <p className="text-right text-[11px] font-semibold text-[#16A36A]">
                          Copied to clipboard!
                        </p>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-[#5A6B62]">Account Name</span>
                        <span className="font-semibold text-[#18231D]">{primaryBank.accountName}</span>
                      </div>
                      {primaryBank.expireDate && (
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A6B62]">Expires</span>
                          <span className="text-[#5A6B62]">{primaryBank.expireDate}</span>
                        </div>
                      )}
                      {session.banks.length > 1 && (
                        <div className="border-t border-[#E2EAE5] pt-2">
                          <p className="mb-1 text-[11px] font-semibold text-[#5A6B62]">
                            Alternative Transfer Account
                          </p>
                          {session.banks.slice(1).map((alt) => (
                            <div
                              key={alt.accountNumber}
                              className="flex items-center justify-between py-0.5"
                            >
                              <span>{alt.bankName}</span>
                              <button
                                type="button"
                                onClick={() => copyAccount(alt.accountNumber)}
                                className="inline-flex items-center gap-1 font-mono font-bold text-[#123C2D]"
                              >
                                {alt.accountNumber} <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {statusMessage && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
                    {statusMessage}
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
                    {error}
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => void checkPaymentStatus(false)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#123C2D] px-4 py-3 text-sm font-bold text-white hover:bg-[#0D2E22] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
                    {checking
                      ? "Confirming with PayVessel..."
                      : "I Have Completed Payment — Verify & Return"}
                  </button>

                  {session.cancelledRedirectUrl && (
                    <a
                      href={session.cancelledRedirectUrl}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#CBD8D1] px-4 py-2.5 text-xs font-semibold text-[#5A6B62] hover:bg-[#F4F7F5]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Return to IBKHABUDGET Billing
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
