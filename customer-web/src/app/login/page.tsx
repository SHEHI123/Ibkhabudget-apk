"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { ArrowLeft, Loader2, LogIn } from "lucide-react";
import { BrandLogoMark, FirebaseNotConfiguredNotice } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  clearBrowserFirebaseConfig,
  friendlyFirebaseError,
  getFirebaseClient,
  hasBrowserFirebaseOverride,
  isAuthDomainSameOrigin,
  signInWithGoogle,
  signInWithGoogleRedirect
} from "@/lib/firebase";

export default function LoginPage() {
  const router = useRouter();
  const { configured, firebaseUser, businesses, authLoading, businessesLoaded, notify } =
    useWorkspace();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRedirectFallback, setShowRedirectFallback] = useState(false);

  useEffect(() => {
    router.prefetch("/app");
    router.prefetch("/onboarding");
  }, [router]);

  useEffect(() => {
    if (authLoading || !firebaseUser) return;
    if (businesses.length > 0) {
      router.replace("/app");
    } else if (businessesLoaded) {
      router.replace("/onboarding");
    }
  }, [authLoading, firebaseUser, businessesLoaded, businesses.length, router]);

  async function handleGoogleLogin() {
    const client = getFirebaseClient();
    if (!client.auth) return;
    setError(null);
    setShowRedirectFallback(false);
    setBusy(true);
    try {
      const completed = await signInWithGoogle(client.auth);
      if (completed) {
        notify("Signed in with Google!", "success");
      }
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code ?? "")
          : "";
      if (
        isAuthDomainSameOrigin() &&
        (code === "auth/popup-closed-by-user" || code === "auth/popup-blocked")
      ) {
        setShowRedirectFallback(true);
      }
      setError(friendlyFirebaseError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleRedirectLogin() {
    const client = getFirebaseClient();
    if (!client.auth) return;
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogleRedirect(client.auth);
    } catch (err) {
      setError(friendlyFirebaseError(err));
      setBusy(false);
    }
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    const client = getFirebaseClient();
    if (!client.auth) return;
    setError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(client.auth, email.trim(), password);
      notify("Welcome back!", "success");
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-brand-bg px-4 py-10 dark:bg-brand-darkBg">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-muted hover:text-brand-deep dark:text-brand-darkMuted dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </Link>

        {!configured ? (
          <FirebaseNotConfiguredNotice />
        ) : firebaseUser ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-brand-emerald" />
            <p className="mt-3 text-sm font-semibold text-brand-deep dark:text-white">
              Opening your dashboard...
            </p>
          </div>
        ) : (
          <div className="min-w-0 rounded-2xl border border-brand-border bg-white p-5 shadow-lg dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:p-7">
            <div className="flex items-center gap-3">
              <div className="shrink-0">
                <BrandLogoMark size={44} />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xl font-bold">Welcome Back</h1>
                <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                  Sign in with your IBKHABUDGET account
                </p>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                <p>{error}</p>
                {showRedirectFallback && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleRedirectLogin}
                    className="mt-2 font-bold text-brand-emerald underline disabled:opacity-60"
                  >
                    Use full-page Google Sign-In instead
                  </button>
                )}
                {hasBrowserFirebaseOverride() && (
                  <button
                    type="button"
                    onClick={() => {
                      clearBrowserFirebaseConfig();
                      window.location.reload();
                    }}
                    className="mt-2 block font-bold underline"
                  >
                    Reset saved browser keys
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleLogin}
              className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-semibold text-brand-text shadow-sm hover:bg-brand-surfaceTint disabled:opacity-60 dark:border-brand-darkBorder dark:bg-brand-darkSurfaceVariant dark:text-white"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              Continue with Google (Recommended)
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-brand-muted dark:text-brand-darkMuted">
              <div className="h-px flex-1 bg-brand-border dark:bg-brand-darkBorder" />
              <span>OR SIGN IN WITH EMAIL</span>
              <div className="h-px flex-1 bg-brand-border dark:bg-brand-darkBorder" />
            </div>

            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@business.com"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold">Password</label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-brand-emerald hover:underline"
                  >
                    Forgot Password?
                  </Link>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-deep px-4 py-3 text-sm font-semibold text-white hover:bg-brand-deepHover disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                Sign In
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-brand-muted dark:text-brand-darkMuted">
              New to IBKHABUDGET?{" "}
              <Link href="/register" className="font-semibold text-brand-emerald hover:underline">
                Create an Account
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
