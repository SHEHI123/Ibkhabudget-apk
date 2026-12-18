"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Plus, Save, ShieldAlert } from "lucide-react";
import { BusinessAvatar, StatusPill } from "@/components/BrandMark";
import { ImageUploadField } from "@/components/ImageUploadField";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatQuotaValue, isUnlimitedQuota } from "@/lib/entitlements";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateTime, minorToEditableString, parseMajorToMinor } from "@/lib/finance";
import { createBranchRecord, updateBusinessProfileAndSettings } from "@/lib/workspace-service";

export default function BusinessSettingsPage() {
  const {
    db,
    firebaseUser,
    tenantOwnerId,
    currentRoleCode,
    hasPermission,
    activeBusiness,
    businessSettings,
    branches,
    auditLogs,
    entitlements,
    notify
  } = useWorkspace();

  const maxBranchesAllowed = entitlements.limits.maxBranches;
  const branchQuotaReached =
    !isUnlimitedQuota(maxBranchesAllowed) && branches.length >= maxBranchesAllowed;

  const [name, setName] = useState(activeBusiness?.name ?? "");
  const [category, setCategory] = useState(activeBusiness?.category ?? "General");
  const [phone, setPhone] = useState(activeBusiness?.phone ?? "");
  const [email, setEmail] = useState(activeBusiness?.email ?? "");
  const [address, setAddress] = useState(activeBusiness?.address ?? "");
  const [country, setCountry] = useState(activeBusiness?.country ?? "Nigeria");
  const [currencyCode, setCurrencyCode] = useState(activeBusiness?.currencyCode ?? "NGN");
  const [logoUri, setLogoUri] = useState(activeBusiness?.logoUri ?? "");
  const [taxEnabled, setTaxEnabled] = useState(activeBusiness?.taxEnabled ?? false);
  const [taxRate, setTaxRate] = useState(String(activeBusiness?.taxRatePercent ?? 7.5));
  const [receiptFooter, setReceiptFooter] = useState(
    businessSettings?.receiptFooter ?? "Thank you for your patronage!"
  );
  const [lowStockAlert, setLowStockAlert] = useState(
    businessSettings?.lowStockAlertEnabled ?? true
  );
  const [allowNegativeStock, setAllowNegativeStock] = useState(
    businessSettings?.allowNegativeStock ?? false
  );
  const [enableWholesale, setEnableWholesale] = useState(
    businessSettings?.enableWholesalePricing ?? true
  );
  const [dailyTargetInput, setDailyTargetInput] = useState(
    minorToEditableString(businessSettings?.dailySalesTargetMinor ?? 0)
  );
  const [monthlyTargetInput, setMonthlyTargetInput] = useState(
    minorToEditableString(businessSettings?.monthlySalesTargetMinor ?? 0)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!activeBusiness) return;
    setName(activeBusiness.name ?? "");
    setCategory(activeBusiness.category ?? "General");
    setPhone(activeBusiness.phone ?? "");
    setEmail(activeBusiness.email ?? "");
    setAddress(activeBusiness.address ?? "");
    setCountry(activeBusiness.country ?? "Nigeria");
    setCurrencyCode(activeBusiness.currencyCode ?? "NGN");
    setLogoUri(activeBusiness.logoUri ?? "");
    setTaxEnabled(activeBusiness.taxEnabled ?? false);
    setTaxRate(String(activeBusiness.taxRatePercent ?? 7.5));
  }, [activeBusiness]);

  useEffect(() => {
    if (!businessSettings) return;
    setReceiptFooter(businessSettings.receiptFooter ?? "Thank you for your patronage!");
    setLowStockAlert(businessSettings.lowStockAlertEnabled ?? true);
    setAllowNegativeStock(businessSettings.allowNegativeStock ?? false);
    setEnableWholesale(businessSettings.enableWholesalePricing ?? true);
    setDailyTargetInput(minorToEditableString(businessSettings.dailySalesTargetMinor ?? 0));
    setMonthlyTargetInput(minorToEditableString(businessSettings.monthlySalesTargetMinor ?? 0));
  }, [businessSettings]);

  // New Branch form
  const [branchName, setBranchName] = useState("");
  const [branchPhone, setBranchPhone] = useState("");
  const [branchAddress, setBranchAddress] = useState("");
  const [addingBranch, setAddingBranch] = useState(false);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !activeBusiness) return;
    setSaving(true);
    try {
      await updateBusinessProfileAndSettings(db, activeBusiness, businessSettings, {
        name,
        category,
        phone,
        email,
        address,
        country,
        currencyCode,
        taxEnabled,
        taxRatePercent: Number(taxRate) || 0,
        logoUri,
        receiptFooter,
        lowStockAlertEnabled: lowStockAlert,
        allowNegativeStock,
        enableWholesalePricing: enableWholesale,
        dailySalesTargetMinor: parseMajorToMinor(dailyTargetInput),
        monthlySalesTargetMinor: parseMajorToMinor(monthlyTargetInput)
      });
      notify("Business profile and POS settings updated.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setAddingBranch(true);
    try {
      await createBranchRecord(db, {
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        name: branchName,
        address: branchAddress,
        phone: branchPhone,
        maxBranchesAllowed,
        currentBranchCount: branches.length,
        planCode: entitlements.effectivePlanCode
      });
      setBranchName("");
      setBranchPhone("");
      setBranchAddress("");
      notify("New branch created.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setAddingBranch(false);
    }
  }

  if (!hasPermission("SETTINGS")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Business Settings Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include workspace settings access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Business Settings & Branches</h1>
        <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
          Receipt branding, tax settings, POS stock controls, branches, and recent audit trail
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        >
          <div className="flex items-center gap-3 border-b border-brand-border pb-4 dark:border-brand-darkBorder">
            <BusinessAvatar
              logoUri={logoUri || activeBusiness?.logoUri}
              name={name || activeBusiness?.name || "IB"}
              sizeClass="h-12 w-12"
            />
            <div>
              <h2 className="font-display text-base font-bold">Business Profile & Receipts</h2>
              <p className="text-xs text-brand-muted">
                Logo, address, and footer appear on digital & PDF sales receipts
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Business Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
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
              <label className="mb-1 block text-xs font-semibold">Business Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Currency</label>
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              >
                {["NGN", "USD", "GHS", "KES", "GBP", "EUR", "XOF", "ZAR"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <ImageUploadField
                label="Business Logo"
                value={logoUri}
                onChange={setLogoUri}
                previewName={name || activeBusiness?.name || "IB"}
                variant="business"
                helperText="Logo syncs via Firebase to headers, digital receipts, PDFs, and your Android app."
                onError={(msg) => notify(msg, "error")}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Receipt Footer Note</label>
              <input
                type="text"
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Daily Sales Target ({currencyCode})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0 (disabled)"
                value={dailyTargetInput}
                onChange={(e) => setDailyTargetInput(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Monthly Sales Target ({currencyCode})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0 (disabled)"
                value={monthlyTargetInput}
                onChange={(e) => setMonthlyTargetInput(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
          </div>

          <div className="mt-4 space-y-2.5 rounded-xl bg-brand-bg p-4 text-xs dark:bg-brand-darkBg">
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">Enable VAT / Sales Tax</span>
              <input
                type="checkbox"
                checked={taxEnabled}
                onChange={(e) => setTaxEnabled(e.target.checked)}
                className="h-4 w-4 accent-brand-emerald"
              />
            </label>
            {taxEnabled && (
              <div className="flex items-center justify-between gap-2">
                <span>Tax Rate (%)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-24 rounded-lg border border-brand-border bg-white px-2 py-1 text-right outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                />
              </div>
            )}
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">Low Stock Notifications</span>
              <input
                type="checkbox"
                checked={lowStockAlert}
                onChange={(e) => setLowStockAlert(e.target.checked)}
                className="h-4 w-4 accent-brand-emerald"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">Allow Wholesale Pricing Toggle in POS</span>
              <input
                type="checkbox"
                checked={enableWholesale}
                onChange={(e) => setEnableWholesale(e.target.checked)}
                className="h-4 w-4 accent-brand-emerald"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">Allow Negative Stock Sales</span>
              <input
                type="checkbox"
                checked={allowNegativeStock}
                onChange={(e) => setAllowNegativeStock(e.target.checked)}
                className="h-4 w-4 accent-brand-emerald"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Settings"}
          </button>
        </form>

        <div className="space-y-6">
          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <Building2 className="h-4 w-4 text-brand-emerald" /> Store Branches ({branches.length}
                {isUnlimitedQuota(maxBranchesAllowed) ? "" : ` / ${maxBranchesAllowed}`})
              </h2>
              <StatusPill
                label={`${entitlements.effectivePlanCode}: ${formatQuotaValue(maxBranchesAllowed)}`}
                tone={branchQuotaReached ? "warning" : "neutral"}
              />
            </div>
            <div className="mt-3 space-y-2">
              {branches.map((br) => (
                <div
                  key={br.id}
                  className="flex items-center justify-between rounded-xl border border-brand-border p-3 text-xs dark:border-brand-darkBorder"
                >
                  <div>
                    <p className="font-bold">{br.name}</p>
                    <p className="text-brand-muted">
                      {br.phone || "No phone"} • {br.address || "No address"}
                    </p>
                  </div>
                  {br.defaultBranch && <StatusPill label="MAIN" tone="success" />}
                </div>
              ))}
            </div>
            {branchQuotaReached ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                <span>
                  Branch limit ({maxBranchesAllowed}) reached on{" "}
                  <strong>{entitlements.effectivePlanCode}</strong> plan.
                </span>
                <Link
                  href="/app/billing"
                  className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white"
                >
                  Upgrade Plan
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreateBranch} className="mt-4 space-y-2 border-t border-brand-border pt-4 dark:border-brand-darkBorder">
                <p className="text-xs font-bold">Add Another Branch</p>
                <input
                  type="text"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="Branch name"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={branchPhone}
                    onChange={(e) => setBranchPhone(e.target.value)}
                    placeholder="Phone"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                  <input
                    type="text"
                    value={branchAddress}
                    onChange={(e) => setBranchAddress(e.target.value)}
                    placeholder="Address"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addingBranch}
                  className="inline-flex items-center gap-1 rounded-xl bg-brand-deep px-4 py-2 text-xs font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Branch
                </button>
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <ShieldAlert className="h-4 w-4 text-brand-emerald" /> Recent Audit Trail
            </h2>
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto text-xs">
              {auditLogs.slice(0, 20).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-brand-border p-2.5 dark:border-brand-darkBorder"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-brand-deep dark:text-brand-emeraldLight">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-brand-muted">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-brand-muted">{log.details}</p>
                  <p className="text-[11px] text-brand-muted">By {log.actorName}</p>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-brand-muted">No audit events recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
