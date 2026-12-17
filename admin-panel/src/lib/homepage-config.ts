export interface HomepageFeature {
  title: string;
  desc: string;
}

export interface HomepageConfig {
  heroBadge: string;
  heroTitlePrefix: string;
  heroTitleHighlight: string;
  heroSubtitle: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  heroCardTitle: string;
  heroCardSubtitle: string;
  features: HomepageFeature[];
  primaryColor: string;
  accentColor: string;
  heroFromColor: string;
  heroToColor: string;
  pageBackgroundColor: string;
  appDownloadEnabled: boolean;
  appDownloadUrl: string;
  appDownloadLabel: string;
  appVersionLabel: string;
  appReleaseNotes: string;
  updatedAt?: string;
}

export const DEFAULT_HOMEPAGE_FEATURES: HomepageFeature[] = [
  {
    title: "Fast POS, Quotes & Wholesale",
    desc: "Ring up Cash, Transfer, Card, Split, or Credit sales in seconds. Issue Proforma Quotes with 1-click conversion and print WhatsApp or PDF receipts."
  },
  {
    title: "Live Stock, Bulk CSV & Auto-Reorder",
    desc: "Track purchase cost, retail & wholesale tiers, expiry alerts, bulk CSV imports, audited branch transfers, and low-stock reorder suggestions."
  },
  {
    title: "Cash Shifts, Debts & Suppliers",
    desc: "Reconcile opening/closing cash drawer Z-Reports, monitor customer debt aging buckets, and settle supplier payables without losing a naira."
  },
  {
    title: "4-Tier Profit & Margin Intelligence",
    desc: "Compare gross profit, operating expenses, net profit, product margin killers, dead stock alerts, and multi-branch P&L side by side."
  },
  {
    title: "Branded PDF, Excel & Audit Packs",
    desc: "Generate formatted PDF statements, native Excel (.xlsx) workbooks, VAT summaries, and Accountant Audit Logs ready for partners or banks."
  },
  {
    title: "6 Staff Roles & Operator PINs",
    desc: "Invite Admins, Managers, Cashiers, Inventory Managers, or Accountants by email, assign branch scope, and switch counter shifts via 4-digit PIN."
  }
];

export const DEFAULT_HOMEPAGE_CONFIG: HomepageConfig = {
  heroBadge: "BUSINESS MANAGEMENT, MADE SIMPLE",
  heroTitlePrefix: "Run your business.",
  heroTitleHighlight: "Own your growth.",
  heroSubtitle:
    "IBKHABUDGET brings sales, inventory, expenses and business insights together in one simple platform — so you can make confident decisions every day.",
  primaryCtaLabel: "Start Free Account",
  secondaryCtaLabel: "Sign In With Google or Email",
  heroCardTitle: "Unified Control Center",
  heroCardSubtitle:
    "One account across phone and laptop — sell on the Android POS in-store and track stock, expenses, and profits live from any browser.",
  features: DEFAULT_HOMEPAGE_FEATURES,
  primaryColor: "#123C2D",
  accentColor: "#16A36A",
  heroFromColor: "#0A281D",
  heroToColor: "#0E3124",
  pageBackgroundColor: "#F4F7F5",
  appDownloadEnabled: false,
  appDownloadUrl: "",
  appDownloadLabel: "Download Android App",
  appVersionLabel: "Android App (APK)",
  appReleaseNotes:
    "Install IBKHABUDGET on your Android phone for fast barcode POS, offline resilience, and instant alerts."
};

export interface ThemePreset {
  id: string;
  label: string;
  primaryColor: string;
  accentColor: string;
  heroFromColor: string;
  heroToColor: string;
  pageBackgroundColor: string;
}

export const HOMEPAGE_THEME_PRESETS: ThemePreset[] = [
  {
    id: "forest_emerald",
    label: "Forest Emerald (Default)",
    primaryColor: "#123C2D",
    accentColor: "#16A36A",
    heroFromColor: "#0A281D",
    heroToColor: "#0E3124",
    pageBackgroundColor: "#F4F7F5"
  },
  {
    id: "royal_cobalt",
    label: "Royal Cobalt",
    primaryColor: "#1E3A8A",
    accentColor: "#2563EB",
    heroFromColor: "#0F172A",
    heroToColor: "#1E3A8A",
    pageBackgroundColor: "#F3F6FB"
  },
  {
    id: "midnight_indigo",
    label: "Midnight Indigo",
    primaryColor: "#312E81",
    accentColor: "#7C3AED",
    heroFromColor: "#1E1B4B",
    heroToColor: "#312E81",
    pageBackgroundColor: "#F5F3FF"
  },
  {
    id: "warm_terracotta",
    label: "Warm Gold & Slate",
    primaryColor: "#292524",
    accentColor: "#D97706",
    heroFromColor: "#1C1917",
    heroToColor: "#44403C",
    pageBackgroundColor: "#FAF8F5"
  },
  {
    id: "ocean_teal",
    label: "Ocean Teal",
    primaryColor: "#134E4A",
    accentColor: "#0D9488",
    heroFromColor: "#042F2E",
    heroToColor: "#115E59",
    pageBackgroundColor: "#F2FAF9"
  }
];

export function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function isValidHttpUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function normalizeHomepageConfig(
  raw?: Record<string, unknown> | null,
  updatedAt?: string
): HomepageConfig {
  const source = raw ?? {};
  const str = (key: keyof HomepageConfig, fallback: string): string => {
    const v = source[key];
    return typeof v === "string" && v.trim() ? v.trim() : fallback;
  };
  const hex = (key: keyof HomepageConfig, fallback: string): string => {
    const v = source[key];
    return isValidHexColor(v) ? v.trim().toUpperCase() : fallback;
  };

  const rawFeatures = Array.isArray(source.features) ? source.features : [];
  const features: HomepageFeature[] = DEFAULT_HOMEPAGE_FEATURES.map((def, idx) => {
    const candidate = rawFeatures[idx] as Record<string, unknown> | undefined;
    const title =
      typeof candidate?.title === "string" && candidate.title.trim()
        ? candidate.title.trim()
        : def.title;
    const desc =
      typeof candidate?.desc === "string" && candidate.desc.trim()
        ? candidate.desc.trim()
        : def.desc;
    return { title, desc };
  });

  const rawUrl = typeof source.appDownloadUrl === "string" ? source.appDownloadUrl.trim() : "";

  return {
    heroBadge: str("heroBadge", DEFAULT_HOMEPAGE_CONFIG.heroBadge),
    heroTitlePrefix: str("heroTitlePrefix", DEFAULT_HOMEPAGE_CONFIG.heroTitlePrefix),
    heroTitleHighlight: str("heroTitleHighlight", DEFAULT_HOMEPAGE_CONFIG.heroTitleHighlight),
    heroSubtitle: str("heroSubtitle", DEFAULT_HOMEPAGE_CONFIG.heroSubtitle),
    primaryCtaLabel: str("primaryCtaLabel", DEFAULT_HOMEPAGE_CONFIG.primaryCtaLabel),
    secondaryCtaLabel: str("secondaryCtaLabel", DEFAULT_HOMEPAGE_CONFIG.secondaryCtaLabel),
    heroCardTitle: str("heroCardTitle", DEFAULT_HOMEPAGE_CONFIG.heroCardTitle),
    heroCardSubtitle: str("heroCardSubtitle", DEFAULT_HOMEPAGE_CONFIG.heroCardSubtitle),
    features,
    primaryColor: hex("primaryColor", DEFAULT_HOMEPAGE_CONFIG.primaryColor),
    accentColor: hex("accentColor", DEFAULT_HOMEPAGE_CONFIG.accentColor),
    heroFromColor: hex("heroFromColor", DEFAULT_HOMEPAGE_CONFIG.heroFromColor),
    heroToColor: hex("heroToColor", DEFAULT_HOMEPAGE_CONFIG.heroToColor),
    pageBackgroundColor: hex("pageBackgroundColor", DEFAULT_HOMEPAGE_CONFIG.pageBackgroundColor),
    appDownloadEnabled: Boolean(source.appDownloadEnabled) && isValidHttpUrl(rawUrl),
    appDownloadUrl: isValidHttpUrl(rawUrl) ? rawUrl : "",
    appDownloadLabel: str("appDownloadLabel", DEFAULT_HOMEPAGE_CONFIG.appDownloadLabel),
    appVersionLabel: str("appVersionLabel", DEFAULT_HOMEPAGE_CONFIG.appVersionLabel),
    appReleaseNotes: str("appReleaseNotes", DEFAULT_HOMEPAGE_CONFIG.appReleaseNotes),
    updatedAt
  };
}
