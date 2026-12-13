"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile } from "@/lib/types";
import { ErrorBanner } from "./ui/Primitives";

export interface HealthStatus {
  firebaseConfigured: boolean;
  schemaReady: boolean;
  bootstrapNeeded: boolean;
  passcodeRequired?: boolean;
  message?: string;
}

export function AuthGate({
  health,
  onAuthenticated,
  onRecheckHealth
}: {
  health: HealthStatus;
  onAuthenticated: (token: string, admin: AdminProfile) => void;
  onRecheckHealth: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [passcode, setPasscode] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [enrollmentSecret, setEnrollmentSecret] = useState<string | null>(null);
  const [otpAuthUri, setOtpAuthUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!health.firebaseConfigured || !health.schemaReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7F5] p-6">
        <div className="w-full max-w-xl rounded-2xl border border-[#E2EAE5] bg-white p-8 shadow-lg">
          <div className="flex items-center gap-3">
            <img
              src="/ibkha-logo.jpg"
              alt="IBKHABUDGET logo"
              className="h-12 w-12 rounded-2xl object-cover shadow-sm border border-[#E2EAE5]"
            />
            <div>
              <h1 className="text-xl font-bold text-[#18231D]">IBKHABUDGET Super Admin</h1>
              <p className="text-xs font-semibold tracking-wider text-[#16A36A]">
                SMART BUSINESS. BETTER CONTROL.
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Firebase Backend Connection Required</p>
            <p className="mt-1">{health.message}</p>
          </div>

          <ol className="mt-5 space-y-2 text-sm text-[#5A6B62]">
            <li>1. Create a Firebase Service Account key in Google Cloud / Firebase Console for project <code>gen-lang-client-0468854742</code>.</li>
            <li>2. Configure <code>FIREBASE_PROJECT_ID</code>, <code>FIREBASE_CLIENT_EMAIL</code>, <code>FIREBASE_PRIVATE_KEY</code>, <code>FIREBASE_DATABASE_ID</code>, and <code>ADMIN_SESSION_SECRET</code> in hosting environment variables (or <code>admin-panel/.env.local</code>).</li>
            <li>3. Click Recheck Connection below to initialize your Super Admin account with mandatory MFA.</li>
          </ol>

          <button
            type="button"
            onClick={onRecheckHealth}
            className="mt-6 w-full rounded-xl bg-[#123C2D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0E2F23]"
          >
            Recheck Database Connection
          </button>
        </div>
      </div>
    );
  }

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        manualSecret?: string;
        otpAuthUri?: string;
        admin: AdminProfile;
      }>("/api/auth/bootstrap", {
        method: "POST",
        body: { fullName, email, password, passcode }
      });
      setPendingToken(res.token);
      setEnrollmentSecret(res.manualSecret ?? null);
      setOtpAuthUri(res.otpAuthUri ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initialize Super Admin");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        token: string;
        mfaChallengeRequired: boolean;
        manualSecret?: string;
        otpAuthUri?: string;
        admin: AdminProfile;
      }>("/api/auth/login", {
        method: "POST",
        body: { email, password }
      });

      if (res.mfaChallengeRequired) {
        setPendingToken(res.token);
        setEnrollmentSecret(res.manualSecret ?? null);
        setOtpAuthUri(res.otpAuthUri ?? null);
      } else {
        onAuthenticated(res.token, res.admin);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingToken) return;
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminProfile }>("/api/auth/mfa/verify", {
        method: "POST",
        token: pendingToken,
        body: { code: mfaCode }
      });
      onAuthenticated(res.token, res.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "MFA verification failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F7F5] p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#E2EAE5] bg-white p-8 shadow-lg">
        <div className="flex items-center gap-3">
          <img
            src="/ibkha-logo.jpg"
            alt="IBKHABUDGET logo"
            className="h-12 w-12 rounded-2xl object-cover shadow-sm border border-[#E2EAE5]"
          />
          <div>
            <h1 className="text-xl font-bold text-[#18231D]">IBKHABUDGET Admin</h1>
            <p className="text-xs font-semibold tracking-wider text-[#16A36A]">
              SMART BUSINESS. BETTER CONTROL.
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        )}

        {pendingToken ? (
          <form onSubmit={handleMfaVerify} className="mt-6 space-y-4">
            <div className="flex items-center gap-2 text-[#123C2D]">
              <Smartphone className="h-5 w-5 text-[#16A36A]" />
              <h2 className="text-base font-bold">
                {enrollmentSecret ? "Enroll Authenticator MFA" : "Verify 6-Digit MFA Code"}
              </h2>
            </div>

            {enrollmentSecret && (
              <div className="space-y-2 rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] p-4 text-xs text-[#18231D]">
                <p className="font-semibold">
                  Mandatory Multi-Factor Authentication is required for privileged roles. Add this account to Google Authenticator, Authy, or 1Password:
                </p>
                <p className="break-all rounded-lg bg-white p-2 font-mono text-sm font-bold text-[#123C2D]">
                  {enrollmentSecret}
                </p>
                {otpAuthUri && (
                  <p className="break-all text-[11px] text-[#5A6B62]">URI: {otpAuthUri}</p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-[#5A6B62]">
                6-Digit TOTP Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="mt-1.5 w-full rounded-xl border border-[#CBD8D1] px-4 py-3 text-center font-mono text-xl tracking-[0.35em] focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy || mfaCode.length !== 6}
              className="w-full rounded-xl bg-[#123C2D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
            >
              {busy ? "Verifying..." : "Verify & Unlock Console"}
            </button>
          </form>
        ) : health.bootstrapNeeded ? (
          <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <p className="flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-4 w-4 text-[#16A36A]" />
                First-Run Super Admin Claim
              </p>
              <p className="mt-1">
                No Super Admin exists yet. Claim ownership of the platform below (this locks permanently after setup).
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ibrahim Khalifa"
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Super Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="superadmin@ibkhabudget.com"
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                Password (min 10 characters)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            {health.passcodeRequired && (
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Bootstrap Passcode
                </label>
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#123C2D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
            >
              {busy ? "Initializing..." : "Create Super Admin & Enroll MFA"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#18231D]">
              <KeyRound className="h-4 w-4 text-[#16A36A]" />
              Administrator Sign In
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ibkhabudget.com"
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#123C2D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
            >
              {busy ? "Signing In..." : "Sign In"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
