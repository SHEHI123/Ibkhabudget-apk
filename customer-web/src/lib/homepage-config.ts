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
}

export const DEFAULT_HOMEPAGE_FEATURES: HomepageFeature[] = [
  {
    title: "Fast POS & Quotes",
    desc: "Sell via Cash, Transfer, Card, or Credit and print branded receipts in seconds."
  },
  {
    title: "Smart Stock & Reorder",
    desc: "Monitor stock levels, wholesale prices, CSV imports, and expiry alerts."
  },
  {
    title: "Cash Shifts & Debts",
    desc: "Reconcile daily drawer Z-Reports, customer credit, and supplier payments."
  },
  {
    title: "Live Profit & Targets",
    desc: "Track daily sales goals, net margins, expenses, and branch P&L live."
  },
  {
    title: "PDF & Excel Packs",
    desc: "Export clean PDF reports, Excel workbooks, and VAT audit logs anytime."
  },
  {
    title: "6 Staff Roles & PIN",
    desc: "Assign branch permissions and switch counter cashiers with a 4-digit PIN."
  }
];

export const DEFAULT_HOMEPAGE_CONFIG: HomepageConfig = {
  heroBadge: "SIMPLE BUSINESS CONTROL",
  heroTitlePrefix: "Run your business.",
  heroTitleHighlight: "Grow with clarity.",
  heroSubtitle:
    "Manage sales, inventory, expenses, and profit targets in one simple app synced across phone and laptop.",
  primaryCtaLabel: "Start Free",
  secondaryCtaLabel: "Sign In",
  heroCardTitle: "Live Control Center",
  heroCardSubtitle:
    "Sell in-store on Android and track stock, expenses, and profits from any browser.",
  features: DEFAULT_HOMEPAGE_FEATURES,
  primaryColor: "#123C2D",
  accentColor: "#16A36A",
  heroFromColor: "#0A281D",
  heroToColor: "#0E3124",
  pageBackgroundColor: "#F4F7F5",
  appDownloadEnabled: false,
  appDownloadUrl: "",
  appDownloadLabel: "Download Android App",
  appVersionLabel: "Android APK",
  appReleaseNotes:
    "Fast barcode POS, offline sync, and instant alerts on your Android phone."
};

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

export function normalizeHomepageConfig(raw?: Record<string, unknown> | null): HomepageConfig {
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
    appReleaseNotes: str("appReleaseNotes", DEFAULT_HOMEPAGE_CONFIG.appReleaseNotes)
  };
}
