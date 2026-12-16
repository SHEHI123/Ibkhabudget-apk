import { App, cert, getApps, initializeApp } from "firebase-admin/app";
import { Auth, getAuth } from "firebase-admin/auth";
import { FieldValue, Firestore, getFirestore } from "firebase-admin/firestore";

export const DEFAULT_FIREBASE_PROJECT_ID = "gen-lang-client-0468854742";
export const DEFAULT_FIRESTORE_DATABASE_ID =
  "ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4";

export interface FirebaseAdminState {
  configured: boolean;
  projectId: string;
  databaseId: string;
  db: Firestore | null;
  auth: Auth | null;
  configError?: string;
}

interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const globalForFirebase = globalThis as unknown as {
  __ibkhaWebFirebaseApp?: App;
  __ibkhaWebFirestoreMap?: Map<string, Firestore>;
  __ibkhaWebSeeded?: boolean;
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
      configError:
        "Firebase Admin credentials are not configured on customer-web server environment variables."
    };
  }

  const projectId =
    creds?.projectId ??
    (process.env.FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID).trim();

  try {
    let app =
      globalForFirebase.__ibkhaWebFirebaseApp ??
      getApps().find((a) => a.name === "ibkhabudget-web-admin");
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
            "ibkhabudget-web-admin"
          )
        : initializeApp({ projectId }, "ibkhabudget-web-admin");
      globalForFirebase.__ibkhaWebFirebaseApp = app;
    }

    if (!globalForFirebase.__ibkhaWebFirestoreMap) {
      globalForFirebase.__ibkhaWebFirestoreMap = new Map<string, Firestore>();
    }

    let db = globalForFirebase.__ibkhaWebFirestoreMap.get(databaseId);
    if (!db) {
      db = getFirestore(app, databaseId);
      try {
        db.settings({ ignoreUndefinedProperties: true, preferRest: true });
      } catch {
        // ignore if already configured
      }
      globalForFirebase.__ibkhaWebFirestoreMap.set(databaseId, db);
    }

    return {
      configured: true,
      projectId,
      databaseId,
      db,
      auth: getAuth(app)
    };
  } catch (err) {
    return {
      configured: false,
      projectId,
      databaseId,
      db: null,
      auth: null,
      configError:
        err instanceof Error
          ? `Firebase Admin initialization error: ${err.message}`
          : "Firebase Admin initialization failed."
    };
  }
}

export async function ensureCoreSeedData(db: Firestore): Promise<void> {
  if (globalForFirebase.__ibkhaWebSeeded) return;

  const plansSnap = await db.collection("subscription_plans").limit(1).get();
  if (plansSnap.empty) {
    const defaultPlans = [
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
        featuresSummary:
          "Up to 20 products, 1 shop, 1 branch, 2 staff, 5 monthly PDF/Excel exports, full core POS & ledger"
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
        featuresSummary:
          "Up to 500 products, 2 branches, 5 staff, 50 monthly PDF/Excel reports, debt management, cloud sync"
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
        featuresSummary:
          "Unlimited products & exports, 3 shops, 5 branches, 20 staff roles, barcode scanner, supplier ledger"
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
        featuresSummary:
          "Up to 10 shops, unlimited branches & staff, unlimited exports, advanced permissions, priority support"
      }
    ];
    const batch = db.batch();
    for (const plan of defaultPlans) {
      batch.set(db.collection("subscription_plans").doc(plan.code), {
        ...plan,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await batch.commit();
  }

  globalForFirebase.__ibkhaWebSeeded = true;
}
