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
      headline: "Fast Counter Checkout & Quotes",
      badge: "Instant Receipts",
      cards: [
        { icon: ShoppingCart, label: "Checkout", val: "Cash, Transfer, Split, Credit" },
        { icon: FileText, label: "Quotes", val: "1-Click Sale Conversion" },
        { icon: Store, label: "Pricing", val: "Retail & Wholesale Tiers" },
        { icon: Receipt, label: "Receipts", val: "WhatsApp, Thermal & PDF" }
      ],
      highlight:
        "Complete sales in seconds on Android or Web and share branded receipts immediately."
    },
    SHIFTS: {
      headline: "Cash Drawer & Stock Control",
      badge: "Zero Leakage",
      cards: [
        { icon: Wallet, label: "Cash Shifts", val: "Daily Z-Report Check" },
        { icon: PackageCheck, label: "Stock Count", val: "Fast Shelf Audit Mode" },
        { icon: Layers, label: "Bulk CSV", val: "Import Hundreds of SKUs" },
        { icon: TrendingUp, label: "Profit Goals", val: "Live Sales Target Bar" }
      ],
      highlight:
        "Catch cash drawer variances at handover, count stock quickly, and hit daily revenue targets."
    },
    BRANCHES: {
      headline: "Multi-Shop & Audited Control",
      badge: "Scale Ready",
      cards: [
        { icon: Building2, label: "Workspaces", val: "Up to 10 Shops" },
        { icon: ArrowLeftRight, label: "Transfers", val: "2-Way Branch Moves" },
        { icon: BarChart3, label: "Branch P&L", val: "Compare Store Profit" },
        { icon: FileSpreadsheet, label: "Exports", val: "Audit & Tax Excel Packs" }
      ],
      highlight:
        "Move stock between branches with full logs and compare store profits side by side."
    }
  };

  const current = panels[activeTab];

  return (
    <div className="min-w-0 w-full rounded-3xl border border-white/15 bg-white/10 p-4 shadow-2xl backdrop-blur-md sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3.5 sm:pb-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <BrandLogoMark size={40} />
          <div className="min-w-0">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-emerald-200 sm:text-[11px]">
              IBKHABUDGET Platform
            </p>
            <p className="truncate font-display text-base font-bold sm:text-lg">{site.heroCardTitle}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-300/30 sm:px-3 sm:text-xs">
          {current.badge}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-1 rounded-xl bg-black/30 p-1 sm:grid-cols-3 sm:gap-1.5">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-w-0 rounded-lg px-2.5 py-2 text-xs font-bold transition sm:text-[11px] ${
              activeTab === tab.id
                ? "bg-white text-[#0A281D] shadow-sm"
                : "text-white/80 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {current.cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="min-w-0 rounded-2xl border border-white/10 bg-black/25 p-3.5"
            >
              <Icon className="h-4 w-4 text-emerald-300" />
              <p className="mt-2 text-[11px] text-white/75">{card.label}</p>
              <p className="mt-0.5 break-words font-display text-sm font-bold text-white">{card.val}</p>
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
    tabLabel: "POS & Quotes",
    tierBadge: "Free & Starter+",
    title: "Fast Counter Sales & Proforma Quotes",
    subtitle:
      "Accept Cash, Transfer, Card, Split, or Credit payments and convert approved quotes to sales in one tap.",
    bullets: [
      "Switch between Retail and Wholesale price tiers in the cart",
      "Share clean PDF & WhatsApp receipts showing any balance due",
      "Enforce customer credit limits automatically"
    ],
    stats: [
      { label: "Checkout Modes", value: "5 Tenders", note: "Cash · Transfer · Card · Split · Credit" },
      { label: "Quote Convert", value: "1 Click", note: "Automatic stock & ledger sync" }
    ]
  },
  {
    key: "INVENTORY",
    tabLabel: "Stock & Counts",
    tierBadge: "Starter & Pro+",
    title: "Live Inventory & Quick Shelf Counts",
    subtitle:
      "Import catalogs via CSV, count physical shelf stock in batch, and generate reorder PO drafts automatically.",
    bullets: [
      "Quick Stock Count mode adjusts multiple products in one save",
      "Track purchase cost, margins, and near-expiry alerts",
      "Generate low-stock reorder lists grouped by supplier"
    ],
    stats: [
      { label: "Catalog Import", value: "Bulk CSV", note: "Add hundreds of items in seconds" },
      { label: "Audit Trail", value: "Live Sync", note: "Logs every sale, return & count" }
    ]
  },
  {
    key: "SHIFTS_DEBTS",
    tabLabel: "Shifts & Debts",
    tierBadge: "Starter & Pro+",
    title: "Till Reconciliation & Debt Reminders",
    subtitle:
      "Compare counted drawer cash against expected sales and follow up overdue debtors via 1-tap WhatsApp.",
    bullets: [
      "Open and close Cash Shifts with instant Z-Report variance",
      "Track customer debt aging across 30 / 60 / 90+ day buckets",
      "Send instant WhatsApp debt reminders with balance details"
    ],
    stats: [
      { label: "Drawer Check", value: "Z-Report", note: "Cash, Transfer & Card totals" },
      { label: "Debt Recovery", value: "1-Tap", note: "WhatsApp balance reminder" }
    ]
  },
  {
    key: "MULTIBRANCH",
    tabLabel: "Multi-Branch",
    tierBadge: "Business Plus",
    title: "Multiple Shops, Transfers & Audit Pack",
    subtitle:
      "Run up to 10 shops under one login, transfer stock cleanly between branches, and export audit packs.",
    bullets: [
      "Switch branches seamlessly across Android and Web",
      "Compare revenue, expenses, and net profit per branch",
      "Export Excel workbooks, VAT reports, and activity logs"
    ],
    stats: [
      { label: "Multi-Shop", value: "Up to 10", note: "Unlimited branches & staff seats" },
      { label: "Transfers", value: "2-Way Log", note: "Origin & destination synced" }
    ]
  }
];

export function WorkflowExplorerSection({ site }: { site: HomepageConfig }) {
  const [selected, setSelected] = useState<WorkflowKey>("POS_QUOTES");
  const active = WORKFLOWS.find((w) => w.key === selected) ?? WORKFLOWS[0];

  return (
    <section
      id="workflows"
      className="border-y border-brand-border bg-white py-12 dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: site.accentColor }}
          >
            HOW IT WORKS
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.5rem,4vw,2rem)] font-bold tracking-tight">
            One Connected System From Counter to Account Book
          </h2>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {WORKFLOWS.map((wf) => {
            const isSelected = wf.key === selected;
            return (
              <button
                key={wf.key}
                type="button"
                onClick={() => setSelected(wf.key)}
                className={`min-w-0 rounded-xl border px-3 py-2.5 text-center text-xs font-bold transition sm:px-4 sm:text-sm ${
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

        <div className="mt-5 grid gap-6 rounded-3xl border border-brand-border bg-brand-bg p-4 dark:border-brand-darkBorder dark:bg-brand-darkBg sm:p-6 lg:grid-cols-12 lg:p-8">
          <div className="min-w-0 lg:col-span-7">
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: `${site.accentColor}1A`,
                color: site.primaryColor
              }}
            >
              {active.tierBadge}
            </span>
            <h3 className="mt-3 font-display text-xl font-bold sm:text-2xl">{active.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
              {active.subtitle}
            </p>
            <ul className="mt-4 space-y-2">
              {active.bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0"
                    style={{ color: site.accentColor }}
                  />
                  <span className="min-w-0 break-words">{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex min-w-0 flex-col justify-center gap-3 lg:col-span-5">
            {active.stats.map((st) => (
              <div
                key={st.label}
                className="min-w-0 rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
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
    access: "Full control, multi-shop setup, PayVessel billing, and sales targets."
  },
  {
    role: "Admin",
    scope: "Full Operations",
    access: "Manage branches, staff roles, pricing, and workspace settings."
  },
  {
    role: "Manager",
    scope: "Assigned Branch",
    access: "Approve stock counts, check Z-Reports, and manage suppliers."
  },
  {
    role: "Cashier",
    scope: "POS & Cash Shift",
    access: "Fast checkout, receipts, debt payments, and 4-digit PIN handover."
  },
  {
    role: "Inventory Manager",
    scope: "Stock & Purchases",
    access: "Receive POs, run CSV imports, stock counts, and branch transfers."
  },
  {
    role: "Accountant",
    scope: "Reports & Audit",
    access: "Read-only P&L statements, VAT summaries, and Excel/PDF exports."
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
      <section id="roles" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="max-w-2xl">
          <p
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: site.accentColor }}
          >
            TEAM CONTROL
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.5rem,4vw,2rem)] font-bold tracking-tight">
            6 Staff Roles With Branch &amp; PIN Control
          </h2>
          <p className="mt-2 text-sm text-brand-muted dark:text-brand-darkMuted">
            Invite staff by email or switch cashiers on one shared counter device using a 4-digit PIN.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 lg:grid-cols-3">
          {STAFF_ROLES.map((item) => (
            <div
              key={item.role}
              className="min-w-0 rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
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
        className="border-y border-brand-border bg-white py-12 dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:py-14"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
          <div className="min-w-0">
            <div
              className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor: `${site.accentColor}1A`,
                color: site.primaryColor
              }}
            >
              <Smartphone className="h-3.5 w-3.5 shrink-0" style={{ color: site.accentColor }} /> WEB +
              ANDROID LIVE SYNC
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
              Sell on Your Phone. Manage on Any Browser.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-brand-muted dark:text-brand-darkMuted">
              Every sale, shift, stock count, and payment stays synced across Android and Web — even if shop internet drops temporarily.
            </p>

            {showAndroidDownload && (
              <div
                className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center sm:p-5 dark:border-brand-darkBorder dark:bg-brand-darkBg"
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
                  className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-90 sm:w-auto"
                  style={{ backgroundColor: site.accentColor }}
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>{site.appDownloadLabel}</span>
                </a>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                icon: ShieldCheck,
                title: "Strict Tenant Isolation",
                sub: "Every request checks ownership and staff branch rules."
              },
              {
                icon: Receipt,
                title: "PayVessel Billing",
                sub: "Instant bank transfer or card plan activation."
              },
              {
                icon: Lock,
                title: "5-Day Grace Shield",
                sub: "Paid plans get 5 extra days with zero lost records."
              },
              {
                icon: CreditCard,
                title: "Synced Plan Quotas",
                sub: "Upgrades unlock across Android and Web instantly."
              }
            ].map((b) => {
              const Icon = b.icon;
              return (
                <div
                  key={b.title}
                  className="min-w-0 rounded-xl border border-brand-border bg-brand-bg p-4 dark:border-brand-darkBorder dark:bg-brand-darkBg"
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
    <div className="mt-8 w-full min-w-0 rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:mt-10">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full flex-col items-start justify-between gap-3 px-4 py-4 text-left sm:flex-row sm:items-center sm:gap-4 sm:px-6"
      >
        <div className="min-w-0">
          <p className="font-display text-sm font-bold sm:text-base">
            Compare Plan Limits &amp; Features
          </p>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            See exact product, branch, staff, and report differences
          </p>
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white"
          style={{ backgroundColor: site.primaryColor }}
        >
          {expanded ? "Hide Table" : "Compare Features"}
          <ChevronDown className={`h-4 w-4 transition ${expanded ? "rotate-180" : ""}`} />
        </span>
      </button>

      {expanded && (
        <div className="w-full overflow-x-auto border-t border-brand-border dark:border-brand-darkBorder">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="bg-brand-bg dark:bg-brand-darkBg">
                <th className="px-4 py-3 font-bold uppercase tracking-wider text-brand-muted dark:text-brand-darkMuted sm:px-5">
                  Limit / Feature
                </th>
                {resolved.map(({ plan }) => (
                  <th
                    key={plan.code}
                    className="px-3 py-3 text-center font-display text-sm font-bold sm:px-4"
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
                  <td className="px-4 py-2.5 font-medium sm:px-5">{row.label}</td>
                  {resolved.map(({ plan, quotas }) => (
                    <td key={`${plan.code}-${row.label}`} className="px-3 py-2.5 text-center font-bold sm:px-4">
                      {row.render(quotas)}
                    </td>
                  ))}
                </tr>
              ))}
              {CAPABILITY_LABELS.map((cap) => (
                <tr key={cap.key}>
                  <td className="px-4 py-2.5 font-medium sm:px-5">{cap.label}</td>
                  {resolved.map(({ plan, capabilities }) => (
                    <td key={`${plan.code}-${cap.key}`} className="px-3 py-2.5 text-center sm:px-4">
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
    q: "What happens if my paid plan expires?",
    a: "Your data is never deleted. You get a 5-day grace window to renew, after which the workspace safely uses Free tier limits with all records intact."
  },
  {
    q: "Can staff share one shop phone or POS device?",
    a: "Yes. Assign a 4-digit PIN to cashiers for quick shift handover, or invite team members by email with role and branch restrictions."
  },
  {
    q: "How do plan upgrades work?",
    a: "Select Monthly or Annual billing in Billing to pay via PayVessel bank transfer or card. Your new limits activate instantly across Web and Android."
  },
  {
    q: "Can I track multiple shops and branch transfers?",
    a: "Yes. Professional supports up to 3 shops and 5 branches, while Business Plus supports up to 10 shops, unlimited branches, and inter-branch stock transfers."
  }
];

export function FaqSection({ site }: { site: HomepageConfig }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="border-t border-brand-border bg-white py-12 dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="text-center">
          <p
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: site.accentColor }}
          >
            QUICK FAQ
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.5rem,4vw,2rem)] font-bold">
            Common Questions
          </h2>
        </div>

        <div className="mt-7 space-y-3">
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
                  className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left sm:px-5"
                >
                  <span className="min-w-0 font-display text-sm font-bold sm:text-base">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-brand-muted transition ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-brand-border px-4 py-3.5 text-xs leading-relaxed text-brand-muted dark:border-brand-darkBorder dark:text-brand-darkMuted sm:px-5 sm:text-sm">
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
