import { App, cert, getApps, initializeApp } from "firebase-admin/app";
import { Auth, getAuth } from "firebase-admin/auth";
import { FieldValue, Firestore, Timestamp, getFirestore } from "firebase-admin/firestore";
import { Messaging, getMessaging } from "firebase-admin/messaging";

export const DEFAULT_FIREBASE_PROJECT_ID = "gen-lang-client-0468854742";
export const DEFAULT_FIRESTORE_DATABASE_ID =
  "ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4";

export interface FirebaseAdminState {
  configured: boolean;
  projectId: string;
  databaseId: string;
  db: Firestore | null;
  auth: Auth | null;
  messaging: Messaging | null;
  configError?: string;
}

interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const globalForFirebase = globalThis as unknown as {
  __ibkhaFirebaseApp?: App;
  __ibkhaFirestoreMap?: Map<string, Firestore>;
  __ibkhaSeeded?: boolean;
};

function cleanPrivateKey(raw: string): string {
  let cleaned = raw.trim().replace(/^["']|["']$/g, "").trim();
  if (cleaned && !cleaned.includes("BEGIN PRIVATE KEY") && /^[A-Za-z0-9+/=\r\n]+$/.test(cleaned)) {
    const decoded = Buffer.from(cleaned.replace(/\s+/g, ""), "base64").toString("utf8");
    if (decoded.includes("BEGIN PRIVATE KEY")) {
      cleaned = decoded;
    }
  }
  cleaned = cleaned
    .replace(/\\\\r\\\\n/g, "\n")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .trim();

  const pemMatch = cleaned.match(
    /-----BEGIN ([A-Z ]*PRIVATE KEY)-----([\s\S]*?)-----END ([A-Z ]*PRIVATE KEY)-----/
  );
  if (pemMatch) {
    const label = pemMatch[1];
    const body = pemMatch[2].replace(/\s+/g, "");
    const lines = body.match(/.{1,64}/g)?.join("\n") ?? body;
    return `-----BEGIN ${label}-----\n${lines}\n-----END ${label}-----\n`;
  }

  return cleaned;
}

function tryParseJsonLoose(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // Handle service account JSON pasted with unescaped newlines inside quoted strings
    const escapedNewlines = raw.replace(/\r?\n/g, "\\n");
    return JSON.parse(escapedNewlines) as Record<string, unknown>;
  }
}

function parseServiceAccountFromEnv(): {
  creds: ParsedServiceAccount | null;
  error?: string;
} {
  const jsonEnv = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? "").trim();
  const rawPrivateKeyEnv = (process.env.FIREBASE_PRIVATE_KEY ?? "").trim();
  const candidateJson = jsonEnv || (rawPrivateKeyEnv.startsWith("{") ? rawPrivateKeyEnv : "");

  if (candidateJson) {
    try {
      const normalized = candidateJson.startsWith("{")
        ? candidateJson
        : Buffer.from(candidateJson, "base64").toString("utf8");
      const parsed = tryParseJsonLoose(normalized);
      const projectId = String(
        parsed.project_id ?? process.env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID
      ).trim();
      const clientEmail = String(
        parsed.client_email ?? process.env.FIREBASE_CLIENT_EMAIL ?? ""
      ).trim();
      const privateKey = cleanPrivateKey(String(parsed.private_key ?? ""));
      if (!clientEmail || !privateKey.includes("BEGIN PRIVATE KEY")) {
        return {
          creds: null,
          error: "Service account JSON is missing a valid client_email or PEM private_key."
        };
      }
      return { creds: { projectId, clientEmail, privateKey } };
    } catch (err) {
      return {
        creds: null,
        error: `Invalid Firebase service account JSON: ${
          err instanceof Error ? err.message : "parse error"
        }`
      };
    }
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID).trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? "").trim();

  if (!clientEmail || !rawPrivateKeyEnv) {
    return { creds: null };
  }

  const privateKey = cleanPrivateKey(rawPrivateKeyEnv);
  if (!privateKey.includes("BEGIN PRIVATE KEY") || !privateKey.includes("END PRIVATE KEY")) {
    return {
      creds: null,
      error:
        "FIREBASE_PRIVATE_KEY must be the full PEM private_key starting with -----BEGIN PRIVATE KEY----- and ending with -----END PRIVATE KEY-----."
    };
  }

  return { creds: { projectId, clientEmail, privateKey } };
}

export function getFirebaseAdmin(): FirebaseAdminState {
  if (typeof window !== "undefined") {
    throw new Error("getFirebaseAdmin must only be called on the server");
  }

  const databaseId =
    (process.env.FIREBASE_DATABASE_ID ?? DEFAULT_FIRESTORE_DATABASE_ID).trim() ||
    DEFAULT_FIRESTORE_DATABASE_ID;
  const emulatorHost = (process.env.FIRESTORE_EMULATOR_HOST ?? "").trim();
  const { creds, error } = parseServiceAccountFromEnv();

  if (error) {
    return {
      configured: false,
      projectId: process.env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID,
      databaseId,
      db: null,
      auth: null,
      messaging: null,
      configError: error
    };
  }

  if (!creds && !emulatorHost) {
    return {
      configured: false,
      projectId: process.env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID,
      databaseId,
      db: null,
      auth: null,
      messaging: null,
      configError:
        "Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_JSON) in server environment variables."
    };
  }

  const projectId =
    creds?.projectId ??
    (process.env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID).trim();

  try {
    let app = globalForFirebase.__ibkhaFirebaseApp ?? getApps().find((a) => a.name === "ibkhabudget-admin");
    if (!app) {
      app = creds
        ? initializeApp(
            {
              credential: cert({
                projectId: creds.projectId,
                clientEmail: creds.clientEmail,
                privateKey: creds.privateKey
              }),
              projectId: creds.projectId
            },
            "ibkhabudget-admin"
          )
        : initializeApp({ projectId }, "ibkhabudget-admin");
      globalForFirebase.__ibkhaFirebaseApp = app;
    }

    if (!globalForFirebase.__ibkhaFirestoreMap) {
      globalForFirebase.__ibkhaFirestoreMap = new Map<string, Firestore>();
    }

    let db = globalForFirebase.__ibkhaFirestoreMap.get(databaseId);
    if (!db) {
      db = getFirestore(app, databaseId);
      try {
        db.settings({ ignoreUndefinedProperties: true, preferRest: true });
      } catch {
        // ignore if already configured
      }
      globalForFirebase.__ibkhaFirestoreMap.set(databaseId, db);
    }

    return {
      configured: true,
      projectId,
      databaseId,
      db,
      auth: getAuth(app),
      messaging: getMessaging(app)
    };
  } catch (err) {
    return {
      configured: false,
      projectId,
      databaseId,
      db: null,
      auth: null,
      messaging: null,
      configError:
        err instanceof Error
          ? `Firebase Admin initialization error: ${err.message}`
          : "Firebase Admin initialization failed."
    };
  }
}

export function toIso(value: unknown, fallback?: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function") {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      // fall through
    }
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? (fallback ?? new Date(0).toISOString()) : value.toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const num = Number(value);
    if (!Number.isNaN(num) && /^\d{10,15}$/.test(value.trim())) {
      return new Date(num).toISOString();
    }
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return fallback ?? new Date().toISOString();
}

export function toIsoOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return toIso(value);
}

export function toEpochMs(value: unknown, fallback = Date.now()): number {
  if (value instanceof Timestamp) return value.toDate().getTime();
  if (value && typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function") {
    try {
      return (value as { toDate: () => Date }).toDate().getTime();
    } catch {
      return fallback;
    }
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

export const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    code: "FREE",
    name: "Free Plan",
    monthlyPriceMinor: 0,
    annualPriceMinor: 0,
    maxProducts: 20,
    maxBusinesses: 1,
    maxBranches: 1,
    maxStaff: 2,
    monthlyExportLimit: 5,
    featureBulkImport: false,
    featureQuotes: false,
    featureWholesale: false,
    featureStarterReports: false,
    featureCashShifts: false,
    featureAutoReorder: false,
    featureDeepAnalytics: false,
    featureBranchTransfers: false,
    featureAuditExport: false,
    featuresSummary:
      "Up to 20 products, 1 shop, 1 branch, 2 staff, 5 monthly PDF/Excel exports, full core POS & P&L ledger"
  },
  {
    code: "STARTER",
    name: "Starter Plan",
    monthlyPriceMinor: 200000,
    annualPriceMinor: 2000000,
    maxProducts: 500,
    maxBusinesses: 1,
    maxBranches: 2,
    maxStaff: 5,
    monthlyExportLimit: 50,
    featureBulkImport: true,
    featureQuotes: true,
    featureWholesale: true,
    featureStarterReports: true,
    featureCashShifts: false,
    featureAutoReorder: false,
    featureDeepAnalytics: false,
    featureBranchTransfers: false,
    featureAuditExport: false,
    featuresSummary:
      "500 products, 2 branches, 5 staff, 50 exports, CSV import, Proforma Quotes, Wholesale & Tax/Aging reports"
  },
  {
    code: "PROFESSIONAL",
    name: "Professional Plan",
    monthlyPriceMinor: 500000,
    annualPriceMinor: 5000000,
    maxProducts: -1,
    maxBusinesses: 3,
    maxBranches: 5,
    maxStaff: 20,
    monthlyExportLimit: -1,
    featureBulkImport: true,
    featureQuotes: true,
    featureWholesale: true,
    featureStarterReports: true,
    featureCashShifts: true,
    featureAutoReorder: true,
    featureDeepAnalytics: true,
    featureBranchTransfers: false,
    featureAuditExport: false,
    featuresSummary:
      "Unlimited products & exports, 3 shops, 5 branches, 20 staff, Cash Shifts Z-Report, Auto Reorder & Deep Analytics"
  },
  {
    code: "BUSINESS_PLUS",
    name: "Business Plus",
    monthlyPriceMinor: 1000000,
    annualPriceMinor: 10000000,
    maxProducts: -1,
    maxBusinesses: 10,
    maxBranches: -1,
    maxStaff: -1,
    monthlyExportLimit: -1,
    featureBulkImport: true,
    featureQuotes: true,
    featureWholesale: true,
    featureStarterReports: true,
    featureCashShifts: true,
    featureAutoReorder: true,
    featureDeepAnalytics: true,
    featureBranchTransfers: true,
    featureAuditExport: true,
    featuresSummary:
      "10 shops, unlimited branches & staff, Branch Transfers, Multi-Shop Executive Rollup & Accountant Audit Pack"
  }
] as const;

export function getDefaultPlanByCode(code: string) {
  const upper = code.toUpperCase();
  return DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.code === upper) ?? DEFAULT_SUBSCRIPTION_PLANS[0];
}

export async function ensureCoreSeedData(db: Firestore): Promise<void> {
  if (globalForFirebase.__ibkhaSeeded) return;

  const [plansSnap, settingsSnap] = await Promise.all([
    db.collection("subscription_plans").limit(1).get(),
    db.collection("platform_settings").doc("global").get()
  ]);

  const tasks: Array<Promise<unknown>> = [];

  if (plansSnap.empty) {
    const batch = db.batch();
    for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
      batch.set(db.collection("subscription_plans").doc(plan.code), {
        ...plan,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    tasks.push(batch.commit());
  }

  if (!settingsSnap.exists) {
    tasks.push(
      db.collection("platform_settings").doc("global").set({
        key: "global",
        platformName: "IBKHABUDGET",
        tagline: "SMART BUSINESS. BETTER CONTROL.",
        supportEmail: "support@ibkhabudget.com",
        defaultCurrency: "NGN",
        maintenanceMode: false,
        allowNewRegistrations: true,
        payvesselEnabled: true,
        payvesselMode: "LIVE",
        payvesselPublicKey: "",
        payvesselBusinessId: "",
        webhookBaseUrl: "",
        autoWebhookEnabled: true,
        gracePeriodDays: 5,
        backupRetentionDays: 30,
        fcmNotificationsEnabled: true,
        updatedAt: FieldValue.serverTimestamp()
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  globalForFirebase.__ibkhaSeeded = true;
}
