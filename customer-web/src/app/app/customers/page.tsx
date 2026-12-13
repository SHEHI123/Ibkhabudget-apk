"use client";

import React, { useMemo, useState } from "react";
import {
  BellRing,
  Copy,
  CreditCard,
  Edit3,
  FileSpreadsheet,
  FileText,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Search,
  UserPlus,
  X
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { exportExcelXlsx, exportTablePdf } from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateOnly, formatDateTime, formatMoney, parseMajorToMinor } from "@/lib/finance";
import {
  createCustomerRecord,
  recordCustomerDebtPayment,
  updateCustomerRecord
} from "@/lib/ledger-service";
import { Customer, CustomerDebt } from "@/lib/types";

interface ReminderTarget {
  customerName: string;
  phone: string;
  email: string;
  amountMinor: number;
  invoiceNumber?: string;
}

function sanitizeDialPhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "");
}

function toWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 11) {
    return `234${digits.slice(1)}`;
  }
  return digits;
}

export default function CustomersPage() {
  const {
    db,
    firebaseUser,
    tenantOwnerId,
    activeOperatorName,
    currentRoleCode,
    hasPermission,
    activeBusiness,
    activeBranchId,
    customers,
    customerDebts,
    debtPayments,
    sales,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const [tab, setTab] = useState<"CUSTOMERS" | "DEBTS">("CUSTOMERS");
  const [search, setSearch] = useState("");

  // Add/Edit Customer modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Debt Payment modal
  const [payingDebt, setPayingDebt] = useState<CustomerDebt | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("CASH");
  const [payNotes, setPayNotes] = useState("");
  const [savingPay, setSavingPay] = useState(false);

  // Statement modal
  const [statementCustomer, setStatementCustomer] = useState<Customer | null>(null);

  // Payment Reminder modal
  const [reminderTarget, setReminderTarget] = useState<ReminderTarget | null>(null);
  const [reminderMessage, setReminderMessage] = useState("");

  const customerById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) {
      map.set(c.id, c);
    }
    return map;
  }, [customers]);

  const debtPaidByDebtId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of debtPayments) {
      map.set(p.debtId, (map.get(p.debtId) ?? 0) + p.amountMinor);
    }
    return map;
  }, [debtPayments]);

  const debtRemainingByCustomerId = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of customerDebts) {
      const paid = debtPaidByDebtId.get(d.id) ?? 0;
      const rem = Math.max(0, d.originalAmountMinor - d.adjustmentsMinor - paid);
      map.set(d.customerId, (map.get(d.customerId) ?? 0) + rem);
    }
    return map;
  }, [customerDebts, debtPaidByDebtId]);

  const totalOutstandingMinor = useMemo(
    () => Array.from(debtRemainingByCustomerId.values()).reduce((a, b) => a + b, 0),
    [debtRemainingByCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const filteredDebts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerDebts
      .map((d) => {
        const paid = debtPaidByDebtId.get(d.id) ?? 0;
        const remaining = Math.max(0, d.originalAmountMinor - d.adjustmentsMinor - paid);
        return { debt: d, paid, remaining };
      })
      .filter(
        ({ debt }) =>
          !q ||
          debt.customerName.toLowerCase().includes(q) ||
          debt.invoiceNumber.toLowerCase().includes(q)
      );
  }, [customerDebts, debtPaidByDebtId, search]);

  function openNewCustomer() {
    setEditing(null);
    setFullName("");
    setPhone("");
    setEmail("");
    setAddress("");
    setNotes("");
    setModalOpen(true);
  }

  function openEditCustomer(c: Customer) {
    setEditing(c);
    setFullName(c.fullName);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setNotes(c.notes);
    setModalOpen(true);
  }

  function openReminder(target: ReminderTarget) {
    const bizName = activeBusiness?.name || "IBKHABUDGET";
    const invPart = target.invoiceNumber ? ` (Invoice #${target.invoiceNumber})` : "";
    setReminderTarget(target);
    setReminderMessage(
      `Hello ${target.customerName}, friendly reminder from ${bizName}: you have an outstanding balance of ${formatMoney(target.amountMinor, currency)}${invPart}. Please let us know when you can settle. Thank you!`
    );
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSaving(true);
    try {
      if (editing) {
        await updateCustomerRecord(db, editing, { fullName, phone, address, email, notes });
        notify("Customer profile updated.", "success");
      } else {
        await createCustomerRecord(db, {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          fullName,
          phone,
          address,
          email,
          notes
        });
        notify("Customer added to directory.", "success");
      }
      setModalOpen(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handlePayDebt(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !payingDebt || !firebaseUser) return;
    setSavingPay(true);
    try {
      const alreadyPaid = debtPaidByDebtId.get(payingDebt.id) ?? 0;
      await recordCustomerDebtPayment(db, {
        debt: payingDebt,
        alreadyPaidMinor: alreadyPaid,
        amountMinor: parseMajorToMinor(payAmount),
        paymentMethod: payMethod,
        notes: payNotes,
        recordedBy: activeOperatorName,
        currencyCode: currency,
        branchId: activeBranchId
      });
      notify("Debt payment recorded.", "success");
      setPayingDebt(null);
      setPayAmount("");
      setPayNotes("");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSavingPay(false);
    }
  }

  const statementSales = useMemo(
    () =>
      statementCustomer ? sales.filter((s) => s.customerId === statementCustomer.id) : [],
    [statementCustomer, sales]
  );
  const statementPayments = useMemo(
    () =>
      statementCustomer
        ? debtPayments.filter((p) => p.customerId === statementCustomer.id)
        : [],
    [statementCustomer, debtPayments]
  );

  if (!hasPermission("CUSTOMERS")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Customers & Debt Ledger Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include customer directory access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Customers & Debt Ledger</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {customers.length} customers • Total Receivable{" "}
            <strong className="text-red-600">{formatMoney(totalOutstandingMinor, currency)}</strong>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportExcelXlsx({
                fileNamePrefix: "IBKHA_Customer_Debts",
                sheetTitle: "Customer Debts",
                businessName: activeBusiness?.name || "IBKHABUDGET",
                subtitle: `Receivables Ledger (${currency})`,
                headers: ["Customer", "Invoice", "Original", "Paid", "Remaining"],
                rows: filteredDebts.map(({ debt, paid, remaining }) => [
                  debt.customerName,
                  debt.invoiceNumber,
                  (debt.originalAmountMinor / 100).toFixed(2),
                  (paid / 100).toFixed(2),
                  (remaining / 100).toFixed(2)
                ]),
                numericColumns: [2, 3, 4]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-brand-emerald" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={openNewCustomer}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <UserPlus className="h-4 w-4" /> Add Customer
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab("CUSTOMERS")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              tab === "CUSTOMERS"
                ? "bg-brand-deep text-white dark:bg-brand-emerald"
                : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            Directory ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("DEBTS")}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              tab === "DEBTS"
                ? "bg-brand-deep text-white dark:bg-brand-emerald"
                : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            Credit Debts ({customerDebts.length})
          </button>
        </div>
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer or invoice..."
            className="w-full rounded-xl border border-brand-border bg-white py-2 pl-9 pr-3 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          />
        </div>
      </div>

      {tab === "CUSTOMERS" ? (
        <div className="space-y-3">
          {/* Mobile Customer Cards */}
          <div className="space-y-3 md:hidden">
            {filteredCustomers.map((c) => {
              const owed = debtRemainingByCustomerId.get(c.id) ?? 0;
              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base font-bold">{c.fullName}</p>
                      <p className="text-[11px] text-brand-muted">
                        Registered {formatDateOnly(c.registeredAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-semibold uppercase text-brand-muted">
                        Balance Owed
                      </p>
                      <p
                        className={`font-mono text-sm font-bold ${
                          owed > 0 ? "text-red-600" : "text-brand-emerald"
                        }`}
                      >
                        {formatMoney(owed, currency)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 rounded-xl bg-brand-bg p-3 text-xs dark:bg-brand-darkBg">
                    <div className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-brand-emerald" />
                      {c.phone ? (
                        <a
                          href={`tel:${sanitizeDialPhone(c.phone)}`}
                          className="font-semibold text-brand-deep underline-offset-2 hover:underline dark:text-brand-emeraldLight"
                        >
                          {c.phone}
                        </a>
                      ) : (
                        <span className="text-brand-muted">No phone number saved</span>
                      )}
                    </div>
                    {c.email && (
                      <div className="flex items-center gap-2">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-brand-muted" />
                        <span className="truncate">{c.email}</span>
                      </div>
                    )}
                    {c.address && (
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-muted" />
                        <span>{c.address}</span>
                      </div>
                    )}
                    {c.notes && (
                      <p className="border-t border-brand-border/60 pt-1.5 text-[11px] italic text-brand-muted dark:border-brand-darkBorder">
                        {c.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {owed > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          openReminder({
                            customerName: c.fullName,
                            phone: c.phone,
                            email: c.email,
                            amountMinor: owed
                          })
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-600"
                      >
                        <BellRing className="h-3.5 w-3.5" /> Remind
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStatementCustomer(c)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-brand-surfaceTint px-3 py-2 text-xs font-semibold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                    >
                      <FileText className="h-3.5 w-3.5" /> Statement
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditCustomer(c)}
                      aria-label={`Edit ${c.fullName}`}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-brand-border px-3 py-2 text-xs font-semibold dark:border-brand-darkBorder"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredCustomers.length === 0 && (
              <div className="rounded-2xl border border-dashed border-brand-border p-8 text-center text-sm text-brand-muted dark:border-brand-darkBorder">
                No customers found.
              </div>
            )}
          </div>

          {/* Desktop Customer Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone & Email</th>
                    <th className="px-4 py-3">Address & Notes</th>
                    <th className="px-4 py-3 text-right">Balance Owed</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                  {filteredCustomers.map((c) => {
                    const owed = debtRemainingByCustomerId.get(c.id) ?? 0;
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{c.fullName}</p>
                          <p className="text-[11px] text-brand-muted">
                            Joined {formatDateOnly(c.registeredAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium">{c.phone || "—"}</p>
                          {c.email && <p className="text-brand-muted">{c.email}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-brand-muted">
                          <p>{c.address || "—"}</p>
                          {c.notes && <p className="italic">{c.notes}</p>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">
                          <span className={owed > 0 ? "text-red-600" : "text-brand-emerald"}>
                            {formatMoney(owed, currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            {owed > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  openReminder({
                                    customerName: c.fullName,
                                    phone: c.phone,
                                    email: c.email,
                                    amountMinor: owed
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                              >
                                <BellRing className="h-3.5 w-3.5" /> Remind
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setStatementCustomer(c)}
                              className="rounded-lg bg-brand-surfaceTint px-3 py-1.5 text-xs font-semibold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                            >
                              Statement
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditCustomer(c)}
                              aria-label={`Edit ${c.fullName}`}
                              className="rounded-lg border border-brand-border p-1.5 dark:border-brand-darkBorder"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredCustomers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-brand-muted">
                        No customers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Credit Debt Cards */}
          <div className="space-y-3 md:hidden">
            {filteredDebts.map(({ debt, paid, remaining }) => {
              const cust = customerById.get(debt.customerId);
              return (
                <div
                  key={debt.id}
                  className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-bold">
                        {debt.customerName}
                      </p>
                      <p className="font-mono text-xs text-brand-muted">
                        #{debt.invoiceNumber} • {formatDateOnly(debt.createdAt)}
                      </p>
                      {cust?.phone && (
                        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-brand-deep dark:text-brand-emeraldLight">
                          <Phone className="h-3 w-3" /> {cust.phone}
                        </p>
                      )}
                    </div>
                    {remaining === 0 ? (
                      <StatusPill label="SETTLED" tone="success" />
                    ) : (
                      <span className="font-mono text-sm font-bold text-red-600">
                        {formatMoney(remaining, currency)}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-brand-bg p-2.5 text-center text-xs dark:bg-brand-darkBg">
                    <div>
                      <p className="text-[10px] text-brand-muted">Original</p>
                      <p className="font-mono font-semibold">
                        {formatMoney(debt.originalAmountMinor, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-brand-muted">Paid</p>
                      <p className="font-mono font-semibold text-brand-emerald">
                        {formatMoney(paid, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-brand-muted">Balance</p>
                      <p className="font-mono font-bold text-red-600">
                        {formatMoney(remaining, currency)}
                      </p>
                    </div>
                  </div>

                  {remaining > 0 && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openReminder({
                            customerName: debt.customerName,
                            phone: cust?.phone ?? "",
                            email: cust?.email ?? "",
                            amountMinor: remaining,
                            invoiceNumber: debt.invoiceNumber
                          })
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white hover:bg-amber-600"
                      >
                        <BellRing className="h-3.5 w-3.5" /> Remind
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPayingDebt(debt);
                          setPayAmount((remaining / 100).toFixed(2));
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-emerald px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <CreditCard className="h-3.5 w-3.5" /> Record Payment
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredDebts.length === 0 && (
              <div className="rounded-2xl border border-dashed border-brand-border p-8 text-center text-sm text-brand-muted dark:border-brand-darkBorder">
                No credit debts recorded.
              </div>
            )}
          </div>

          {/* Desktop Credit Debt Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3 text-right">Original</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Remaining</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                  {filteredDebts.map(({ debt, paid, remaining }) => {
                    const cust = customerById.get(debt.customerId);
                    return (
                      <tr key={debt.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{debt.customerName}</p>
                          <p className="text-[11px] text-brand-muted">
                            Created {formatDateOnly(debt.createdAt)}
                            {cust?.phone ? ` • ${cust.phone}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{debt.invoiceNumber}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs">
                          {formatMoney(debt.originalAmountMinor, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-brand-emerald">
                          {formatMoney(paid, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">
                          {remaining === 0 ? (
                            <StatusPill label="SETTLED" tone="success" />
                          ) : (
                            <span className="text-red-600">{formatMoney(remaining, currency)}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {remaining > 0 && (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openReminder({
                                    customerName: debt.customerName,
                                    phone: cust?.phone ?? "",
                                    email: cust?.email ?? "",
                                    amountMinor: remaining,
                                    invoiceNumber: debt.invoiceNumber
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                              >
                                <BellRing className="h-3.5 w-3.5" /> Remind
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingDebt(debt);
                                  setPayAmount((remaining / 100).toFixed(2));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-brand-emerald px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                              >
                                <CreditCard className="h-3.5 w-3.5" /> Record Payment
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDebts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-brand-muted">
                        No credit debts recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveCustomer}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                {editing ? "Edit Customer" : "Add Customer"}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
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
                {saving ? "Saving..." : "Save Customer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Debt Modal */}
      {payingDebt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handlePayDebt}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">Record Debt Payment</h2>
              <button type="button" onClick={() => setPayingDebt(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-brand-muted">
              {payingDebt.customerName} • Invoice #{payingDebt.invoiceNumber}
            </p>
            <div className="mt-4 space-y-3">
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
                  <option value="CARD">Card / POS</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional reference"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingDebt(null)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white"
              >
                {savingPay ? "Recording..." : "Save Payment"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Statement Modal */}
      {statementCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                Statement: {statementCustomer.fullName}
              </h2>
              <button type="button" onClick={() => setStatementCustomer(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mb-3 space-y-1 rounded-xl border border-brand-border p-3 text-xs dark:border-brand-darkBorder">
              <p>
                <strong>Phone:</strong> {statementCustomer.phone || "—"}
              </p>
              {statementCustomer.email && (
                <p>
                  <strong>Email:</strong> {statementCustomer.email}
                </p>
              )}
              {statementCustomer.address && (
                <p>
                  <strong>Address:</strong> {statementCustomer.address}
                </p>
              )}
              {statementCustomer.notes && (
                <p className="italic text-brand-muted">{statementCustomer.notes}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-bg p-3 text-xs dark:bg-brand-darkBg">
              <span>
                Balance Owed:{" "}
                <strong className="text-red-600">
                  {formatMoney(debtRemainingByCustomerId.get(statementCustomer.id) ?? 0, currency)}
                </strong>
              </span>
              <div className="flex flex-wrap gap-2">
                {(debtRemainingByCustomerId.get(statementCustomer.id) ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openReminder({
                        customerName: statementCustomer.fullName,
                        phone: statementCustomer.phone,
                        email: statementCustomer.email,
                        amountMinor: debtRemainingByCustomerId.get(statementCustomer.id) ?? 0
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-white hover:bg-amber-600"
                  >
                    <BellRing className="h-3.5 w-3.5" /> Remind
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!consumeExportQuota()) return;
                    exportTablePdf({
                      business: activeBusiness,
                      title: `Customer Statement - ${statementCustomer.fullName}`,
                      subtitle: `Phone: ${statementCustomer.phone || "N/A"}`,
                      headers: ["Date", "Type / Ref", "Method", "Amount"],
                      rows: [
                        ...statementSales.map((s) => [
                          formatDateTime(s.createdAt),
                          `Sale ${s.invoiceNumber}`,
                          s.paymentMethod,
                          formatMoney(s.totalMinor, currency)
                        ]),
                        ...statementPayments.map((p) => [
                          formatDateTime(p.createdAt),
                          `Debt Payment ${p.receiptNumber}`,
                          p.paymentMethod,
                          `-${formatMoney(p.amountMinor, currency)}`
                        ])
                      ],
                      rightAlignedColumns: [3]
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-deep px-3 py-1.5 font-semibold text-white"
                >
                  <FileText className="h-3.5 w-3.5" /> Statement PDF
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <p className="font-bold">Invoices ({statementSales.length})</p>
              {statementSales.map((s) => (
                <div
                  key={s.id}
                  className="flex justify-between rounded-lg border border-brand-border px-3 py-2 dark:border-brand-darkBorder"
                >
                  <span>
                    {s.invoiceNumber} • {formatDateOnly(s.createdAt)}
                  </span>
                  <span className="font-mono font-semibold">
                    {formatMoney(s.totalMinor, currency)}
                  </span>
                </div>
              ))}
              <p className="pt-2 font-bold">Debt Repayments ({statementPayments.length})</p>
              {statementPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex justify-between rounded-lg border border-brand-border px-3 py-2 dark:border-brand-darkBorder"
                >
                  <span>
                    {p.receiptNumber} ({p.paymentMethod}) • {formatDateOnly(p.createdAt)}
                  </span>
                  <span className="font-mono font-semibold text-brand-emerald">
                    -{formatMoney(p.amountMinor, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Payment Reminder Modal */}
      {reminderTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <BellRing className="h-5 w-5 text-amber-500" />
                <h2 className="font-display text-lg font-bold">Send Payment Reminder</h2>
              </div>
              <button type="button" onClick={() => setReminderTarget(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-brand-bg p-3 text-xs dark:bg-brand-darkBg">
              <p className="font-bold text-sm">{reminderTarget.customerName}</p>
              <p className="mt-0.5 text-brand-muted">
                Balance Owed:{" "}
                <strong className="font-mono text-red-600">
                  {formatMoney(reminderTarget.amountMinor, currency)}
                </strong>
              </p>
              <p className="mt-1">
                Phone: <strong>{reminderTarget.phone || "Not saved"}</strong>
                {reminderTarget.email ? ` • ${reminderTarget.email}` : ""}
              </p>
            </div>

            <div className="mt-3">
              <label className="mb-1 block text-xs font-semibold">Reminder Message</label>
              <textarea
                rows={4}
                value={reminderMessage}
                onChange={(e) => setReminderMessage(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg p-3 text-xs outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <a
                href={`https://wa.me/${toWhatsAppDigits(reminderTarget.phone)}?text=${encodeURIComponent(reminderMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-emerald px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>

              {reminderTarget.phone ? (
                <a
                  href={`sms:${sanitizeDialPhone(reminderTarget.phone)}?body=${encodeURIComponent(reminderMessage)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-deep px-3 py-2.5 text-xs font-bold text-white hover:bg-brand-deepHover"
                >
                  <MessageSquare className="h-4 w-4" /> Send SMS
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-brand-border px-3 py-2.5 text-xs font-semibold text-brand-muted opacity-50 dark:border-brand-darkBorder"
                >
                  <MessageSquare className="h-4 w-4" /> No Phone for SMS
                </button>
              )}

              {reminderTarget.phone && (
                <a
                  href={`tel:${sanitizeDialPhone(reminderTarget.phone)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-brand-border px-3 py-2.5 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                >
                  <Phone className="h-4 w-4 text-brand-emerald" /> Call Customer
                </a>
              )}

              {reminderTarget.email && (
                <a
                  href={`mailto:${reminderTarget.email}?subject=${encodeURIComponent(`Payment Reminder from ${activeBusiness?.name || "IBKHABUDGET"}`)}&body=${encodeURIComponent(reminderMessage)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-brand-border px-3 py-2.5 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                >
                  <Mail className="h-4 w-4 text-brand-emerald" /> Email
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(reminderMessage)
                    .then(() => notify("Reminder message copied to clipboard!", "success"))
                    .catch(() => notify("Could not copy automatically.", "error"));
                }}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-brand-border px-3 py-2.5 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Message
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
