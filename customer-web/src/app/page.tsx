"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { doc, onSnapshot } from "firebase/firestore";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Layers,
  PackageCheck,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  TrendingUp,
  Users
} from "lucide-react";
import { BrandLogoMark } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { isUnlimitedQuota, resolvePlanQuotas } from "@/lib/entitlements";
import { DEFAULT_PLANS } from "@/lib/firestore-mappers";
import { formatMoney } from "@/lib/finance";
import { getFirebaseClient } from "@/lib/firebase";
import {
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageConfig,
  isValidHttpUrl,
  normalizeHomepageConfig
} from "@/lib/homepage-config";

const FEATURE_ICONS = [
  ShoppingCart,
  PackageCheck,
  CreditCard,
  BarChart3,
  FileSpreadsheet,
  Users
];

export default function HomePage() {
  const { firebaseUser, businesses, subscriptionPlans, authLoading } = useWorkspace();
  const visitSent = useRef(false);
  const [site, setSite] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);
  const [pricingCycle, setPricingCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");

  useEffect(() => {
    const paymentServer = process.env.NEXT_PUBLIC_PAYMENT_API_URL?.trim().replace(/\/+$/, "");
    if (paymentServer && !visitSent.current) {
      visitSent.current = true;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      fetch(`${paymentServer}/api/track-visit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          path: window.location.pathname,
          referrer: document.referrer || ""
        })
      })
        .catch(() => {})
        .finally(() => clearTimeout(timer));
    }
  }, []);

  useEffect(() => {
    const client = getFirebaseClient();
    let unsub: (() => void) | undefined;

    if (client.configured && client.db) {
      unsub = onSnapshot(
        doc(client.db, "public_site_config", "homepage"),
        (snap) => {
          if (snap.exists()) {
            setSite(normalizeHomepageConfig(snap.data() as Record<string, unknown>));
          }
        },
        () => {}
      );
    }

    const paymentServer = process.env.NEXT_PUBLIC_PAYMENT_API_URL?.trim().replace(/\/+$/, "");
    if (paymentServer && (!client.configured || !client.db)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      fetch(`${paymentServer}/api/public/homepage`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { config?: Record<string, unknown> } | null) => {
          if (data?.config) {
            setSite(normalizeHomepageConfig(data.config));
          }
        })
        .catch(() => {})
        .finally(() => clearTimeout(timer));
    }

    return () => {
      if (unsub) unsub();
    };
  }, []);

  const plans = subscriptionPlans.length > 0 ? subscriptionPlans : DEFAULT_PLANS;
  const workspaceHref = businesses.length > 0 ? "/app" : "/onboarding";
  const showAndroidDownload = site.appDownloadEnabled && isValidHttpUrl(site.appDownloadUrl);

  return (
    <div
      className="min-h-screen text-brand-text dark:!bg-brand-darkBg dark:text-brand-darkText"
      style={{ backgroundColor: site.pageBackgroundColor }}
    >
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-brand-border/80 bg-white/95 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <BrandLogoMark size={42} />
            <div className="min-w-0">
              <p
                className="truncate font-display text-base font-extrabold tracking-tight dark:!text-white"
                style={{ color: site.primaryColor }}
              >
                IBKHABUDGET
              </p>
              <p
                className="hidden text-[10px] font-bold uppercase tracking-widest sm:block"
                style={{ color: site.accentColor }}
              >
                {site.heroBadge}
              </p>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-brand-muted dark:text-brand-darkMuted md:flex">
            <a href="#features" className="transition hover:text-brand-deep dark:hover:text-white">
              Features
            </a>
            <a href="#sync" className="transition hover:text-brand-deep dark:hover:text-white">
              Web &amp; Android Sync
            </a>
            <a href="#pricing" className="transition hover:text-brand-deep dark:hover:text-white">
              Plans
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {showAndroidDownload && (
              <a
                href={site.appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition hover:opacity-90 sm:inline-flex"
                style={{
                  borderColor: site.accentColor,
                  color: site.primaryColor,
                  backgroundColor: `${site.accentColor}14`
                }}
              >
                <Download className="h-3.5 w-3.5" style={{ color: site.accentColor }} />
                Android App
              </a>
            )}
            {!authLoading && firebaseUser ? (
              <Link
                href={workspaceHref}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
                style={{ backgroundColor: site.primaryColor }}
              >
                Open Workspace <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-text transition hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkText sm:px-4"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 sm:px-4"
                  style={{ backgroundColor: site.accentColor }}
                >
                  Get Started <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section
          className="relative overflow-hidden text-white"
          style={{
            backgroundImage: `linear-gradient(135deg, ${site.heroFromColor}, ${site.primaryColor}, ${site.heroToColor})`
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: site.accentColor }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-teal-400/10 blur-3xl"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-24">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-emerald-100">
                <Sparkles className="h-3.5 w-3.5" style={{ color: site.accentColor }} />
                {site.heroBadge}
              </div>

              <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
                {site.heroTitlePrefix}
                <span className="mt-1 block text-emerald-200">{site.heroTitleHighlight}</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-white/90 sm:text-lg">
                {site.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                {!authLoading && firebaseUser ? (
                  <Link
                    href={workspaceHref}
                    className="inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:opacity-90"
                    style={{ backgroundColor: site.accentColor }}
                  >
                    Continue to Dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/register"
                      className="inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:opacity-90"
                      style={{ backgroundColor: site.accentColor }}
                    >
                      {site.primaryCtaLabel} <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
                    >
                      {site.secondaryCtaLabel}
                    </Link>
                  </>
                )}

                {showAndroidDownload && (
                  <a
                    href={site.appDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2.5 rounded-xl bg-white px-5 py-3.5 text-sm font-bold text-[#10241B] shadow-lg transition hover:bg-emerald-50"
                  >
                    <Download className="h-4 w-4" style={{ color: site.accentColor }} />
                    <span>{site.appDownloadLabel}</span>
                    {site.appVersionLabel && (
                      <span
                        className="rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: site.primaryColor }}
                      >
                        {site.appVersionLabel}
                      </span>
                    )}
                  </a>
                )}
              </div>

              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-xs font-medium text-white/90">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Real-time Web &amp; Android sync
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Branded PDF &amp; Excel (.xlsx) exports
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Staff roles &amp; PayVessel billing
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
                  <div className="flex items-center gap-3">
                    <BrandLogoMark size={46} />
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                        IBKHABUDGET Platform
                      </p>
                      <p className="font-display text-lg font-bold">{site.heroCardTitle}</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-bold text-emerald-200 ring-1 ring-emerald-300/30">
                    Live Sync
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  {[
                    { icon: ShoppingCart, label: "Sales & POS", val: "Split, Credit & PDF" },
                    { icon: Layers, label: "Inventory", val: "Multi-Branch Stock" },
                    { icon: TrendingUp, label: "Insights & P&L", val: "Cash Flow + Margin" },
                    { icon: Users, label: "Team Access", val: "6 Staff Role Levels" }
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.label}
                        className="rounded-2xl border border-white/10 bg-black/25 p-3.5"
                      >
                        <Icon className="h-4 w-4 text-emerald-300" />
                        <p className="mt-2 text-[11px] text-white/75">{card.label}</p>
                        <p className="mt-0.5 font-display text-sm font-bold text-white">
                          {card.val}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 rounded-2xl border border-white/15 bg-white/10 p-3.5 text-xs leading-relaxed text-white/90">
                  {site.heroCardSubtitle}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: site.accentColor }}
            >
              ONE SIMPLE PLATFORM
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight">
              Built for Everyday Merchants, Retailers &amp; Growing Teams
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {site.features.map((feat, idx) => {
              const Icon = FEATURE_ICONS[idx % FEATURE_ICONS.length];
              return (
                <div
                  key={`${feat.title}-${idx}`}
                  className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm transition hover:shadow-md dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                >
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-xl dark:!bg-brand-darkSurfaceVariant"
                    style={{
                      backgroundColor: `${site.accentColor}1A`,
                      color: site.primaryColor
                    }}
                  >
                    <Icon className="h-5 w-5" style={{ color: site.accentColor }} />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold">{feat.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Cross-Platform Sync & Android App Download Banner */}
        <section
          id="sync"
          className="border-y border-brand-border bg-white py-14 dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        >
          <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
            <div>
              <div
                className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: `${site.accentColor}1A`,
                  color: site.primaryColor
                }}
              >
                <Smartphone className="h-3.5 w-3.5" style={{ color: site.accentColor }} /> WEB + ANDROID IN REAL TIME
              </div>
              <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
                Sell on Your Phone. Reconcile From Any Browser.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                Every sale, stock adjustment, operating expense, and customer payment syncs
                automatically across Android, Chrome, Safari, and desktop browsers with zero
                manual exports required.
              </p>

              {showAndroidDownload && (
                <div
                  className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  style={{
                    borderColor: `${site.accentColor}55`,
                    backgroundColor: `${site.accentColor}0D`
                  }}
                >
                  <div className="min-w-0">
                    <span
                      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
                      style={{ backgroundColor: site.primaryColor }}
                    >
                      {site.appVersionLabel || "Android App"}
                    </span>
                    <p className="mt-2 font-display text-base font-bold text-brand-text dark:text-white">
                      Get IBKHABUDGET on Android
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                      {site.appReleaseNotes}
                    </p>
                  </div>
                  <a
                    href={site.appDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-90"
                    style={{ backgroundColor: site.accentColor }}
                  >
                    <Download className="h-4 w-4" />
                    {site.appDownloadLabel}
                  </a>
                </div>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  icon: ShieldCheck,
                  title: "Role-Protected Data",
                  sub: "Only authorized staff see their permitted modules"
                },
                {
                  icon: Receipt,
                  title: "PayVessel Powered Billing",
                  sub: "Instant virtual bank transfer upgrades for your plan"
                }
              ].map((b) => {
                const Icon = b.icon;
                return (
                  <div
                    key={b.title}
                    className="rounded-xl border border-brand-border bg-brand-bg p-4 dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    <Icon className="h-5 w-5" style={{ color: site.accentColor }} />
                    <p className="mt-2 font-display text-sm font-bold">{b.title}</p>
                    <p className="text-xs text-brand-muted dark:text-brand-darkMuted">{b.sub}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pricing Plans */}
        <section id="pricing" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="text-center">
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: site.accentColor }}
            >
              TRANSPARENT PRICING
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold">
              Start Free. Scale With Confidence.
            </h2>

            <div className="mt-5 inline-flex rounded-xl border border-brand-border bg-white p-1 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              {(["MONTHLY", "ANNUAL"] as const).map((cycleOption) => (
                <button
                  key={cycleOption}
                  type="button"
                  onClick={() => setPricingCycle(cycleOption)}
                  className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
                    pricingCycle === cycleOption
                      ? "text-white"
                      : "text-brand-muted hover:text-brand-text dark:text-brand-darkMuted"
                  }`}
                  style={
                    pricingCycle === cycleOption
                      ? { backgroundColor: site.primaryColor }
                      : undefined
                  }
                >
                  {cycleOption === "MONTHLY" ? "Monthly" : "Annual (2 Months Free)"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => {
              const priceMinor =
                pricingCycle === "ANNUAL" ? p.annualPriceMinor : p.monthlyPriceMinor;
              const quotas = resolvePlanQuotas(p.code, plans).quotas;
              return (
                <div
                  key={p.code}
                  className={`flex flex-col rounded-2xl border p-6 shadow-sm ${
                    p.code === "PROFESSIONAL"
                      ? "bg-white ring-2 dark:bg-brand-darkSurface"
                      : "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                  }`}
                  style={
                    p.code === "PROFESSIONAL"
                      ? { borderColor: site.accentColor, boxShadow: `0 0 0 2px ${site.accentColor}26` }
                      : undefined
                  }
                >
                  <p className="font-display text-lg font-bold">{p.name}</p>
                  <p
                    className="mt-2 font-mono text-2xl font-bold tabular-nums"
                    style={{ color: site.accentColor }}
                  >
                    {priceMinor === 0 ? "FREE" : formatMoney(priceMinor, "NGN")}
                    {priceMinor > 0 && (
                      <span className="text-xs font-normal text-brand-muted">
                        {" "}
                        / {pricingCycle === "ANNUAL" ? "year" : "month"}
                      </span>
                    )}
                  </p>
                  <p className="mt-3 text-sm text-brand-muted dark:text-brand-darkMuted">
                    {p.featuresSummary}
                  </p>
                  <ul className="mt-4 flex-1 space-y-1.5 border-t border-brand-border pt-3 text-xs font-medium text-brand-text dark:border-brand-darkBorder dark:text-brand-darkText">
                    <li>
                      • Products:{" "}
                      <strong>
                        {isUnlimitedQuota(quotas.maxProducts) ? "Unlimited" : quotas.maxProducts}
                      </strong>
                    </li>
                    <li>
                      • Shops / Businesses:{" "}
                      <strong>
                        {isUnlimitedQuota(quotas.maxBusinesses) || quotas.maxBusinesses >= 99
                          ? "Unlimited"
                          : quotas.maxBusinesses}
                      </strong>
                    </li>
                    <li>
                      • Branches:{" "}
                      <strong>
                        {isUnlimitedQuota(quotas.maxBranches) ? "Unlimited" : quotas.maxBranches}
                      </strong>
                    </li>
                    <li>
                      • Staff Seats:{" "}
                      <strong>
                        {isUnlimitedQuota(quotas.maxStaff) ? "Unlimited" : quotas.maxStaff}
                      </strong>
                    </li>
                    <li>
                      • Monthly Exports:{" "}
                      <strong>
                        {isUnlimitedQuota(quotas.monthlyExportLimit)
                          ? "Unlimited PDF & Excel"
                          : `${quotas.monthlyExportLimit} PDF/Excel`}
                      </strong>
                    </li>
                  </ul>
                  <Link
                    href={!authLoading && firebaseUser ? "/app/billing" : "/register"}
                    className="mt-4 inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
                    style={{ backgroundColor: site.primaryColor }}
                  >
                    {priceMinor === 0 ? "Start Free" : "Choose Plan"}
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-brand-border bg-white py-8 text-center text-xs text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkMuted">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogoMark size={28} />
          <p
            className="font-display font-bold dark:!text-emerald-300"
            style={{ color: site.primaryColor }}
          >
            IBKHABUDGET — {site.heroBadge}
          </p>
        </div>
        <p className="mt-2">
          Sales, inventory, expenses, staff roles &amp; PayVessel billing synced live across Web and
          Android.
        </p>
      </footer>
    </div>
  );
}
