import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  setPersistence
} from "firebase/auth";
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "firebase/firestore";

export const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || "gen-lang-client-0468854742";

export const FIRESTORE_DATABASE_ID =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID?.trim() ||
  "ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4";

const LOCAL_WEB_CONFIG_KEY = "ibkha_firebase_web_config";

function readBrowserOverride(): { apiKey?: string; appId?: string } {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_WEB_CONFIG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { apiKey?: unknown; appId?: unknown };
    return {
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
      appId: typeof parsed.appId === "string" ? parsed.appId.trim() : ""
    };
  } catch {
    return {};
  }
}

function getEffectiveFirebaseConfig() {
  const override = readBrowserOverride();
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || override.apiKey || "",
    authDomain:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ||
      `${FIREBASE_PROJECT_ID}.firebaseapp.com`,
    projectId: FIREBASE_PROJECT_ID,
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() ||
      `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || "41477533936",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || override.appId || ""
  };
}

export function saveBrowserFirebaseConfig(apiKey: string, appId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    LOCAL_WEB_CONFIG_KEY,
    JSON.stringify({ apiKey: apiKey.trim(), appId: appId.trim() })
  );
}

export function isFirebaseWebConfigured(): boolean {
  const cfg = getEffectiveFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.projectId);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseClient(): {
  configured: boolean;
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
} {
  if (typeof window === "undefined") {
    return { configured: isFirebaseWebConfigured(), app: null, auth: null, db: null };
  }
  const firebaseConfig = getEffectiveFirebaseConfig();
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    return { configured: false, app: null, auth: null, db: null };
  }

  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
    setPersistence(cachedAuth, browserLocalPersistence).catch(() => {});
  }
  if (!cachedDb) {
    try {
      cachedDb = initializeFirestore(
        cachedApp,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager()
          })
        },
        FIRESTORE_DATABASE_ID
      );
    } catch {
      cachedDb = getFirestore(cachedApp, FIRESTORE_DATABASE_ID);
    }
  }

  return {
    configured: true,
    app: cachedApp,
    auth: cachedAuth,
    db: cachedDb
  };
}

export function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export function friendlyFirebaseError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  const message = err instanceof Error ? err.message : String(err ?? "Unknown error");

  switch (code) {
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing.";
    case "auth/popup-blocked":
      return "Browser blocked the Google sign-in popup. Please allow popups or try again.";
    case "auth/unauthorized-domain":
      return "This domain is not yet listed under Firebase Console -> Authentication -> Authorized domains.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not enabled in Firebase Authentication Console. Use Continue with Google or enable Email/Password.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. If you created your account on Android with Google, click Continue with Google.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Sign in or use Continue with Google.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "permission-denied":
      return "Permission denied by security rules. Ensure you are signed into the owning account.";
    case "unavailable":
      return "You appear to be offline. Changes are saved locally and will sync when back online.";
    default:
      return message;
  }
}
