"use client";

import React, { useState } from "react";
import Link from "next/link";
import { sendPasswordResetEmail } from "firebase/auth";
import { ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { BrandLogoMark, FirebaseNotConfiguredNotice } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError, getFirebaseClient } from "@/lib/firebase";

export default function ForgotPasswordPage() {
  const { configured } = useWorkspace();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    const client = getFirebaseClient();
    if (!client.auth) return;
    setError(null);
    setBusy(true);
    try {
      await sendPasswordResetEmail(client.auth, email.trim());
      setSent(true);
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
          href="/login"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-muted hover:text-brand-deep dark:text-brand-darkMuted dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Sign In
        </Link>

        {!configured ? (
          <FirebaseNotConfiguredNotice />
        ) : (
          <div className="rounded-2xl border border-brand-border bg-white p-7 shadow-lg dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <div className="flex items-center gap-3">
              <BrandLogoMark size={44} />
              <div>
                <h1 className="font-display text-xl font-bold">Reset Password</h1>
                <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                  Receive a Firebase password reset link
                </p>
              </div>
            </div>

            {sent ? (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4" /> Reset Email Sent
                </div>
                <p className="mt-1 text-xs leading-relaxed">
                  Check your inbox for <strong>{email}</strong> and follow the link to set a new
                  password. If you originally signed up with Google, you can always sign in directly
                  with Continue with Google.
                </p>
                <Link
                  href="/login"
                  className="mt-4 inline-flex rounded-lg bg-brand-deep px-4 py-2 text-xs font-semibold text-white"
                >
                  Return to Sign In
                </Link>
              </div>
            ) : (
              <form onSubmit={handleReset} className="mt-6 space-y-4">
                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                    {error}
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold">Account Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@business.com"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-sm outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-deep px-4 py-3 text-sm font-semibold text-white hover:bg-brand-deepHover disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                  Send Reset Link
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
