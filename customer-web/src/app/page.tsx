"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  CreditCard,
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
import { DEFAULT_PLANS } from "@/lib/firestore-mappers";
import { formatMoney } from "@/lib/finance";

export default function HomePage() {
  const { firebaseUser, businesses, subscriptionPlans, authLoading } = useWorkspace();
  const visitSent = useRef(false);

  useEffect(() => {
    const paymentServer = process.env.NEXT_PUBLIC_PAYMENT_API_URL?.trim().replace(/\/+$/, "");
    if (!paymentServer || visitSent.current) return;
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
    return () => clearTimeout(timer);
  }, []);

  const plans = subscriptionPlans.length > 0 ? subscriptionPlans : DEFAULT_PLANS;
  const workspaceHref = businesses.length > 0 ? "/app" : "/onboarding";

  return (
    <div className="min-h-screen bg-brand-bg text-brand-text dark:bg-brand-darkBg dark:text-brand-darkText">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-brand-border/80 bg-white/95 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <BrandLogoMark size={42} />
            <div className="min-w-0">
              <p className="truncate font-display text-base font-extrabold tracking-tight text-brand-deep dark:text-white">
                IBKHABUDGET
              </p>
              <p className="hidden text-[10px] font-bold uppercase tracking-widest text-brand-emerald sm:block">
                BUSINESS MANAGEMENT, MADE SIMPLE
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
            {!authLoading && firebaseUser ? (
              <Link
                href={workspaceHref}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-deep px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-deepHover"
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 sm:px-4"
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
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0A281D] via-[#123C2D] to-[#0E3124] text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-400/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-teal-400/10 blur-3xl"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-24">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-emerald-300/25 bg-white/10 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-emerald-200">
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                BUSINESS MANAGEMENT, MADE SIMPLE
              </div>

              <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
                Run your business.
                <span className="mt-1 block text-emerald-300">Own your growth.</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-emerald-50/90 sm:text-lg">
                IBKHABUDGET brings sales, inventory, expenses and business insights together in one
                simple platform — so you can make confident decisions every day.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                {!authLoading && firebaseUser ? (
                  <Link
                    href={workspaceHref}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-emerald-500"
                  >
                    Continue to Dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/register"
                      className="inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-emerald-500"
                    >
                      Start Free Account <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
                    >
                      Sign In With Google or Email
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-xs font-medium text-emerald-100/90">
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
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                        IBKHABUDGET Platform
                      </p>
                      <p className="font-display text-lg font-bold">Unified Control Center</p>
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
                        <p className="mt-2 text-[11px] text-emerald-200/80">{card.label}</p>
                        <p className="mt-0.5 font-display text-sm font-bold text-white">
                          {card.val}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/15 p-3.5 text-xs leading-relaxed text-emerald-50">
                  One account across phone and laptop — sell on the Android POS in-store and track
                  stock, expenses, and profits live from any browser.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-brand-emerald">
              ONE SIMPLE PLATFORM
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight">
              Built for Everyday Merchants, Retailers &amp; Growing Teams
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: ShoppingCart,
                title: "Fast POS & Branded Receipts",
                desc: "Ring up Cash, Transfer, Card, Split, or Credit sales in seconds. Print or share clean WhatsApp and PDF receipts with your business logo."
              },
              {
                icon: PackageCheck,
                title: "Live Inventory & Expiry Alerts",
                desc: "Track purchase cost, retail and wholesale prices, low-stock alerts, branch transfers, and full stock movement history."
              },
              {
                icon: CreditCard,
                title: "Customer Debts & Suppliers",
                desc: "Record credit invoices, partial debt repayments, vendor bills, and itemized customer account statements without losing a naira."
              },
              {
                icon: BarChart3,
                title: "Confident Financial Decisions",
                desc: "Compare gross profit, operating expenses, net profit, and actual cash flow side by side for any date range."
              },
              {
                icon: FileSpreadsheet,
                title: "PDF & Excel (.xlsx) Ready",
                desc: "Export clean formatted PDF reports and native Excel workbooks for partners, banks, and tax records."
              },
              {
                icon: Users,
                title: "Staff Invites & Role Permissions",
                desc: "Invite Cashiers, Inventory Managers, Accountants, Managers, or Admins by email or switch shifts with 4-digit Operator PINs."
              }
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm transition hover:border-brand-emerald/50 dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-emeraldContainer text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight">
                    <Icon className="h-5 w-5" />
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

        {/* Cross-Platform Sync Banner */}
        <section
          id="sync"
          className="border-y border-brand-border bg-white py-14 dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        >
          <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-brand-emeraldContainer px-3 py-1 text-xs font-semibold text-brand-deep">
                <Smartphone className="h-3.5 w-3.5" /> WEB + ANDROID IN REAL TIME
              </div>
              <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
                Sell on Your Phone. Reconcile From Any Browser.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                Every sale, stock adjustment, operating expense, and customer payment syncs
                automatically across Android, Chrome, Safari, and desktop browsers with zero
                manual exports required.
              </p>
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
                    <Icon className="h-5 w-5 text-brand-emerald" />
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
            <p className="text-xs font-bold uppercase tracking-widest text-brand-emerald">
              TRANSPARENT PRICING
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold">
              Start Free. Scale With Confidence.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => (
              <div
                key={p.code}
                className={`flex flex-col rounded-2xl border p-6 shadow-sm ${
                  p.code === "PROFESSIONAL"
                    ? "border-brand-emerald bg-white ring-2 ring-brand-emerald/20 dark:bg-brand-darkSurface"
                    : "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                }`}
              >
                <p className="font-display text-lg font-bold">{p.name}</p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-brand-emerald">
                  {p.monthlyPriceMinor === 0 ? "FREE" : formatMoney(p.monthlyPriceMinor, "NGN")}
                  {p.monthlyPriceMinor > 0 && (
                    <span className="text-xs font-normal text-brand-muted"> / month</span>
                  )}
                </p>
                <p className="mt-3 flex-1 text-sm text-brand-muted dark:text-brand-darkMuted">
                  {p.featuresSummary}
                </p>
                <div className="mt-4 border-t border-brand-border pt-3 text-xs font-medium text-brand-text dark:border-brand-darkBorder dark:text-brand-darkText">
                  Products: {p.maxProducts < 0 ? "Unlimited" : p.maxProducts} • Shops:{" "}
                  {p.maxBusinesses}
                </div>
                <Link
                  href={!authLoading && firebaseUser ? "/app/billing" : "/register"}
                  className="mt-4 inline-flex items-center justify-center rounded-xl bg-brand-deep px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-deepHover"
                >
                  {p.monthlyPriceMinor === 0 ? "Start Free" : "Choose Plan"}
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-brand-border bg-white py-8 text-center text-xs text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkMuted">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogoMark size={28} />
          <p className="font-display font-bold text-brand-deep dark:text-emerald-300">
            IBKHABUDGET — BUSINESS MANAGEMENT, MADE SIMPLE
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
