const DEFAULT_SITE_URL = "https://www.ibkhabudget.com.ng";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || DEFAULT_SITE_URL
).replace(/\/+$/, "");

export const SITE_NAME = "IBKHABUDGET";
export const SITE_TITLE = "IBKHABUDGET — Business Accounting, POS & Stock Manager";
export const SITE_DESCRIPTION =
  "Track sales, manage inventory, record expenses, follow up customer debts, and view profit reports in real time on Web and Android. Built for small and growing businesses in Nigeria.";

export const SITE_KEYWORDS = [
  "IBKHABUDGET",
  "ibkhabudget.com.ng",
  "business management app Nigeria",
  "POS software Nigeria",
  "inventory management Nigeria",
  "small business accounting Nigeria",
  "bookkeeping app for shops",
  "sales and expense tracker",
  "customer debt ledger app",
  "profit and loss report app",
  "SME bookkeeping Web and Android",
  "shop record keeping app"
];

export function buildSiteStructuredData() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/ibkha-logo.jpg`
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      alternateName: "IBKHABUDGET Business Manager",
      url: SITE_URL
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Android",
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "NGN"
      }
    }
  ];
}
