import { FirebaseApp, deleteApp, getApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  indexedDBLocalPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile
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

function cleanAuthDomain(raw?: unknown): string {
  const cleaned = cleanConfigValue(raw)
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .trim()
    .toLowerCase();
  if (!cleaned) return "";
  if (typeof window !== "undefined") {
    const host = window.location.hostname.trim().toLowerCase();
    const stripWww = (h: string) => h.replace(/^www\./, "");
    if (host && stripWww(host) === stripWww(cleaned)) {
      return host;
    }
  }
  return cleaned;
}

function getEffectiveFirebaseConfig() {
  const override = readBrowserOverride();
  const envApiKey = cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
  const envAppId = cleanConfigValue(process.env.NEXT_PUBLIC_FIREBASE_APP_ID);
  return {
    apiKey: envApiKey || override.apiKey || "",
    authDomain:
      cleanAuthDomain(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN) ||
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
let authPersistenceReady: Promise<void> = Promise.resolve();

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
    const authInstance = cachedAuth;
    authPersistenceReady = setPersistence(authInstance, indexedDBLocalPersistence)
      .catch(() => setPersistence(authInstance, browserLocalPersistence))
      .catch(() => {});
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

export function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile|SamsungBrowser|CriOS|FxiOS|WhatsApp|FBAN|FBAV|Instagram/i.test(
    ua
  );
}

/**
 * Starts full-page Google Sign-In redirect (safe against "missing initial state"
 * when authDomain is proxied same-origin on the website's own domain).
 */
export async function signInWithGoogleRedirect(auth: Auth): Promise<void> {
  await authPersistenceReady;
  const provider = createGoogleProvider();
  await signInWithRedirect(auth, provider);
}

/**
 * Signs in with Google:
 * - On mobile browsers with same-origin authDomain: uses full-page redirect directly
 *   (avoids mobile Chrome/Safari popup-closed-by-user errors and avoids missing initial state).
 * - Otherwise: uses popup first, falling back to redirect on popup-blocked/cancelled
 *   when authDomain is proxied same-origin.
 * Returns true if sign-in completed immediately (popup), false if page is redirecting.
 */
export async function signInWithGoogle(auth: Auth): Promise<boolean> {
  await authPersistenceReady;
  const provider = createGoogleProvider();
  const sameOrigin = isAuthDomainSameOrigin();

  if (sameOrigin && isMobileBrowser()) {
    await signInWithRedirect(auth, provider);
    return false;
  }

  try {
    await signInWithPopup(auth, provider);
    return true;
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code ?? "")
        : "";
    if (
      sameOrigin &&
      (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request")
    ) {
      await signInWithRedirect(auth, provider);
      return false;
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(auth: Auth): Promise<string | null> {
  await authPersistenceReady;
  try {
    await getRedirectResult(auth);
    return null;
  } catch (err) {
    return friendlyFirebaseError(err);
  }
}

/**
 * Creates a Firebase Auth email/password account for a staff member using an isolated
 * secondary Firebase App instance so the currently signed-in owner is never logged out.
 * Never persists the password anywhere in Firestore or browser storage.
 */
export async function createStaffAuthUserSecondary(
  staffName: string,
  staffEmail: string,
  password: string
): Promise<string> {
  const firebaseConfig = getEffectiveFirebaseConfig();
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    throw new Error("Firebase is not configured.");
  }
  const tempAppName = `ibkha-staff-creator-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, tempAppName);
  try {
    const secondaryAuth = getAuth(secondaryApp);
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      staffEmail.trim().toLowerCase(),
      password
    );
    const uid = cred.user.uid;
    if (staffName.trim()) {
      await updateProfile(cred.user, { displayName: staffName.trim().slice(0, 120) }).catch(() => {});
    }
    await signOut(secondaryAuth).catch(() => {});
    return uid;
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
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
      return isAuthDomainSameOrigin()
        ? "Sign-in window was closed before completing. Tap 'Use full-page Google Sign-In' below instead, or sign in with Email & Password."
        : "Sign-in window was closed before completing. If you are on a phone browser, set NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=ibkhabudget.com.ng in Vercel (after adding the redirect URI in Google Cloud) and redeploy, or sign in with Email & Password.";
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
