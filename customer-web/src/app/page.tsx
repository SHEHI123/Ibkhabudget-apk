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
  Menu,
  PackageCheck,
  ShoppingCart,
  Sparkles,
  Users,
  X
} from "lucide-react";
import { BrandLogoMark } from "@/components/BrandMark";
import {
  CAPABILITY_LABELS,
  FaqSection,
  HeroInteractiveCard,
  PlanComparisonTable,
  RolesAndSyncSection,
  WorkflowExplorerSection
} from "@/components/LandingShowcase";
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const navItems = [
    { href: "#workflows", label: "Workflows" },
    { href: "#features", label: "Features" },
    { href: "#roles", label: "Staff Roles" },
    { href: "#pricing", label: "Plans" },
    { href: "#faq", label: "FAQ" }
  ];

  return (
    <div
      className="min-h-screen text-brand-text dark:!bg-brand-darkBg dark:text-brand-darkText overflow-x-hidden"
      style={{ backgroundColor: site.pageBackgroundColor }}
    >
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-brand-border/80 bg-white/95 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <BrandLogoMark size={42} />
            <div className="min-w-0">
              <p
                className="font-display text-xs sm:text-base font-extrabold tracking-tight dark:!text-white whitespace-nowrap"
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

          <nav className="hidden items-center gap-6 text-sm font-semibold text-brand-muted dark:text-brand-darkMuted lg:flex">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="transition hover:text-brand-deep dark:hover:text-white"
              >
                {item.label}
              </a>
            ))}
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
                  className="hidden rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-text transition hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkText sm:inline-flex sm:px-4"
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

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand-border text-brand-text dark:border-brand-darkBorder dark:text-white lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-brand-border bg-white px-4 py-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface lg:hidden">
            <nav className="flex flex-col gap-2 text-sm font-semibold">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 text-brand-text hover:bg-brand-bg dark:text-brand-darkText dark:hover:bg-brand-darkBg"
                >
                  {item.label}
                </a>
              ))}
              {!authLoading && !firebaseUser && (
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-1 rounded-xl border border-brand-border px-3 py-2 text-center dark:border-brand-darkBorder"
                >
                  Sign In
                </Link>
              )}
              {showAndroidDownload && (
                <a
                  href={site.appDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold text-white"
                  style={{ backgroundColor: site.primaryColor }}
                >
                  <Download className="h-4 w-4" />
                  {site.appDownloadLabel}
                </a>
              )}
            </nav>
          </div>
        )}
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
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-20 blur-3xl"
            style={{ backgroundColor: site.accentColor }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-teal-400/10 blur-3xl"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-emerald-100">
                <Sparkles className="h-3.5 w-3.5" style={{ color: site.accentColor }} />
                {site.heroBadge}
              </div>

              <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
                {site.heroTitlePrefix}
                <span className="mt-1 block text-emerald-200">{site.heroTitleHighlight}</span>
              </h1>

              <p className="mt-5 max-w-2xl text-sm sm:text-base lg:text-lg leading-relaxed text-white/90 break-words w-full">
                {site.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                {!authLoading && firebaseUser ? (
                  <Link
                    href={workspaceHref}
                    className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:opacity-90 w-full sm:w-auto text-center"
                    style={{ backgroundColor: site.accentColor }}
                  >
                    Continue to Dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/register"
                      className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:opacity-90 w-full sm:w-auto text-center"
                      style={{ backgroundColor: site.accentColor }}
                    >
                      {site.primaryCtaLabel} <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 w-full sm:w-auto text-center"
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
                    className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-3.5 text-sm font-bold text-[#10241B] shadow-lg transition hover:bg-emerald-50 w-full sm:w-auto text-center"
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
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Proforma Quotes &amp; Wholesale POS
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Cash Drawer Z-Reports &amp; Auto-Reorder
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Multi-Branch Transfers &amp; Excel Packs
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <HeroInteractiveCard site={site} />
            </div>
          </div>
        </section>

        {/* Quick Capabilities Highlight Strip */}
        <section className="border-b border-brand-border bg-white/90 py-5 dark:border-brand-darkBorder dark:bg-brand-darkSurface/90">
          <div className="mx-auto grid max-w-7xl grid-cols-1 sm:grid-cols-2 gap-4 px-4 sm:px-6 lg:grid-cols-4">
            {[
              { value: "Up to 10 Shops", label: "Run independent brands under one login" },
              { value: "4 Intelligence Tiers", label: "Core P&L, Debt Aging, Margins & Branch BI" },
              { value: "6 Staff Roles + PIN", label: "Branch isolation & counter PIN handover" },
              { value: "5-Day Grace Shield", label: "Safe renewal buffer with zero deleted data" }
            ].map((stat) => (
              <div key={stat.value} className="rounded-xl px-2 py-1">
                <p
                  className="font-display text-sm font-extrabold sm:text-base"
                  style={{ color: site.primaryColor }}
                >
                  <span className="dark:text-emerald-300">{stat.value}</span>
                </p>
                <p className="mt-0.5 text-xs text-brand-muted dark:text-brand-darkMuted">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Workflows Explorer */}
        <WorkflowExplorerSection site={site} />

        {/* CMS Feature Grid */}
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

        {/* 6 Staff Roles + Web & Android Real-Time Sync */}
        <RolesAndSyncSection site={site} showAndroidDownload={showAndroidDownload} />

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
            <p className="mx-auto mt-2 max-w-xl text-sm text-brand-muted dark:text-brand-darkMuted">
              Every plan unlocks real-time Web &amp; Android sync, PayVessel virtual transfers, and
              accurate profit &amp; stock tracking.
            </p>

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
              const { quotas, capabilities } = resolvePlanQuotas(p.code, plans);
              const activeCapabilities = CAPABILITY_LABELS.filter((c) => capabilities[c.key]);
              const isPopular = p.code === "PROFESSIONAL";

              return (
                <div
                  key={p.code}
                  className={`relative flex flex-col rounded-2xl border p-6 shadow-sm ${
                    isPopular
                      ? "bg-white ring-2 dark:bg-brand-darkSurface"
                      : "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                  }`}
                  style={
                    isPopular
                      ? {
                          borderColor: site.accentColor,
                          boxShadow: `0 0 0 2px ${site.accentColor}26`
                        }
                      : undefined
                  }
                >
                  {isPopular && (
                    <span
                      className="absolute -top-3 right-5 rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm"
                      style={{ backgroundColor: site.accentColor }}
                    >
                      Most Popular
                    </span>
                  )}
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
                  <p className="mt-3 text-xs leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                    {p.featuresSummary}
                  </p>

                  <ul className="mt-4 space-y-1.5 border-t border-brand-border pt-3 text-xs font-medium text-brand-text dark:border-brand-darkBorder dark:text-brand-darkText">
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

                  <div className="mt-4 flex-1 border-t border-brand-border pt-3 dark:border-brand-darkBorder">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-brand-muted dark:text-brand-darkMuted">
                      Included Modules
                    </p>
                    {activeCapabilities.length === 0 ? (
                      <p className="mt-2 text-xs text-brand-muted dark:text-brand-darkMuted">
                        Core POS, receipts, stock tracking, customer debts, expenses &amp; P&amp;L.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {activeCapabilities.map((cap) => (
                          <li key={cap.key} className="flex items-start gap-1.5 text-xs">
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              style={{ color: site.accentColor }}
                            />
                            <span>{cap.shortLabel}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <Link
                    href={!authLoading && firebaseUser ? "/app/billing" : "/register"}
                    className="mt-5 inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
                    style={{ backgroundColor: isPopular ? site.accentColor : site.primaryColor }}
                  >
                    {priceMinor === 0 ? "Start Free" : "Choose Plan"}
                  </Link>
                </div>
              );
            })}
          </div>

          <PlanComparisonTable site={site} plans={plans} />
        </section>

        {/* FAQ */}
        <FaqSection site={site} />

        {/* Bottom Conversion Banner */}
        <section
          className="py-14 text-white"
          style={{
            backgroundImage: `linear-gradient(135deg, ${site.heroFromColor}, ${site.primaryColor})`
          }}
        >
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 px-4 text-center sm:px-6 md:flex-row md:text-left">
            <div>
              <h2 className="font-display text-2xl font-bold sm:text-3xl">
                Ready to Take Complete Control of Your Sales &amp; Stock?
              </h2>
              <p className="mt-2 text-sm text-white/85">
                Start free in under 60 seconds and upgrade anytime as your shops and branches grow.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-center gap-3">
              <Link
                href={!authLoading && firebaseUser ? workspaceHref : "/register"}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-lg transition hover:opacity-90"
                style={{ backgroundColor: site.accentColor }}
              >
                {!authLoading && firebaseUser ? "Open Workspace" : site.primaryCtaLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
              {showAndroidDownload && (
                <a
                  href={site.appDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#10241B] shadow-lg transition hover:bg-emerald-50"
                >
                  <Download className="h-4 w-4" style={{ color: site.accentColor }} />
                  Android APK
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-brand-border bg-white py-10 text-xs text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkMuted">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandLogoMark size={30} />
            <div>
              <p
                className="font-display font-bold dark:!text-emerald-300"
                style={{ color: site.primaryColor }}
              >
                IBKHABUDGET — {site.heroBadge}
              </p>
              <p className="mt-0.5">
                Sales, quotes, inventory, shifts, staff roles &amp; PayVessel billing synced live.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-semibold">
            {navItems.map((item) => (
              <a key={item.href} href={item.href} className="hover:text-brand-deep dark:hover:text-white">
                {item.label}
              </a>
            ))}
            <Link href="/login" className="hover:text-brand-deep dark:hover:text-white">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
