import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  indexedDBLocalPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect
} from "firebase/auth";
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager
} from "firebase/firestore";

export const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || "gen-lang-client-0468854742";

export const FIRESTORE_DATABASE_ID =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID?.trim() ||
  "ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4";

const LOCAL_WEB_CONFIG_KEY = "ibkha_firebase_web_config";

function cleanConfigValue(raw?: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/^(apiKey|appId)\s*:\s*/i, "")
    .replace(/,+$/, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

function readBrowserOverride(): { apiKey?: string; appId?: string } {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_WEB_CONFIG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { apiKey?: unknown; appId?: unknown };
    return {
      apiKey: cleanConfigValue(parsed.apiKey),
      appId: cleanConfigValue(parsed.appId)
    };
  } catch {
    return {};
  }
}

export function hasBrowserFirebaseOverride(): boolean {
  const override = readBrowserOverride();
  return Boolean(override.apiKey);
}

function getEffectiveFirebaseConfig() {
  const override = readBrowserOverride();
  const envApiKey = cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
  const envAppId = cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_APP_ID);
  return {
    apiKey: envApiKey || override.apiKey || "",
    authDomain:
      cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN) ||
      `${FIREBASE_PROJECT_ID}.firebaseapp.com`,
    projectId: FIREBASE_PROJECT_ID,
    storageBucket:
      cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) ||
      `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
    messagingSenderId:
      cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID) || "41477533936",
    appId: envAppId || override.appId || ""
  };
}

export function saveBrowserFirebaseConfig(apiKey: string, appId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    LOCAL_WEB_CONFIG_KEY,
    JSON.stringify({
      apiKey: cleanConfigValue(apiKey),
      appId: cleanConfigValue(appId)
    })
  );
}

export function clearBrowserFirebaseConfig(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LOCAL_WEB_CONFIG_KEY);
}

export function isFirebaseWebConfigured(): boolean {
  const cfg = getEffectiveFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.apiKey.startsWith("AIza") && cfg.projectId);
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
  if (!firebaseConfig.apiKey || !firebaseConfig.apiKey.startsWith("AIza") || !firebaseConfig.projectId) {
    return { configured: false, app: null, auth: null, db: null };
  }

  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
    // Prefer IndexedDB persistence with localStorage fallback for mobile/partitioned browsers
    setPersistence(cachedAuth, indexedDBLocalPersistence).catch(() => {
      if (cachedAuth) {
        setPersistence(cachedAuth, browserLocalPersistence).catch(() => {});
      }
    });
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
      try {
        cachedDb = initializeFirestore(
          cachedApp,
          { localCache: memoryLocalCache() },
          FIRESTORE_DATABASE_ID
        );
      } catch {
        cachedDb = getFirestore(cachedApp, FIRESTORE_DATABASE_ID);
      }
    }
  }

  return {
    configured: true,
    app: cachedApp,
    auth: cachedAuth,
    db: cachedDb
  };
}

export async function hashPinSha256(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return "";
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(clean);
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Pure JS fallback when running over non-HTTPS local preview
  let h1 = 0x811c9dc5;
  for (let i = 0; i < clean.length; i += 1) {
    h1 ^= clean.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

export function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export function isAuthDomainSameOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const authDomain = getEffectiveFirebaseConfig().authDomain.trim().toLowerCase();
  return Boolean(authDomain && authDomain === window.location.hostname.trim().toLowerCase());
}

/**
 * Signs in with Google using popup first, falling back to redirect ONLY when the
 * auth handler is proxied same-origin (so storage-partitioned browsers never
 * fail with "missing initial state").
 */
export async function signInWithGoogle(auth: Auth): Promise<void> {
  const provider = createGoogleProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code ?? "")
        : "";
    if (code === "auth/popup-blocked" && isAuthDomainSameOrigin()) {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(auth: Auth): Promise<void> {
  try {
    await getRedirectResult(auth);
  } catch {
    // Redirect errors are handled when user retries sign-in explicitly
  }
}

export function friendlyFirebaseError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  const message = err instanceof Error ? err.message : String(err ?? "Unknown error");

  if (code === "auth/api-key-not-valid" || message.includes("api-key-not-valid")) {
    return "Invalid Firebase Web API key. Check that NEXT_PUBLIC_FIREBASE_API_KEY in Vercel is the unrestricted Web API key (starts with AIza...) without quotes, then Redeploy.";
  }

  if (
    code === "auth/missing-initial-state" ||
    message.toLowerCase().includes("missing initial state")
  ) {
    return "Your browser cleared or blocked the sign-in session. Please disable strict tracking protection for ibkhabudget.com.ng, open the site directly in Chrome or Safari (not inside WhatsApp/in-app browser), or sign in with Email & Password.";
  }

  switch (code) {
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing.";
    case "auth/popup-blocked":
      return "Browser blocked the Google sign-in popup. Please allow popups for ibkhabudget.com.ng and try again.";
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
