"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import { BrandLogoMark, BusinessAvatar, StatusPill } from "@/components/BrandMark";
import { ImageUploadField } from "@/components/ImageUploadField";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { registerBusinessWithDefaults } from "@/lib/workspace-service";

const CURRENCIES = ["NGN", "USD", "GHS", "KES", "GBP", "EUR", "XOF", "ZAR"];

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAddingNew = searchParams.get("new") === "1";
  const {
    db,
    authLoading,
    businessesLoaded,
    firebaseUser,
    userProfile,
    businesses,
    staffGrants,
    entitlements,
    setActiveBusinessId,
    refreshStaffClaims,
    notify,
    logout
  } = useWorkspace();

  const [name, setName] = useState("");
  const [category, setCategory] = useState("Retail & Supermarket");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [country, setCountry] = useState("Nigeria");
  const [currencyCode, setCurrencyCode] = useState("NGN");
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRatePercent, setTaxRatePercent] = useState("7.5");
  const [logoUri, setLogoUri] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingInvites, setCheckingInvites] = useState(false);

  useEffect(() => {
    if (!authLoading && !firebaseUser) {
      router.replace("/login");
    }
  }, [authLoading, firebaseUser, router]);

  useEffect(() => {
    if (!authLoading && firebaseUser && businessesLoaded && businesses.length > 0 && !isAddingNew) {
      router.replace("/app");
    }
  }, [authLoading, firebaseUser, businessesLoaded, businesses.length, isAddingNew, router]);

  useEffect(() => {
    if (firebaseUser?.email && !email) setEmail(firebaseUser.email);
  }, [firebaseUser, email]);

  const currentPlanCode = entitlements.effectivePlanCode;
  const maxBusinesses = entitlements.limits.maxBusinesses;
  const ownedCount = firebaseUser
    ? businesses.filter((b) => b.ownerUserId === firebaseUser.uid).length
    : 0;

  async function handleCheckInvites() {
    setCheckingInvites(true);
    try {
      const claimed = await refreshStaffClaims();
      if (claimed > 0) {
        router.replace("/app");
      } else {
        notify(
          "No pending staff invites matched your verified email. Ask your business owner to add your exact email under Staff & Roles.",
          "info"
        );
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setCheckingInvites(false);
    }
  }

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser) return;
    setBusy(true);
    try {
      const { businessId } = await registerBusinessWithDefaults(db, {
        ownerUserId: firebaseUser.uid,
        ownerName: userProfile?.fullName || firebaseUser.displayName || "Owner",
        ownerEmail: firebaseUser.email || email,
        name,
        category,
        phone,
        email,
        address,
        country,
        currencyCode,
        taxEnabled,
        taxRatePercent: Number(taxRatePercent) || 0,
        logoUri,
        maxBusinessesAllowed: maxBusinesses,
        currentBusinessCount: ownedCount
      });
      setActiveBusinessId(businessId);
      notify("Business registered and synced to Firebase!", "success");
      router.replace("/app");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  if (authLoading || !firebaseUser || !businessesLoaded || (businesses.length > 0 && !isAddingNew)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-bg px-4 dark:bg-brand-darkBg">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandLogoMark size={48} />
          <div className="flex items-center gap-2 text-sm font-semibold text-brand-deep dark:text-white">
            <Loader2 className="h-4 w-4 animate-spin text-brand-emerald" />
            Checking your workspace &amp; team invitations...
          </div>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            You will be taken straight to your dashboard automatically.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-bg px-4 py-10 dark:bg-brand-darkBg">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogoMark size={40} />
            <div>
              <h1 className="font-display text-xl font-bold">Business Workspace Setup</h1>
              <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                Signed in as {firebaseUser?.email} • Plan: {currentPlanCode}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={checkingInvites}
              onClick={() => void handleCheckInvites()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-emerald/40 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-brand-deep hover:bg-emerald-100 disabled:opacity-60 dark:bg-emerald-950/30 dark:text-emerald-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingInvites ? "animate-spin" : ""}`} />
              Check Staff Invites
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>

        {businesses.length > 0 && (
          <div className="mb-8 rounded-2xl border border-brand-border bg-white p-6 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <h2 className="font-display text-lg font-bold">Select Existing Business</h2>
            <p className="mt-1 text-xs text-brand-muted dark:text-brand-darkMuted">
              Synced from your IBKHABUDGET cloud account (owned shops & team memberships)
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {businesses.map((b) => {
                const isOwner = firebaseUser?.uid === b.ownerUserId;
                const grant = staffGrants.find((g) => g.businessId === b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setActiveBusinessId(b.id);
                      router.push("/app");
                    }}
                    className="flex items-center gap-3 rounded-xl border border-brand-border bg-brand-bg p-3.5 text-left hover:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    <BusinessAvatar logoUri={b.logoUri} name={b.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold">{b.name}</p>
                      <p className="truncate text-xs text-brand-muted dark:text-brand-darkMuted">
                        {b.category} • {b.currencyCode}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <StatusPill
                          label={isOwner ? "OWNER" : grant?.roleCode ?? "STAFF"}
                          tone={isOwner ? "success" : "neutral"}
                        />
                      </div>
                    </div>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-emerald" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {businesses.length === 0 && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-emerald" />
            <div>
              <p className="font-bold">Joining as a Staff Member?</p>
              <p className="mt-0.5">
                If your business owner invited <strong>{firebaseUser?.email}</strong>, make sure
                your email is verified (Google Sign-In auto-verifies) and tap{" "}
                <strong>Check Staff Invites</strong> above — no need to register a new shop.
              </p>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-brand-emerald" />
            <h2 className="font-display text-lg font-bold">Register a New Business</h2>
          </div>

          <form onSubmit={handleCreateBusiness} className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Business Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Al-Amin Ventures Ltd"
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Business Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Currency</label>
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Phone Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 800 000 0000"
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Business Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop address displayed on receipts"
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div className="sm:col-span-2">
              <ImageUploadField
                label="Business Logo (optional)"
                value={logoUri}
                onChange={setLogoUri}
                previewName={name || "IB"}
                variant="business"
                helperText="Logo is saved in Firebase and shared across Web, Android, and receipts."
                onError={(msg) => notify(msg, "error")}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-brand-border px-3.5 py-2.5 dark:border-brand-darkBorder">
              <span className="text-xs font-semibold">Enable Default Sales Tax / VAT</span>
              <input
                type="checkbox"
                checked={taxEnabled}
                onChange={(e) => setTaxEnabled(e.target.checked)}
                className="h-4 w-4 accent-brand-emerald"
              />
            </div>
            {taxEnabled && (
              <div>
                <label className="mb-1 block text-xs font-semibold">VAT / Tax Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={taxRatePercent}
                  onChange={(e) => setTaxRatePercent(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
            )}
            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-deep px-4 py-3 text-sm font-semibold text-white hover:bg-brand-deepHover disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Register & Launch Business Workspace
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-brand-bg px-4 dark:bg-brand-darkBg">
          <div className="flex flex-col items-center gap-3 text-center">
            <BrandLogoMark size={48} />
            <div className="flex items-center gap-2 text-sm font-semibold text-brand-deep dark:text-white">
              <Loader2 className="h-4 w-4 animate-spin text-brand-emerald" />
              Loading workspace setup...
            </div>
          </div>
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
