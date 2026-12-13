"use client";

import React, { useEffect, useState } from "react";
import { Globe, LogOut, Moon, Save, Sun } from "lucide-react";
import { BusinessAvatar, StatusPill } from "@/components/BrandMark";
import { ImageUploadField } from "@/components/ImageUploadField";
import { ThemeMode, useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateTime } from "@/lib/finance";
import { updateUserProfileRecord } from "@/lib/workspace-service";

export default function ProfilePage() {
  const {
    db,
    firebaseUser,
    userProfile,
    activeSubscription,
    lang,
    setLang,
    theme,
    setTheme,
    logout,
    notify
  } = useWorkspace();

  const [fullName, setFullName] = useState(
    userProfile?.fullName ?? firebaseUser?.displayName ?? ""
  );
  const [phone, setPhone] = useState(userProfile?.phone ?? "");
  const [avatarUri, setAvatarUri] = useState(userProfile?.avatarUri ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userProfile && !firebaseUser) return;
    setFullName(userProfile?.fullName ?? firebaseUser?.displayName ?? "");
    setPhone(userProfile?.phone ?? "");
    setAvatarUri(userProfile?.avatarUri ?? "");
  }, [userProfile, firebaseUser]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser) return;
    setSaving(true);
    try {
      await updateUserProfileRecord(db, firebaseUser.uid, {
        fullName,
        phone,
        avatarUri
      });
      notify("Your profile has been updated across web and mobile.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">My Profile & Preferences</h1>
        <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
          Manage your cross-platform IBKHABUDGET account, language, and display theme
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-4 dark:border-brand-darkBorder">
          <div className="flex items-center gap-3">
            <BusinessAvatar
              logoUri={avatarUri || userProfile?.avatarUri}
              name={fullName || firebaseUser?.email || "User"}
              sizeClass="h-12 w-12"
            />
            <div>
              <p className="font-display text-base font-bold">
                {userProfile?.fullName || firebaseUser?.email}
              </p>
              <p className="text-xs text-brand-muted">{firebaseUser?.email}</p>
            </div>
          </div>
          <StatusPill label={`${activeSubscription?.planCode ?? "FREE"} PLAN`} tone="success" />
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2.5 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2.5 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
            />
          </div>
          <div>
            <ImageUploadField
              label="Profile Avatar"
              value={avatarUri}
              onChange={setAvatarUri}
              previewName={fullName || firebaseUser?.email || "User"}
              variant="business"
              helperText="Synced across web and Android logins."
              onError={(msg) => notify(msg, "error")}
            />
          </div>
          {userProfile?.lastLoginAt && (
            <p className="text-[11px] text-brand-muted">
              Last Login: {formatDateTime(userProfile.lastLoginAt)}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold">
            <Globe className="h-4 w-4 text-brand-emerald" /> Language / Harshe
          </h2>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`flex-1 rounded-xl py-2 text-xs font-bold ${
                lang === "en"
                  ? "bg-brand-deep text-white"
                  : "border border-brand-border dark:border-brand-darkBorder"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang("ha")}
              className={`flex-1 rounded-xl py-2 text-xs font-bold ${
                lang === "ha"
                  ? "bg-brand-deep text-white"
                  : "border border-brand-border dark:border-brand-darkBorder"
              }`}
            >
              Hausa
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold">
            {theme === "dark" ? (
              <Moon className="h-4 w-4 text-brand-emerald" />
            ) : (
              <Sun className="h-4 w-4 text-brand-emerald" />
            )}{" "}
            Appearance
          </h2>
          <div className="mt-3 flex gap-2">
            {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className={`flex-1 rounded-xl py-2 text-xs font-bold capitalize ${
                  theme === mode
                    ? "bg-brand-deep text-white"
                    : "border border-brand-border dark:border-brand-darkBorder"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-red-200 bg-white p-5 dark:border-red-900/50 dark:bg-brand-darkSurface">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-display text-sm font-bold">Session Security</p>
            <p className="text-xs text-brand-muted">
              Your workspace syncs automatically with your IBKHABUDGET Android app.
            </p>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
