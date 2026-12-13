"use client";

import React, { useMemo, useState } from "react";
import { CreditCard, Edit3, FileSpreadsheet, Plus, Search, Truck, X } from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { exportExcelXlsx } from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateTime, formatMoney, parseMajorToMinor } from "@/lib/finance";
import {
  createSupplierRecord,
  recordSupplierPaymentEntry,
  updateSupplierRecord
} from "@/lib/ledger-service";
import { Supplier } from "@/lib/types";

export default function SuppliersPage() {
  const {
    db,
    firebaseUser,
    tenantOwnerId,
    activeOperatorName,
    currentRoleCode,
    hasPermission,
    activeBusiness,
    activeBranchId,
    suppliers,
    purchases,
    supplierPayments,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const [payingSupplier, setPayingSupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("TRANSFER");
  const [payNotes, setPayNotes] = useState("");
  const [savingPay, setSavingPay] = useState(false);

  const payableBySupplierId = useMemo(() => {
    const purchased = new Map<string, number>();
    const paid = new Map<string, number>();
    for (const p of purchases) {
      if (p.supplierId && p.status !== "RETURNED") {
        purchased.set(p.supplierId, (purchased.get(p.supplierId) ?? 0) + p.totalMinor);
      }
    }
    for (const sp of supplierPayments) {
      paid.set(sp.supplierId, (paid.get(sp.supplierId) ?? 0) + sp.amountMinor);
    }
    const out = new Map<string, number>();
    for (const s of suppliers) {
      out.set(s.id, Math.max(0, (purchased.get(s.id) ?? 0) - (paid.get(s.id) ?? 0)));
    }
    return out;
  }, [suppliers, purchases, supplierPayments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  function openNew() {
    setEditing(null);
    setName("");
    setContactPerson("");
    setPhone("");
    setEmail("");
    setAddress("");
    setNotes("");
    setModalOpen(true);
  }

  function openEdit(s: Supplier) {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contactPerson);
    setPhone(s.phone);
    setEmail(s.email);
    setAddress(s.address);
    setNotes(s.notes);
    setModalOpen(true);
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSaving(true);
    try {
      if (editing) {
        await updateSupplierRecord(db, editing, {
          name,
          contactPerson,
          phone,
          email,
          address,
          notes
        });
        notify("Supplier updated.", "success");
      } else {
        await createSupplierRecord(db, {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          name,
          contactPerson,
          phone,
          email,
          address,
          notes
        });
        notify("Supplier added.", "success");
      }
      setModalOpen(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handlePaySupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness || !payingSupplier) return;
    setSavingPay(true);
    try {
      await recordSupplierPaymentEntry(db, {
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        branchId: activeBranchId,
        supplier: payingSupplier,
        amountMinor: parseMajorToMinor(payAmount),
        paymentMethod: payMethod,
        notes: payNotes,
        recordedBy: activeOperatorName,
        currencyCode: currency
      });
      notify("Supplier payment recorded.", "success");
      setPayingSupplier(null);
      setPayAmount("");
      setPayNotes("");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSavingPay(false);
    }
  }

  if (!hasPermission("SUPPLIERS")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Suppliers & Payables Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include supplier payables access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Suppliers & Payables</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {suppliers.length} suppliers • Total Payable{" "}
            <strong className="text-amber-600">
              {formatMoney(
                Array.from(payableBySupplierId.values()).reduce((a, b) => a + b, 0),
                currency
              )}
            </strong>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportExcelXlsx({
                fileNamePrefix: "IBKHA_Suppliers",
                sheetTitle: "Suppliers",
                businessName: activeBusiness?.name || "IBKHABUDGET",
                subtitle: `Supplier Payables (${currency})`,
                headers: ["Supplier", "Contact", "Phone", `Outstanding Payable (${currency})`],
                rows: filtered.map((s) => [
                  s.name,
                  s.contactPerson,
                  s.phone,
                  ((payableBySupplierId.get(s.id) ?? 0) / 100).toFixed(2)
                ]),
                numericColumns: [3]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-brand-emerald" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" /> Add Supplier
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search suppliers..."
          className="w-full rounded-xl border border-brand-border bg-white py-2.5 pl-9 pr-3 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
              <tr>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Contact Person</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3 text-right">Payable Balance</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {filtered.map((s) => {
                const payable = payableBySupplierId.get(s.id) ?? 0;
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-semibold">{s.name}</td>
                    <td className="px-4 py-3 text-xs">{s.contactPerson || "—"}</td>
                    <td className="px-4 py-3 text-xs">{s.phone || "—"}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold">
                      <span className={payable > 0 ? "text-amber-600" : "text-brand-emerald"}>
                        {formatMoney(payable, currency)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPayingSupplier(s);
                            setPayAmount(payable > 0 ? (payable / 100).toFixed(2) : "");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-surfaceTint px-3 py-1.5 text-xs font-semibold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Pay
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          aria-label={`Edit ${s.name}`}
                          className="rounded-lg border border-brand-border p-1.5 dark:border-brand-darkBorder"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-brand-muted">
                    No suppliers recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {supplierPayments.length > 0 && (
        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold">
            <Truck className="h-4 w-4 text-brand-emerald" /> Recent Supplier Payments
          </h2>
          <div className="mt-3 divide-y divide-brand-border text-xs dark:divide-brand-darkBorder">
            {supplierPayments.slice(0, 12).map((sp) => (
              <div key={sp.id} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="font-mono font-semibold">{sp.reference}</span> •{" "}
                  <span>{suppliers.find((s) => s.id === sp.supplierId)?.name || "Supplier"}</span>{" "}
                  <span className="text-brand-muted">({sp.paymentMethod})</span>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold">{formatMoney(sp.amountMinor, currency)}</span>
                  <div className="text-[11px] text-brand-muted">{formatDateTime(sp.createdAt)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveSupplier}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                {editing ? "Edit Supplier" : "Add Supplier"}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Company / Supplier Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Contact Person</label>
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white"
              >
                {saving ? "Saving..." : "Save Supplier"}
              </button>
            </div>
          </form>
        </div>
      )}

      {payingSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handlePaySupplier}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                Pay Supplier: {payingSupplier.name}
              </h2>
              <button type="button" onClick={() => setPayingSupplier(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Amount ({currency}) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  <option value="CASH">Cash</option>
                  <option value="TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional payment reference"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingSupplier(null)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white"
              >
                {savingPay ? "Recording..." : "Record Payment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
