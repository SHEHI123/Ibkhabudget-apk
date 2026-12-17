"use client";

import React, { useMemo, useState } from "react";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  Receipt,
  Search,
  Trash2,
  X
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { exportExcelXlsx, exportTablePdf } from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import {
  formatDateOnly,
  formatMoney,
  minorToEditableString,
  newUuid,
  parseMajorToMinor
} from "@/lib/finance";
import {
  createExpenseRecord,
  deleteExpenseRecord,
  updateExpenseRecord
} from "@/lib/ledger-service";
import { Expense } from "@/lib/types";

export default function ExpensesPage() {
  const {
    db,
    firebaseUser,
    tenantOwnerId,
    activeOperatorName,
    currentRoleCode,
    hasPermission,
    activeBusiness,
    activeBranchId,
    branchFilterMode,
    expenses,
    expenseCategories,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [title, setTitle] = useState("");
  const [categoryName, setCategoryName] = useState("Utilities");
  const [customCategory, setCustomCategory] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [dateInput, setDateInput] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const branchScopedExpenses = useMemo(
    () =>
      branchFilterMode === "ALL" || !activeBranchId
        ? expenses
        : expenses.filter((e) => !e.branchId || e.branchId === activeBranchId),
    [expenses, branchFilterMode, activeBranchId]
  );

  const availableCategories = useMemo(() => {
    const names = new Set<string>([
      "Rent",
      "Utilities",
      "Salaries",
      "Transport",
      "Supplies",
      ...expenseCategories.map((c) => c.name),
      ...branchScopedExpenses.map((e) => e.categoryName)
    ]);
    return Array.from(names).filter(Boolean);
  }, [expenseCategories, branchScopedExpenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchScopedExpenses.filter((e) => {
      if (categoryFilter !== "ALL" && e.categoryName !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.categoryName.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
      );
    });
  }, [branchScopedExpenses, search, categoryFilter]);

  const totalMinor = useMemo(
    () => filtered.reduce((acc, e) => acc + e.amountMinor, 0),
    [filtered]
  );

  function openNew() {
    setEditing(null);
    setTitle("");
    setCategoryName(availableCategories[0] || "Utilities");
    setCustomCategory("");
    setAmountInput("");
    setPaymentMethod("CASH");
    setDateInput(new Date().toISOString().slice(0, 10));
    setDescription("");
    setModalOpen(true);
  }

  function openEdit(exp: Expense) {
    setEditing(exp);
    setTitle(exp.title);
    setCategoryName(exp.categoryName);
    setCustomCategory("");
    setAmountInput(minorToEditableString(exp.amountMinor));
    setPaymentMethod(exp.paymentMethod || "CASH");
    setDateInput(new Date(exp.transactionDate || exp.createdAt).toISOString().slice(0, 10));
    setDescription(exp.description);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSaving(true);
    try {
      const resolvedCategory =
        categoryName === "__CUSTOM__" ? customCategory.trim() || "Other" : categoryName;

      if (
        categoryName === "__CUSTOM__" &&
        resolvedCategory &&
        !expenseCategories.some((c) => c.name.toLowerCase() === resolvedCategory.toLowerCase())
      ) {
        await setDoc(doc(db, "expense_categories", newUuid()), {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          name: resolvedCategory.slice(0, 120),
          iconKey: "receipt",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      const txDate = dateInput ? new Date(dateInput).getTime() : Date.now();
      const amountMinor = parseMajorToMinor(amountInput);

      if (editing) {
        await updateExpenseRecord(db, editing, {
          title,
          categoryName: resolvedCategory,
          amountMinor,
          description,
          paymentMethod,
          transactionDate: txDate
        });
        notify("Expense updated.", "success");
      } else {
        await createExpenseRecord(db, {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          branchId: activeBranchId,
          title,
          categoryName: resolvedCategory,
          amountMinor,
          description,
          paymentMethod,
          transactionDate: txDate,
          recordedBy: activeOperatorName,
          currencyCode: currency
        });
        notify("Operating expense logged.", "success");
      }
      setModalOpen(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  if (!hasPermission("EXPENSES")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Operating Expenses Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include expense ledger access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Operating Expenses</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {filtered.length} entry(ies) • Total{" "}
            <strong className="text-red-600">{formatMoney(totalMinor, currency)}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportTablePdf({
                business: activeBusiness,
                title: "Operating Expenses Ledger",
                subtitle: `Category: ${categoryFilter} • Total ${formatMoney(totalMinor, currency)}`,
                headers: ["Date", "Title", "Category", "Method", "Amount"],
                rows: filtered.map((ex) => [
                  formatDateOnly(ex.transactionDate || ex.createdAt),
                  ex.title,
                  ex.categoryName,
                  ex.paymentMethod,
                  formatMoney(ex.amountMinor, currency)
                ]),
                rightAlignedColumns: [4]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileText className="h-3.5 w-3.5 text-red-600" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportExcelXlsx({
                fileNamePrefix: "IBKHA_Expenses",
                sheetTitle: "Expenses",
                businessName: activeBusiness?.name || "IBKHABUDGET",
                subtitle: `Operating Expenses (${currency})`,
                headers: ["Date", "Title", "Category", "Method", `Amount (${currency})`, "Notes"],
                rows: filtered.map((ex) => [
                  formatDateOnly(ex.transactionDate || ex.createdAt),
                  ex.title,
                  ex.categoryName,
                  ex.paymentMethod,
                  (ex.amountMinor / 100).toFixed(2),
                  ex.description
                ]),
                numericColumns: [4]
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
            <Plus className="h-4 w-4" /> Log Expense
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expense title, category, notes..."
            className="w-full rounded-xl border border-brand-border bg-white py-2.5 pl-9 pr-3 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          />
        </div>
        <select
          aria-label="Filter expense category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        >
          <option value="ALL">All Categories</option>
          {availableCategories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {filtered.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 text-xs text-brand-muted">
                    {formatDateOnly(ex.transactionDate || ex.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{ex.title}</p>
                    {ex.description && (
                      <p className="text-xs text-brand-muted">{ex.description}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill label={ex.categoryName} tone="neutral" />
                  </td>
                  <td className="px-4 py-3 text-xs">{ex.paymentMethod}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-red-600">
                    {formatMoney(ex.amountMinor, currency)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(ex)}
                        aria-label={`Edit ${ex.title}`}
                        className="rounded-lg border border-brand-border p-1.5 dark:border-brand-darkBorder"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!db) return;
                          try {
                            await deleteExpenseRecord(db, ex.id);
                            notify("Expense deleted.", "info");
                          } catch (err) {
                            notify(friendlyFirebaseError(err), "error");
                          }
                        }}
                        aria-label={`Delete ${ex.title}`}
                        className="rounded-lg border border-brand-border p-1.5 text-red-600 dark:border-brand-darkBorder"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-brand-muted">
                    No operating expenses logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <Receipt className="h-5 w-5 text-brand-emerald" />
                {editing ? "Edit Expense" : "Log Operating Expense"}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Expense Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Shop Generator Fuel"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Category</label>
                <select
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  {availableCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Add Custom Category</option>
                </select>
              </div>
              {categoryName === "__CUSTOM__" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold">Custom Category Name *</label>
                  <input
                    type="text"
                    required
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="e.g., Marketing"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Amount ({currency}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Date</label>
                  <input
                    type="date"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  <option value="CASH">Cash</option>
                  <option value="TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Description / Notes</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional receipt details"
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
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {saving ? "Saving..." : editing ? "Save Expense" : "Record Expense"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
