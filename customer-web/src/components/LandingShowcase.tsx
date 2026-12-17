"use client";

import React, { useState } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Minus,
  PackageCheck,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Store,
  TrendingUp,
  Users,
  Wallet
} from "lucide-react";
import { BrandLogoMark } from "@/components/BrandMark";
import { formatQuotaValue, isUnlimitedQuota, resolvePlanQuotas } from "@/lib/entitlements";
import { HomepageConfig } from "@/lib/homepage-config";
import { PlanCapabilities, SubscriptionPlan } from "@/lib/types";

export const CAPABILITY_LABELS: Array<{
  key: keyof PlanCapabilities;
  label: string;
  shortLabel: string;
}> = [
  {
    key: "featureBulkImport",
    label: "Bulk CSV Product Import",
    shortLabel: "Bulk CSV stock import"
  },
  {
    key: "featureQuotes",
    label: "Proforma Quotes & 1-Click Sale Convert",
    shortLabel: "Proforma quotes & convert"
  },
  {
    key: "featureWholesale",
    label: "Wholesale / Bulk Price Tiers",
    shortLabel: "Wholesale price tiers"
  },
  {
    key: "featureStarterReports",
    label: "Debt Aging, Expense Breakdown & VAT Reports",
    shortLabel: "Debt aging, expense & VAT"
  },
  {
    key: "featureCashShifts",
    label: "Cash Drawer Shifts & Z-Reports",
    shortLabel: "Cash shifts & Z-reports"
  },
  {
    key: "featureAutoReorder",
    label: "Low-Stock Auto-Reorder Suggestions",
    shortLabel: "Auto-reorder PO drafts"
  },
  {
    key: "featureDeepAnalytics",
    label: "Margin Killers, Dead Stock & Staff Leaderboard",
    shortLabel: "Margin, dead stock & staff BI"
  },
  {
    key: "featureBranchTransfers",
    label: "Audited Inter-Branch Stock Transfers & Branch P&L",
    shortLabel: "Branch transfers & P&L"
  },
  {
    key: "featureAuditExport",
    label: "Multi-Shop Executive & Accountant Audit Pack",
    shortLabel: "Multi-shop & audit pack"
  }
];

type HeroPreviewTab = "POS" | "SHIFTS" | "BRANCHES";

export function HeroInteractiveCard({ site }: { site: HomepageConfig }) {
  const [activeTab, setActiveTab] = useState<HeroPreviewTab>("POS");

  const tabs: Array<{ id: HeroPreviewTab; label: string }> = [
    { id: "POS", label: "POS & Quotes" },
    { id: "SHIFTS", label: "Shifts & Stock" },
    { id: "BRANCHES", label: "Multi-Branch" }
  ];

  const panels: Record<
    HeroPreviewTab,
    {
      headline: string;
      badge: string;
      cards: Array<{ icon: React.ComponentType<{ className?: string }>; label: string; val: string }>;
      highlight: string;
    }
  > = {
    POS: {
      headline: "Counter Checkout & Quotes",
      badge: "Instant Receipts",
      cards: [
        { icon: ShoppingCart, label: "Payment Modes", val: "Cash, Transfer, Split, Credit" },
        { icon: FileText, label: "Proforma Quotes", val: "Send & 1-Click Invoice" },
        { icon: Store, label: "Price Tiers", val: "Retail + Wholesale Toggle" },
        { icon: Receipt, label: "Share & Print", val: "WhatsApp, Thermal & PDF" }
      ],
      highlight:
        "Ring up sales in seconds on Android or Web, enforce credit limits, and turn quotes into confirmed invoices with automatic stock deduction."
    },
    SHIFTS: {
      headline: "Cash Drawer & Inventory Guard",
      badge: "Zero Leakage",
      cards: [
        { icon: Wallet, label: "Cash Shifts", val: "Open/Close Z-Report Check" },
        { icon: PackageCheck, label: "Auto-Reorder", val: "Low-Stock PO Drafts" },
        { icon: Layers, label: "Bulk Onboarding", val: "CSV Product Import" },
        { icon: TrendingUp, label: "BI Alerts", val: "Margin Killers & Dead Stock" }
      ],
      highlight:
        "Catch till variances at shift handover, prevent stockouts with smart reorder lists, and flag products eating into profit."
    },
    BRANCHES: {
      headline: "Multi-Shop & Audited Control",
      badge: "Scale Ready",
      cards: [
        { icon: Building2, label: "Workspaces", val: "Up to 10 Shops + Branches" },
        { icon: ArrowLeftRight, label: "Transfers", val: "Audited Branch Stock Move" },
        { icon: BarChart3, label: "Branch P&L", val: "Side-by-Side Store Profit" },
        { icon: FileSpreadsheet, label: "Audit Pack", val: "Accountant Logs & VAT CSV" }
      ],
      highlight:
        "Move stock between branches with immutable trail logs, compare branch profitability live, and export tax & audit packs anytime."
    }
  };

  const current = panels[activeTab];

  return (
    <div className="rounded-3xl border border-white/15 bg-white/10 p-5 shadow-2xl backdrop-blur-md sm:p-6">
      <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogoMark size={44} />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
              IBKHABUDGET Platform
            </p>
            <p className="truncate font-display text-lg font-bold">{site.heroCardTitle}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-bold text-emerald-200 ring-1 ring-emerald-300/30">
          {current.badge}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-black/30 p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-2.5 py-2 text-[11px] font-bold transition ${
              activeTab === tab.id
                ? "bg-white text-[#0A281D] shadow-sm"
                : "text-white/80 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {current.cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-white/10 bg-black/25 p-3.5"
            >
              <Icon className="h-4 w-4 text-emerald-300" />
              <p className="mt-2 text-[11px] text-white/75">{card.label}</p>
              <p className="mt-0.5 font-display text-sm font-bold text-white">{card.val}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-2xl border border-white/15 bg-white/10 p-3.5 text-xs leading-relaxed text-white/90">
        <p className="font-semibold text-emerald-200">{current.headline}</p>
        <p className="mt-1">{current.highlight}</p>
      </div>
    </div>
  );
}

type WorkflowKey = "POS_QUOTES" | "INVENTORY" | "SHIFTS_DEBTS" | "MULTIBRANCH";

const WORKFLOWS: Array<{
  key: WorkflowKey;
  tabLabel: string;
  tierBadge: string;
  title: string;
  subtitle: string;
  bullets: string[];
  stats: Array<{ label: string; value: string; note: string }>;
}> = [
  {
    key: "POS_QUOTES",
    tabLabel: "POS & Proforma Quotes",
    tierBadge: "Free & Starter+",
    title: "Sell Faster at the Counter & Win B2B Orders With Quotes",
    subtitle:
      "Process retail or wholesale baskets across Cash, Bank Transfer, Card, Split tender, or Credit. Prepare Proforma Quotes for corporate buyers and convert approved quotes to confirmed sales in one click.",
    bullets: [
      "Toggle Retail and Wholesale prices right inside the POS cart",
      "Enforce customer credit limits before completing a credit sale",
      "Send clean branded PDF & WhatsApp receipts showing invoice balance",
      "Convert open Proforma Quotes directly into sales with live stock deduction"
    ],
    stats: [
      { label: "Checkout Modes", value: "5 Tenders", note: "Cash · Transfer · Card · Split · Credit" },
      { label: "Quote Conversion", value: "1 Click", note: "Automatic stock & ledger sync" },
      { label: "Receipt Channels", value: "PDF + Print", note: "Branded with business logo & TIN" }
    ]
  },
  {
    key: "INVENTORY",
    tabLabel: "Inventory & Auto-Reorder",
    tierBadge: "Starter & Professional+",
    title: "Eliminate Stockouts, Expiry Waste & Slow Manual Catalog Entry",
    subtitle:
      "Import hundreds of SKUs from CSV spreadsheets, monitor purchase cost vs. selling margins, get early expiry alerts, and turn low-stock warnings into supplier Purchase Orders automatically.",
    bullets: [
      "Upload CSV catalogs with cost, retail, wholesale, SKU, and barcode columns",
      "Track stock movement logs for every sale, purchase, return, and adjustment",
      "Catch near-expiry batches and dead stock tying up working capital",
      "Generate low-stock Auto-Reorder PO drafts grouped by preferred supplier"
    ],
    stats: [
      { label: "Catalog Onboarding", value: "Bulk CSV", note: "Import hundreds of items in seconds" },
      { label: "Pricing Precision", value: "Cost + 2 Tiers", note: "Real gross margin tracking per item" },
      { label: "Restock Workflow", value: "Auto-Reorder", note: "Flags items at or below reorder threshold" }
    ]
  },
  {
    key: "SHIFTS_DEBTS",
    tabLabel: "Cash Shifts & Debts",
    tierBadge: "Starter & Professional+",
    title: "Lock Down Daily Till Cash, Customer Debts & Vendor Payables",
    subtitle:
      "Every cashier opens and closes a Cash Shift with opening float, tender totals, paid-out cash expenses, and Z-Report variance calculation. Meanwhile, track customer debt aging across 0–30, 31–60, and 61+ day buckets.",
    bullets: [
      "Cashier shift open/close with expected cash vs. counted cash variance",
      "Deduct petty cash expenses straight from the active drawer shift",
      "Follow up overdue debtors using Debt Aging breakdown & partial repayments",
      "Maintain supplier bill balances and payment history cleanly in one ledger"
    ],
    stats: [
      { label: "Shift Audit", value: "Z-Report", note: "Cash, Transfer, Card & Drawer Variance" },
      { label: "Receivables Control", value: "Aging Buckets", note: "0–30d, 31–60d, 61–90d, 90d+" },
      { label: "Operator Handover", value: "4-Digit PIN", note: "Fast cashier switching on shared POS" }
    ]
  },
  {
    key: "MULTIBRANCH",
    tabLabel: "Multi-Branch & Audit Pack",
    tierBadge: "Business Plus",
    title: "Manage Multiple Shops, Audited Transfers & Accountant Exports",
    subtitle:
      "Operate up to 10 independent shops and unlimited branches under one owner login. Transfer inventory between branches with two-sided ledger trails, compare Branch P&L, and download complete Accountant Audit Packs.",
    bullets: [
      "Switch smoothly between independent businesses and branch locations",
      "Deduct from origin branch and credit destination branch with transfer logs",
      "Compare revenue, gross profit, expenses, and net profit per branch",
      "Export Audit Logs, VAT/Tax summaries, and multi-sheet Excel workbooks"
    ],
    stats: [
      { label: "Multi-Shop Scale", value: "Up to 10 Shops", note: "Unlimited branches & staff seats" },
      { label: "Stock Integrity", value: "2-Way Ledger", note: "Origin & destination movement audit" },
      { label: "Compliance Ready", value: "Audit Pack", note: "Immutable activity & tax exports" }
    ]
  }
];

export function WorkflowExplorerSection({ site }: { site: HomepageConfig }) {
  const [selected, setSelected] = useState<WorkflowKey>("POS_QUOTES");
  const active = WORKFLOWS.find((w) => w.key === selected) ?? WORKFLOWS[0];

  return (
    <section
      id="workflows"
      className="border-y border-brand-border bg-white py-16 dark:border-brand-darkBorder dark:bg-brand-darkSurface"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: site.accentColor }}
            >
              COMPLETE BUSINESS WORKFLOWS
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight">
              Every Department Connected — From Counter Sale to Accountant Pack
            </h2>
          </div>
          <p className="max-w-md text-sm text-brand-muted dark:text-brand-darkMuted">
            Explore how IBKHABUDGET eliminates spreadsheets and manual notebooks across retail,
            wholesale, and multi-branch operations.
          </p>
        </div>

        <div className="mt-8 flex flex-wrap gap-2">
          {WORKFLOWS.map((wf) => {
            const isSelected = wf.key === selected;
            return (
              <button
                key={wf.key}
                type="button"
                onClick={() => setSelected(wf.key)}
                className={`rounded-xl border px-4 py-2.5 text-xs font-bold transition sm:text-sm ${
                  isSelected
                    ? "border-transparent text-white shadow-sm"
                    : "border-brand-border bg-brand-bg text-brand-text hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkBg dark:text-brand-darkText"
                }`}
                style={isSelected ? { backgroundColor: site.primaryColor } : undefined}
              >
                {wf.tabLabel}
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid gap-6 rounded-3xl border border-brand-border bg-brand-bg p-6 dark:border-brand-darkBorder dark:bg-brand-darkBg lg:grid-cols-12 lg:p-8">
          <div className="lg:col-span-7">
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: `${site.accentColor}1A`,
                color: site.primaryColor
              }}
            >
              {active.tierBadge}
            </span>
            <h3 className="mt-3 font-display text-2xl font-bold">{active.title}</h3>
            <p className="mt-3 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
              {active.subtitle}
            </p>
            <ul className="mt-5 space-y-2.5">
              {active.bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0"
                    style={{ color: site.accentColor }}
                  />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col justify-center gap-3 lg:col-span-5">
            {active.stats.map((st) => (
              <div
                key={st.label}
                className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-muted dark:text-brand-darkMuted">
                    {st.label}
                  </p>
                  <span
                    className="font-display text-lg font-extrabold"
                    style={{ color: site.accentColor }}
                  >
                    {st.value}
                  </span>
                </div>
                <p className="mt-1 text-xs text-brand-muted dark:text-brand-darkMuted">
                  {st.note}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const STAFF_ROLES: Array<{
  role: string;
  scope: string;
  access: string;
}> = [
  {
    role: "Owner",
    scope: "All Shops & Billing",
    access: "Full financial control, multi-shop creation, PayVessel upgrades, and security settings."
  },
  {
    role: "Admin",
    scope: "Full Operations",
    access: "Manage branches, staff permissions, inventory pricing, sales, and governance."
  },
  {
    role: "Manager",
    scope: "Assigned Branch",
    access: "Approve stock adjustments, review Z-Reports, manage branch sales & suppliers."
  },
  {
    role: "Cashier",
    scope: "POS & Cash Shift",
    access: "Fast POS checkout, receipts, customer repayments, and shift handover via 4-digit PIN."
  },
  {
    role: "Inventory Manager",
    scope: "Stock & Purchases",
    access: "Receive supplier POs, run bulk CSV imports, handle transfers, and track expiry."
  },
  {
    role: "Accountant",
    scope: "Reports & Audit",
    access: "Read-only financial visibility, P&L statements, VAT summaries, and Excel/PDF exports."
  }
];

export function RolesAndSyncSection({
  site,
  showAndroidDownload
}: {
  site: HomepageConfig;
  showAndroidDownload: boolean;
}) {
  return (
    <>
      <section id="roles" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: site.accentColor }}
          >
            DELEGATE WITH CONFIDENCE
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight">
            6 Role-Based Staff Levels With Branch &amp; PIN Control
          </h2>
          <p className="mt-2 text-sm text-brand-muted dark:text-brand-darkMuted">
            Invite team members via email or switch cashiers on a single shop device using 4-digit
            Operator PINs — so staff only touch what they are authorized to handle.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STAFF_ROLES.map((item) => (
            <div
              key={item.role}
              className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${site.accentColor}1A` }}
                  >
                    <Users className="h-4 w-4" style={{ color: site.accentColor }} />
                  </div>
                  <h3 className="font-display text-base font-bold">{item.role}</h3>
                </div>
                <span className="rounded-full bg-brand-bg px-2.5 py-1 text-[11px] font-semibold text-brand-muted dark:bg-brand-darkBg dark:text-brand-darkMuted">
                  {item.scope}
                </span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                {item.access}
              </p>
            </div>
          ))}
        </div>
      </section>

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
              <Smartphone className="h-3.5 w-3.5" style={{ color: site.accentColor }} /> WEB +
              ANDROID IN REAL TIME
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
              Sell on Your Phone. Reconcile From Any Browser.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
              Every sale, cash shift, stock transfer, operating expense, and customer payment syncs
              automatically across Android, Chrome, Safari, and desktop browsers — with local
              resilience if shop internet drops.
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
                title: "Strict Tenant Isolation",
                sub: "Firestore-enforced rules verify ownership & staff grants on every request"
              },
              {
                icon: Receipt,
                title: "PayVessel Powered Billing",
                sub: "Instant virtual bank transfer & card activation synced across devices"
              },
              {
                icon: Lock,
                title: "5-Day Grace & Zero Data Loss",
                sub: "Paid plans get 5 grace days; records stay safely archived even if expired"
              },
              {
                icon: CreditCard,
                title: "Server-Verified Quotas",
                sub: "Entitlements update automatically across Android POS & Web Dashboard"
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
                  <p className="mt-1 text-xs leading-relaxed text-brand-muted dark:text-brand-darkMuted">
                    {b.sub}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}

export function PlanComparisonTable({
  site,
  plans
}: {
  site: HomepageConfig;
  plans: SubscriptionPlan[];
}) {
  const [expanded, setExpanded] = useState(false);

  const resolved = plans.map((p) => resolvePlanQuotas(p.code, plans));

  const quotaRows: Array<{
    label: string;
    render: (q: ReturnType<typeof resolvePlanQuotas>["quotas"]) => string;
  }> = [
    { label: "Active Products / SKUs", render: (q) => formatQuotaValue(q.maxProducts) },
    {
      label: "Shops / Independent Businesses",
      render: (q) =>
        isUnlimitedQuota(q.maxBusinesses) || q.maxBusinesses >= 99
          ? "Unlimited"
          : String(q.maxBusinesses)
    },
    { label: "Branches", render: (q) => formatQuotaValue(q.maxBranches) },
    { label: "Staff Seats", render: (q) => formatQuotaValue(q.maxStaff) },
    {
      label: "Monthly PDF & Excel Exports",
      render: (q) => (isUnlimitedQuota(q.monthlyExportLimit) ? "Unlimited" : String(q.monthlyExportLimit))
    }
  ];

  return (
    <div className="mt-10 rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
      >
        <div>
          <p className="font-display text-base font-bold">
            Compare All Quotas &amp; 9 Plan Capabilities Side by Side
          </p>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Live plan rules synced directly with platform billing &amp; entitlements
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
          style={{ backgroundColor: site.primaryColor }}
        >
          {expanded ? "Hide Table" : "Compare Features"}
          <ChevronDown className={`h-4 w-4 transition ${expanded ? "rotate-180" : ""}`} />
        </span>
      </button>

      {expanded && (
        <div className="overflow-x-auto border-t border-brand-border dark:border-brand-darkBorder">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="bg-brand-bg dark:bg-brand-darkBg">
                <th className="px-5 py-3.5 font-bold uppercase tracking-wider text-brand-muted dark:text-brand-darkMuted">
                  Quota / Capability
                </th>
                {resolved.map(({ plan }) => (
                  <th
                    key={plan.code}
                    className="px-4 py-3.5 text-center font-display text-sm font-bold"
                    style={
                      plan.code === "PROFESSIONAL" ? { color: site.accentColor } : undefined
                    }
                  >
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {quotaRows.map((row) => (
                <tr key={row.label}>
                  <td className="px-5 py-3 font-medium">{row.label}</td>
                  {resolved.map(({ plan, quotas }) => (
                    <td key={`${plan.code}-${row.label}`} className="px-4 py-3 text-center font-bold">
                      {row.render(quotas)}
                    </td>
                  ))}
                </tr>
              ))}
              {CAPABILITY_LABELS.map((cap) => (
                <tr key={cap.key}>
                  <td className="px-5 py-3 font-medium">{cap.label}</td>
                  {resolved.map(({ plan, capabilities }) => (
                    <td key={`${plan.code}-${cap.key}`} className="px-4 py-3 text-center">
                      {capabilities[cap.key] ? (
                        <CheckCircle2
                          className="mx-auto h-4 w-4"
                          style={{ color: site.accentColor }}
                        />
                      ) : (
                        <Minus className="mx-auto h-4 w-4 text-brand-muted/50" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: "What happens to my records if my paid subscription expires?",
    a: "Nothing is ever deleted. Every paid plan includes a 5-day grace period with full continuity so you can renew without disruption. After the grace window ends, your workspace safely adjusts to Free tier limits while all historical sales, stock, customer debts, and exports remain preserved and readable."
  },
  {
    q: "Can cashiers share one counter phone or tablet without sharing my Owner login?",
    a: "Yes. You can assign 4-digit Operator PINs to staff members for fast counter shift handover on a shared POS device, or invite Admins, Managers, Inventory Managers, Cashiers, and Accountants by email with strict branch-scoped access."
  },
  {
    q: "How do plan upgrades and renewals work?",
    a: "Choose Monthly or Annual (2 Months Free) billing inside your workspace Billing tab or via the Android app. PayVessel provisions an instant virtual bank transfer or card checkout, and your upgraded limits unlock immediately across Web and Android."
  },
  {
    q: "Can I manage multiple shops and transfer stock between branches?",
    a: "Yes. Professional supports up to 3 shops and 5 branches, while Business Plus unlocks up to 10 independent shops, unlimited branches, audited two-way Inter-Branch Stock Transfers, Branch P&L comparison, and Accountant Audit Packs."
  }
];

export function FaqSection({ site }: { site: HomepageConfig }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="border-t border-brand-border bg-white py-16 dark:border-brand-darkBorder dark:bg-brand-darkSurface"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="text-center">
          <p
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: site.accentColor }}
          >
            FREQUENT QUESTIONS
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold">
            Clear Answers Before You Get Started
          </h2>
        </div>

        <div className="mt-8 space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-brand-border bg-brand-bg dark:border-brand-darkBorder dark:bg-brand-darkBg"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="font-display text-sm font-bold sm:text-base">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-brand-muted transition ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-brand-border px-5 py-4 text-xs leading-relaxed text-brand-muted dark:border-brand-darkBorder dark:text-brand-darkMuted sm:text-sm">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
