"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Plus, RefreshCw, RotateCcw, Search, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, formatNairaMinor, hasPermission } from "@/lib/types";
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface PaymentRecord {
  id: string;
  user_id: string;
  plan_code: string;
  billing_cycle: string;
  amount_minor: number;
  provider: string;
  reference: string;
  verification_status: string;
  refund_status: string;
  refund_reason: string;
  notes?: string;
  virtual_account_number?: string;
  virtual_bank_name?: string;
  created_at: string;
  user: { full_name: string; email: string } | null;
}

const DEFAULT_PLAN_NAIRA: Record<string, { MONTHLY: string; ANNUAL: string }> = {
  STARTER: { MONTHLY: "2000", ANNUAL: "20000" },
  PROFESSIONAL: { MONTHLY: "5000", ANNUAL: "50000" },
  BUSINESS_PLUS: { MONTHLY: "10000", ANNUAL: "100000" }
};

function csvEscape(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function PaymentsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canVerify = hasPermission(admin, "payments:verify");
  const canRefund = hasPermission(admin, "payments:refund");

  const [items, setItems] = useState<PaymentRecord[]>([]);
  const [provider, setProvider] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualCustomer, setManualCustomer] = useState("");
  const [manualPlan, setManualPlan] = useState("STARTER");
  const [manualCycle, setManualCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [manualAmountNaira, setManualAmountNaira] = useState("2000");
  const [manualRef, setManualRef] = useState("");
  const [manualNotes, setManualNotes] = useState("");
  const [manualBusy, setManualBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ provider, status, search });
      const res = await apiFetch<{ items: PaymentRecord[] }>(
        `/api/admin/payments?${params.toString()}`,
        { token }
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load payments");
    } finally {
      setLoading(false);
    }
  }, [token, provider, status, search]);

  useEffect(() => {
    load();
  }, [load]);

  async function verifyPayment(p: PaymentRecord) {
    setBusyId(p.id);
    setError(null);
    try {
      await apiFetch("/api/admin/payments/verify", {
        method: "POST",
        token,
        body: { paymentId: p.id }
      });
      setNotice(`Verified ${p.provider} reference ${p.reference}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusyId(null);
    }
  }

  async function issueRefund(reason: string) {
    if (!refundTarget) return;
    setBusyId(refundTarget.id);
    setError(null);
    try {
      await apiFetch("/api/admin/payments/refund", {
        method: "POST",
        token,
        body: { paymentId: refundTarget.id, reason }
      });
      setNotice(`Refund processed for ${refundTarget.reference}.`);
      setRefundTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refund failed");
    } finally {
      setBusyId(null);
    }
  }

  async function submitManualPayment(e: React.FormEvent) {
    e.preventDefault();
    setManualBusy(true);
    setError(null);
    try {
      const nairaVal = Number(manualAmountNaira.replace(/,/g, "").trim());
      const amountMinor = Number.isFinite(nairaVal) && nairaVal > 0 ? Math.round(nairaVal * 100) : 0;
      const res = await apiFetch<{ ok: boolean; reference: string }>("/api/admin/payments", {
        method: "POST",
        token,
        body: {
          customerIdentifier: manualCustomer.trim(),
          planCode: manualPlan,
          billingCycle: manualCycle,
          amountMinor,
          reference: manualRef.trim(),
          notes: manualNotes.trim()
        }
      });
      setNotice(`Manual payment ${res.reference} recorded and ${manualPlan} subscription activated.`);
      setManualOpen(false);
      setManualCustomer("");
      setManualRef("");
      setManualNotes("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record manual payment");
    } finally {
      setManualBusy(false);
    }
  }

  function exportCsv() {
    const header = [
      "Reference",
      "Customer Name",
      "Customer Email",
      "Plan",
      "Billing Cycle",
      "Provider",
      "Amount NGN",
      "Verification Status",
      "Refund Status",
      "Created At"
    ];
    const rows = items.map((p) => [
      p.reference,
      p.user?.full_name ?? "Customer",
      p.user?.email ?? p.user_id,
      p.plan_code,
      p.billing_cycle,
      p.provider,
      String((p.amount_minor / 100).toFixed(2)),
      p.verification_status,
      p.refund_status,
      p.created_at
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `IBKHABUDGET_Payments_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#5A6B62]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PayVessel reference, email, or plan..."
            className="w-full rounded-xl border border-[#CBD8D1] py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-sm"
        >
          <option value="ALL">All Providers</option>
          <option value="PAYVESSEL">PayVessel</option>
          <option value="MANUAL">Manual</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-sm"
        >
          <option value="ALL">All Verification States</option>
          <option value="VERIFIED">Verified</option>
          <option value="PENDING_WEBHOOK">Pending Confirmation</option>
          <option value="FAILED">Failed</option>
        </select>

        {items.length > 0 && (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-xs font-semibold text-[#123C2D] hover:bg-[#F4F7F5]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        )}

        {canVerify && (
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#123C2D] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Manual Payment
          </button>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="No Payment Records"
          description="PayVessel and manual subscription payments appear here once initiated."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Verification / Refund</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-mono font-semibold text-[#18231D]">{p.reference}</p>
                      {p.virtual_account_number && (
                        <p className="text-[11px] text-[#5A6B62]">
                          {p.virtual_bank_name ? `${p.virtual_bank_name}: ` : ""}
                          {p.virtual_account_number}
                        </p>
                      )}
                      {p.notes && <p className="text-[11px] text-[#5A6B62]">{p.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-[#18231D]">{p.user?.full_name ?? "Customer"}</p>
                      <p className="text-[#5A6B62]">{p.user?.email ?? p.user_id}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">
                      {p.plan_code} ({p.billing_cycle})
                    </td>
                    <td className="px-4 py-3 font-medium">{p.provider}</td>
                    <td className="px-4 py-3 font-bold">{formatNairaMinor(p.amount_minor)}</td>
                    <td className="px-4 py-3 space-x-1.5">
                      <StatusBadge
                        label={p.verification_status}
                        tone={
                          p.verification_status === "VERIFIED"
                            ? "success"
                            : p.verification_status === "FAILED"
                              ? "danger"
                              : "warning"
                        }
                      />
                      {p.refund_status !== "NONE" && (
                        <StatusBadge label={p.refund_status} tone="danger" />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {canVerify && p.verification_status !== "VERIFIED" && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => verifyPayment(p)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#123C2D] px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Verify
                        </button>
                      )}
                      {canRefund && p.verification_status === "VERIFIED" && p.refund_status !== "REFUNDED" && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => setRefundTarget(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitManualPayment}
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-[#123C2D]">Record Manual / Bank Payment</h4>
              <button type="button" onClick={() => setManualOpen(false)} aria-label="Close">
                <X className="h-4 w-4 text-[#5A6B62]" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">
                  Customer Email or User UID
                </label>
                <input
                  type="text"
                  required
                  value={manualCustomer}
                  onChange={(e) => setManualCustomer(e.target.value)}
                  placeholder="merchant@example.com"
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6B62]">Plan</label>
                  <select
                    value={manualPlan}
                    onChange={(e) => {
                      const nextPlan = e.target.value;
                      setManualPlan(nextPlan);
                      setManualAmountNaira(DEFAULT_PLAN_NAIRA[nextPlan]?.[manualCycle] ?? "2000");
                    }}
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                  >
                    <option value="STARTER">STARTER</option>
                    <option value="PROFESSIONAL">PROFESSIONAL</option>
                    <option value="BUSINESS_PLUS">BUSINESS_PLUS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6B62]">Cycle</label>
                  <select
                    value={manualCycle}
                    onChange={(e) => {
                      const nextCycle = e.target.value === "ANNUAL" ? "ANNUAL" : "MONTHLY";
                      setManualCycle(nextCycle);
                      setManualAmountNaira(DEFAULT_PLAN_NAIRA[manualPlan]?.[nextCycle] ?? "2000");
                    }}
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                  >
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="ANNUAL">ANNUAL</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">
                  Amount Paid (NGN)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={manualAmountNaira}
                  onChange={(e) => setManualAmountNaira(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">
                  Receipt / Bank Reference (Optional)
                </label>
                <input
                  type="text"
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder="Auto-generated if blank"
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Notes (Optional)</label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="e.g., Bank transfer verified on GTB"
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="rounded-xl border border-[#CBD8D1] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={manualBusy}
                className="rounded-xl bg-[#123C2D] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {manualBusy ? "Saving..." : "Record & Activate Plan"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(refundTarget)}
        title="Confirm Gateway Refund"
        description={`Issue a server-side ${refundTarget?.provider} refund of ${
          refundTarget ? formatNairaMinor(refundTarget.amount_minor) : ""
        } for reference ${refundTarget?.reference}? This cancels the linked subscription.`}
        confirmLabel="Issue Refund"
        danger
        requireReason
        busy={Boolean(busyId)}
        onCancel={() => setRefundTarget(null)}
        onConfirm={issueRefund}
      />
    </div>
  );
}
