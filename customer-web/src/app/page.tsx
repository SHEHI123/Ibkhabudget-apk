"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  CloudCog,
  CreditCard,
  FileSpreadsheet,
  PackageCheck,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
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
    fetch(`${paymentServer}/api/track-visit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: window.location.pathname,
        referrer: document.referrer || ""
      })
    }).catch(() => {});
  }, []);

  const plans = subscriptionPlans.length > 0 ? subscriptionPlans : DEFAULT_PLANS;
  const workspaceHref = businesses.length > 0 ? "/app" : "/onboarding";

  return (
    <div className="min-h-screen bg-brand-bg text-brand-text dark:bg-brand-darkBg dark:text-brand-darkText">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-brand-border/80 bg-white/90 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <BrandLogoMark size={40} />
            <div>
              <p className="font-display text-base font-bold tracking-tight text-brand-deep dark:text-white">
                IBKHABUDGET
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-brand-emerald">
                SMART BUSINESS. BETTER CONTROL.
              </p>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-brand-muted dark:text-brand-darkMuted md:flex">
            <a href="#features" className="hover:text-brand-deep dark:hover:text-white">
              Features
            </a>
            <a href="#sync" className="hover:text-brand-deep dark:hover:text-white">
              Android + Web Sync
            </a>
            <a href="#pricing" className="hover:text-brand-deep dark:hover:text-white">
              Plans
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {!authLoading && firebaseUser ? (
              <Link
                href={workspaceHref}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-deep px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-deepHover"
              >
                Open Workspace <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl border border-brand-border bg-white px-4 py-2 text-sm font-semibold text-brand-text hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkText"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  Get Started <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-deep via-[#0E3125] to-brand-deepDark text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold tracking-wider text-emerald-300 ring-1 ring-white/15">
              <CloudCog className="h-3.5 w-3.5" /> LIVE WEB & ANDROID CLOUD SYNC
            </span>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Run Your Entire Business From Any Browser — Synced Live With Android.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-emerald-100/90 sm:text-lg">
              Sell faster with smart POS, control inventory and multi-branch stock, track customer
              and supplier debts, log operating expenses, and export branded PDF & native Excel
              reports using your exact IBKHABUDGET account.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {firebaseUser ? (
                <Link
                  href={workspaceHref}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-6 py-3.5 text-sm font-bold text-white shadow-lg hover:bg-emerald-500"
                >
                  Continue to Dashboard <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-6 py-3.5 text-sm font-bold text-white shadow-lg hover:bg-emerald-500"
                  >
                    Create Free Account <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/20"
                  >
                    Sign In With Google or Email
                  </Link>
                </>
              )}
            </div>
            <div className="mt-8 flex flex-wrap gap-6 text-xs font-medium text-emerald-200/90">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Free plan: up to 20 products
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Branded PDF & Excel (.xlsx)
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Offline browser cache
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur-md shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/15 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-emerald-300">
                    Executive Snapshot
                  </p>
                  <p className="font-display text-lg font-bold">Real-Time Business Control</p>
                </div>
                <span className="rounded-full bg-emerald-500/25 px-3 py-1 text-xs font-semibold text-emerald-200">
                  Live Sync
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {[
                  { label: "POS & Receipts", val: "Split / Credit" },
                  { label: "Stock Tracking", val: "Multi-Branch" },
                  { label: "P&L & Cash Flow", val: "PDF & XLSX" },
                  { label: "Debt Ledger", val: "Customers & Vendors" }
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-white/10 bg-black/20 p-3.5"
                  >
                    <p className="text-[11px] text-emerald-200/80">{item.label}</p>
                    <p className="mt-1 font-display text-sm font-bold text-white">{item.val}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl bg-emerald-500/15 p-3.5 text-xs text-emerald-100">
                Sign in with the exact same Google account used on the IBKHABUDGET Android app and
                see all shops, inventory, and sales immediately.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-emerald">
            COMPLETE FEATURE PARITY
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight">
            Every Business Tool From Android, Optimized for Desktop & Mobile Web
          </h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: ShoppingCart,
              title: "Smart POS & Digital Receipts",
              desc: "Search or scan barcodes, toggle wholesale vs. retail pricing, split payments, and print or share branded WhatsApp/PDF receipts with your logo."
            },
            {
              icon: PackageCheck,
              title: "Inventory & Branch Transfers",
              desc: "Track purchase cost, selling prices, expiry dates, stock movements, and low-stock alerts across branches."
            },
            {
              icon: CreditCard,
              title: "Customers, Suppliers & Debts",
              desc: "Record credit sales, supplier restock invoices, partial repayments, and generate full customer statements."
            },
            {
              icon: BarChart3,
              title: "Profit & Loss vs. Cash Flow",
              desc: "Separate accrual accounting profit from actual cash inflow/outflow and monitor stock valuation live."
            },
            {
              icon: FileSpreadsheet,
              title: "Native Excel (.xlsx) & PDF Exports",
              desc: "Download clean multi-column PDF statements and native OpenXML .xlsx spreadsheets for accountants and audits."
            },
            {
              icon: Users,
              title: "Staff Roles, Alerts & Support",
              desc: "Manage staff permissions, receive transaction and stock notifications, edit your business profile, and submit support tickets."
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
      <section id="sync" className="border-y border-brand-border bg-white py-14 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-emeraldContainer px-3 py-1 text-xs font-semibold text-brand-deep">
              <Smartphone className="h-3.5 w-3.5" /> ONE SHARED ACCOUNT
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
              Sell on Your Phone. Reconcile on Your Laptop.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
              Every invoice, product update, expense, and customer payment syncs in real time over
              Firebase Firestore. No duplicate accounts or manual file imports required.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: ShieldCheck, title: "Tenant-Isolated Rules", sub: "Strict per-owner access" },
              { icon: Receipt, title: "Receipt Branding", sub: "Logo, address & footer" }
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
            Start Free. Upgrade Anytime.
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
              <p className="mt-2 font-mono text-2xl font-bold text-brand-emerald tabular-nums">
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
                href={firebaseUser ? "/app/billing" : "/register"}
                className="mt-4 inline-flex items-center justify-center rounded-xl bg-brand-deep px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-deepHover"
              >
                {p.monthlyPriceMinor === 0 ? "Start Free" : "Choose Plan"}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-brand-border bg-white py-8 text-center text-xs text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkMuted">
        <p className="font-semibold text-brand-deep dark:text-emerald-300">
          IBKHABUDGET — SMART BUSINESS. BETTER CONTROL.
        </p>
        <p className="mt-1">
          Customer Web Portal • Connected to shared Firebase production database.
        </p>
      </footer>
    </div>
  );
}
