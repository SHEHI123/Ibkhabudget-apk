"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  updateProfile
} from "firebase/auth";
import { ArrowLeft, Loader2, UserPlus } from "lucide-react";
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

export default function RegisterPage() {
  const router = useRouter();
  const { configured, firebaseUser, businesses, authLoading, businessesLoaded, notify } =
    useWorkspace();
  const [fullName, setFullName] = useState("");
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

  async function handleGoogleSignup() {
    const client = getFirebaseClient();
    if (!client.auth) return;
    setError(null);
    setShowRedirectFallback(false);
    setBusy(true);
    try {
      const completed = await signInWithGoogle(client.auth);
      if (completed) {
        notify("Google account connected!", "success");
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

  async function handleGoogleRedirectSignup() {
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

  async function handleEmailRegister(e: React.FormEvent) {
    e.preventDefault();
    const client = getFirebaseClient();
    if (!client.auth) return;
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(client.auth, email.trim(), password);
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }
      notify("Account created!", "success");
      router.replace("/onboarding");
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
                <h1 className="font-display text-xl font-bold">Create Account</h1>
                <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                  Start your Free IBKHABUDGET business workspace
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
                    onClick={handleGoogleRedirectSignup}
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
              onClick={handleGoogleSignup}
              className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-semibold text-brand-text shadow-sm hover:bg-brand-surfaceTint disabled:opacity-60 dark:border-brand-darkBorder dark:bg-brand-darkSurfaceVariant dark:text-white"
            >
              Continue with Google (Matches Android App)
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-brand-muted dark:text-brand-darkMuted">
              <div className="h-px flex-1 bg-brand-border dark:bg-brand-darkBorder" />
              <span>OR REGISTER WITH EMAIL</span>
              <div className="h-px flex-1 bg-brand-border dark:bg-brand-darkBorder" />
            </div>

            <form onSubmit={handleEmailRegister} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Ibrahim Musa"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Email Address *</label>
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
                <label className="mb-1 block text-xs font-semibold">Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-emerald px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Create Account
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-brand-muted dark:text-brand-darkMuted">
              Already have an account?{" "}
              <Link href="/login" className="font-semibold text-brand-emerald hover:underline">
                Sign In
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
