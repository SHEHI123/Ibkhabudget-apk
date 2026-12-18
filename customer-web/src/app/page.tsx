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
      className="min-h-screen w-full text-brand-text dark:!bg-brand-darkBg dark:text-brand-darkText"
      style={{ backgroundColor: site.pageBackgroundColor }}
    >
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-brand-border/80 bg-white/95 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/95">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6 sm:py-3.5">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="shrink-0">
              <BrandLogoMark size={38} />
            </div>
            <div className="min-w-0">
              <p
                className="truncate font-display text-sm font-extrabold tracking-tight dark:!text-white sm:text-base"
                style={{ color: site.primaryColor }}
              >
                IBKHABUDGET
              </p>
              <p
                className="hidden truncate text-[10px] font-bold uppercase tracking-widest md:block"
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
                className="whitespace-nowrap transition hover:text-brand-deep dark:hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {showAndroidDownload && (
              <a
                href={site.appDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition hover:opacity-90 md:inline-flex"
                style={{
                  borderColor: site.accentColor,
                  color: site.primaryColor,
                  backgroundColor: `${site.accentColor}14`
                }}
              >
                <Download className="h-3.5 w-3.5 shrink-0" style={{ color: site.accentColor }} />
                <span>Android App</span>
              </a>
            )}
            {!authLoading && firebaseUser ? (
              <Link
                href={workspaceHref}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 sm:px-4 sm:py-2.5 sm:text-sm"
                style={{ backgroundColor: site.primaryColor }}
              >
                Open App <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden whitespace-nowrap rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm font-semibold text-brand-text transition hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkText sm:inline-flex sm:px-4"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 sm:px-4 sm:text-sm"
                  style={{ backgroundColor: site.accentColor }}
                >
                  Get Started <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-border text-brand-text dark:border-brand-darkBorder dark:text-white lg:hidden"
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

          <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:gap-10 lg:py-20">
            <div className="min-w-0 lg:col-span-7">
              <div className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-100 sm:px-4 sm:text-xs sm:tracking-widest">
                <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: site.accentColor }} />
                <span className="break-words">{site.heroBadge}</span>
              </div>

              <h1 className="mt-5 break-words font-display text-[clamp(1.9rem,6.5vw,3.6rem)] font-extrabold leading-[1.1] tracking-tight">
                {site.heroTitlePrefix}
                <span className="mt-1 block text-emerald-200">{site.heroTitleHighlight}</span>
              </h1>

              <p className="mt-4 max-w-xl break-words text-sm leading-relaxed text-white/90 sm:mt-5 sm:text-base lg:text-lg">
                {site.heroSubtitle}
              </p>

              <div className="mt-6 flex flex-col items-stretch gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center">
                {!authLoading && firebaseUser ? (
                  <Link
                    href={workspaceHref}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-center text-sm font-bold text-white shadow-lg transition hover:opacity-90 sm:w-auto sm:px-6"
                    style={{ backgroundColor: site.accentColor }}
                  >
                    Open Dashboard <ArrowRight className="h-4 w-4 shrink-0" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/register"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-center text-sm font-bold text-white shadow-lg transition hover:opacity-90 sm:w-auto sm:px-6"
                      style={{ backgroundColor: site.accentColor }}
                    >
                      <span>{site.primaryCtaLabel}</span>
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-3.5 text-center text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 sm:w-auto sm:px-6"
                    >
                      <span>{site.secondaryCtaLabel}</span>
                    </Link>
                  </>
                )}

                {showAndroidDownload && (
                  <a
                    href={site.appDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full flex-wrap items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-center text-sm font-bold text-[#10241B] shadow-lg transition hover:bg-emerald-50 sm:w-auto sm:px-5 sm:py-3.5"
                  >
                    <Download className="h-4 w-4 shrink-0" style={{ color: site.accentColor }} />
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

              <div className="mt-6 grid grid-cols-1 gap-2 text-xs font-medium text-white/90 sm:mt-8 sm:flex sm:flex-wrap sm:gap-x-6 sm:gap-y-2.5">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" /> POS &amp; Proforma Quotes
                </span>
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" /> Sales Targets &amp; Stock Counts
                </span>
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" /> Multi-Branch &amp; Excel Packs
                </span>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-5">
              <HeroInteractiveCard site={site} />
            </div>
          </div>
        </section>

        {/* Quick Capabilities Highlight Strip */}
        <section className="border-b border-brand-border bg-white/90 py-5 dark:border-brand-darkBorder dark:bg-brand-darkSurface/90">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:gap-4 sm:px-6 lg:grid-cols-4">
            {[
              { value: "Up to 10 Shops", label: "Run multiple brands in one login" },
              { value: "Daily Profit Goals", label: "Live sales targets & margin tracking" },
              { value: "6 Staff Roles + PIN", label: "Branch isolation & quick cashier PIN" },
              { value: "5-Day Grace Shield", label: "Zero data loss after plan expiry" }
            ].map((stat) => (
              <div key={stat.value} className="min-w-0 rounded-xl px-2 py-1">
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
        <section id="features" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: site.accentColor }}
            >
              EVERYTHING YOU NEED
            </p>
            <h2 className="mt-2 font-display text-[clamp(1.5rem,4vw,2rem)] font-bold tracking-tight">
              Simple Tools for Daily Retail &amp; Growing Teams
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {site.features.map((feat, idx) => {
              const Icon = FEATURE_ICONS[idx % FEATURE_ICONS.length];
              return (
                <div
                  key={`${feat.title}-${idx}`}
                  className="min-w-0 rounded-2xl border border-brand-border bg-white p-5 shadow-sm transition hover:shadow-md dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:p-6"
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
                  <p className="mt-1.5 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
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
        <section id="pricing" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="text-center">
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: site.accentColor }}
            >
              SIMPLE PRICING
            </p>
            <h2 className="mt-2 font-display text-[clamp(1.5rem,4vw,2rem)] font-bold">
              Start Free. Upgrade Anytime.
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-brand-muted dark:text-brand-darkMuted">
              Real-time Web &amp; Android sync with instant PayVessel bank transfer or card billing.
            </p>

            <div className="mt-5 inline-flex max-w-full flex-wrap justify-center rounded-xl border border-brand-border bg-white p-1 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              {(["MONTHLY", "ANNUAL"] as const).map((cycleOption) => (
                <button
                  key={cycleOption}
                  type="button"
                  onClick={() => setPricingCycle(cycleOption)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-bold transition sm:px-4 ${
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

          <div className="mt-8 grid grid-cols-1 gap-5 sm:mt-10 sm:grid-cols-2 xl:grid-cols-4">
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
          className="py-12 text-white sm:py-14"
          style={{
            backgroundImage: `linear-gradient(135deg, ${site.heroFromColor}, ${site.primaryColor})`
          }}
        >
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 px-4 text-center sm:px-6 md:flex-row md:text-left">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold sm:text-3xl">
                Take Control of Your Sales &amp; Stock Today
              </h2>
              <p className="mt-2 text-sm text-white/85">
                Start free in 60 seconds and upgrade anytime as you grow.
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href={!authLoading && firebaseUser ? workspaceHref : "/register"}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-lg transition hover:opacity-90 sm:w-auto"
                style={{ backgroundColor: site.accentColor }}
              >
                {!authLoading && firebaseUser ? "Open Workspace" : site.primaryCtaLabel}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              {showAndroidDownload && (
                <a
                  href={site.appDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#10241B] shadow-lg transition hover:bg-emerald-50 sm:w-auto"
                >
                  <Download className="h-4 w-4 shrink-0" style={{ color: site.accentColor }} />
                  <span>Android APK</span>
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-brand-border bg-white py-8 text-xs text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkMuted sm:py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-center sm:flex-row sm:px-6 sm:text-left">
          <div className="flex flex-col items-center gap-2.5 sm:flex-row">
            <BrandLogoMark size={30} />
            <div className="min-w-0">
              <p
                className="font-display font-bold dark:!text-emerald-300"
                style={{ color: site.primaryColor }}
              >
                IBKHABUDGET — {site.heroBadge}
              </p>
              <p className="mt-0.5">
                Sales, stock counts, shifts, and PayVessel billing synced live.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-semibold">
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
