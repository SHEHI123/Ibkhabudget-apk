"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Package, X } from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";

export function BrandLogoMark({ size = 40 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/ibkha-logo.jpg"
      alt="IBKHABUDGET logo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-xl border border-emerald-400/25 bg-white object-cover shadow-sm"
    />
  );
}

export function BusinessAvatar({
  logoUri,
  name,
  sizeClass = "h-10 w-10"
}: {
  logoUri?: string | null;
  name: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [logoUri]);
  const validSrc =
    logoUri &&
    (logoUri.startsWith("http://") ||
      logoUri.startsWith("https://") ||
      logoUri.startsWith("data:image/")) &&
    !failed;

  const initials = (name || "IB")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  if (validSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUri!}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-xl border border-brand-border object-cover dark:border-brand-darkBorder`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-xl bg-brand-emeraldContainer font-display text-sm font-bold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight`}
    >
      {initials || "IB"}
    </div>
  );
}

export function ProductThumb({
  imageUri,
  name,
  sizeClass = "h-12 w-12"
}: {
  imageUri?: string | null;
  name: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [imageUri]);
  const validSrc =
    imageUri &&
    (imageUri.startsWith("http://") ||
      imageUri.startsWith("https://") ||
      imageUri.startsWith("data:image/")) &&
    !failed;

  if (validSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUri!}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-xl border border-brand-border object-cover dark:border-brand-darkBorder`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-xl bg-brand-surfaceTint text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight`}
    >
      <Package className="h-5 w-5" />
    </div>
  );
}

export function StatusPill({
  label,
  tone = "neutral"
}: {
  label: string;
  tone?: "success" | "warning" | "danger" | "info" | "neutral";
}) {
  const styles: Record<typeof tone, string> = {
    success:
      "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
    warning:
      "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
    danger: "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-300",
    info: "bg-teal-100 text-teal-900 dark:bg-teal-950/60 dark:text-teal-300",
    neutral:
      "bg-brand-surfaceTint text-brand-text dark:bg-brand-darkSurfaceVariant dark:text-brand-darkText"
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${styles[tone]}`}
    >
      {label}
    </span>
  );
}

export function ToastViewport() {
  const { toasts, dismissToast } = useWorkspace();
  if (toasts.length === 0) return null;
  return (
    <div className="no-print fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
      {toasts.map((t) => {
        const icon =
          t.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          ) : t.tone === "error" ? (
            <AlertCircle className="h-4 w-4 text-red-500" />
          ) : (
            <Info className="h-4 w-4 text-teal-500" />
          );
        return (
          <div
            key={t.id}
            className="flex items-start gap-2.5 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm text-brand-text shadow-lg dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkText"
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 leading-snug">{t.text}</p>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss message"
              className="rounded p-0.5 text-brand-muted hover:text-brand-text dark:text-brand-darkMuted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function FirebaseNotConfiguredNotice() {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [appIdInput, setAppIdInput] = useState("");
  const [showBrowserForm, setShowBrowserForm] = useState(false);

  function handleSaveBrowser(e: React.FormEvent) {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    import("@/lib/firebase").then(({ saveBrowserFirebaseConfig }) => {
      saveBrowserFirebaseConfig(apiKeyInput, appIdInput);
      window.location.reload();
    });
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950 shadow-sm dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
      <h2 className="font-display text-lg font-bold">
        Firebase Web Configuration Required
      </h2>
      <p className="mt-2 text-sm leading-relaxed">
        Add your public Firebase Web App keys (<code>NEXT_PUBLIC_FIREBASE_API_KEY</code> and{" "}
        <code>NEXT_PUBLIC_FIREBASE_APP_ID</code>) to <code>customer-web/.env.local</code> or your
        Vercel environment variables for project <code>gen-lang-client-0468854742</code> to
        connect live authentication and Firestore sync.
      </p>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed">
        <li>
          Open <strong>Firebase Console</strong> → Project{" "}
          <code>gen-lang-client-0468854742</code> → <strong>Project Settings</strong> →{" "}
          <strong>Your apps</strong> → click <strong>Web (&lt;/&gt;)</strong> to copy{" "}
          <code>apiKey</code> and <code>appId</code>.
        </li>
        <li>
          In <strong>Vercel</strong>: open <strong>Settings → Environment Variables</strong>, add{" "}
          <code>NEXT_PUBLIC_FIREBASE_API_KEY</code> and <code>NEXT_PUBLIC_FIREBASE_APP_ID</code>,
          then open <strong>Deployments → Redeploy</strong> so the build picks them up.
        </li>
        <li>
          Add your Vercel domain under{" "}
          <strong>Firebase Authentication → Settings → Authorized domains</strong>.
        </li>
      </ol>

      <div className="mt-4 border-t border-amber-300/60 pt-3 dark:border-amber-800/60">
        <button
          type="button"
          onClick={() => setShowBrowserForm((v) => !v)}
          className="text-xs font-bold underline"
        >
          {showBrowserForm
            ? "Hide browser quick-connect"
            : "Or connect temporarily in this browser right now"}
        </button>

        {showBrowserForm && (
          <form onSubmit={handleSaveBrowser} className="mt-3 space-y-2.5">
            <p className="text-[11px] opacity-85">
              Saves your public Firebase Web keys only in this browser for immediate testing. Use
              Vercel Environment Variables for all visitors.
            </p>
            <input
              type="text"
              required
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste Firebase Web apiKey (AIza...)"
              className="w-full rounded-xl border border-amber-400 bg-white px-3 py-2 text-xs text-slate-900 outline-none"
            />
            <input
              type="text"
              value={appIdInput}
              onChange={(e) => setAppIdInput(e.target.value)}
              placeholder="Paste Firebase Web appId (1:41477533936:web:...)"
              className="w-full rounded-xl border border-amber-400 bg-white px-3 py-2 text-xs text-slate-900 outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-brand-deep px-4 py-2 text-xs font-bold text-white hover:bg-brand-deepHover"
            >
              Save &amp; Connect
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
