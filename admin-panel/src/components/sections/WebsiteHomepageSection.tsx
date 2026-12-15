"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Globe,
  Palette,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  DEFAULT_HOMEPAGE_CONFIG,
  HOMEPAGE_THEME_PRESETS,
  HomepageConfig,
  isValidHttpUrl
} from "@/lib/homepage-config";
import { AdminProfile, hasPermission } from "@/lib/types";
import {
  ConfirmModal,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

function ColorField({
  label,
  value,
  disabled,
  onChange
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <div className="rounded-xl border border-[#E2EAE5] bg-[#F9FBFA] p-3">
      <label className="block text-[11px] font-bold uppercase tracking-wide text-[#5A6B62]">
        {label}
      </label>
      <div className="mt-2 flex items-center gap-2.5">
        <input
          type="color"
          disabled={disabled}
          value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : "#123C2D"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-9 w-11 cursor-pointer rounded-lg border border-[#CBD8D1] bg-white p-0.5 disabled:cursor-not-allowed"
        />
        <input
          type="text"
          disabled={disabled}
          value={value}
          maxLength={7}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          placeholder="#123C2D"
          className="w-full rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-[#18231D] focus:border-[#16A36A] focus:outline-none disabled:bg-gray-100"
        />
      </div>
    </div>
  );
}

export function WebsiteHomepageSection({
  token,
  admin
}: {
  token: string;
  admin: AdminProfile;
}) {
  const canWrite = hasPermission(admin, "website:write");
  const [config, setConfig] = useState<HomepageConfig>(DEFAULT_HOMEPAGE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ config: HomepageConfig }>("/api/admin/homepage", { token });
      setConfig(res.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load homepage settings");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite) return;
    if (config.appDownloadEnabled && !isValidHttpUrl(config.appDownloadUrl)) {
      setError("Enter a valid HTTPS or HTTP Android App download link before enabling it.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ config: HomepageConfig }>("/api/admin/homepage", {
        method: "PUT",
        token,
        body: config
      });
      setConfig(res.config);
      setNotice("Website homepage styling, content, and Android download link published live.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish homepage changes");
    } finally {
      setSaving(false);
    }
  }

  async function resetToDefaults() {
    if (!canWrite) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ config: HomepageConfig }>("/api/admin/homepage", {
        method: "DELETE",
        token
      });
      setConfig(res.config);
      setResetModalOpen(false);
      setNotice("Homepage restored to default IBKHABUDGET branding and copy.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset homepage");
    } finally {
      setSaving(false);
    }
  }

  function applyPreset(presetId: string) {
    const preset = HOMEPAGE_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      primaryColor: preset.primaryColor,
      accentColor: preset.accentColor,
      heroFromColor: preset.heroFromColor,
      heroToColor: preset.heroToColor,
      pageBackgroundColor: preset.pageBackgroundColor
    }));
  }

  function updateFeature(index: number, key: "title" | "desc", val: string) {
    setConfig((prev) => {
      const next = [...prev.features];
      next[index] = { ...next[index], [key]: val };
      return { ...prev, features: next };
    });
  }

  if (loading) return <LoadingState label="Loading Website & App homepage config..." />;

  const validUrl = isValidHttpUrl(config.appDownloadUrl);

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {!canWrite && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Read-only view: Only Super Admin or Admin roles can update the public website homepage.
        </div>
      )}

      <form onSubmit={save} className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Controls */}
        <div className="space-y-6 xl:col-span-7">
          {/* 1. Android App Download Link Card */}
          <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#16A36A]">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#18231D]">
                    Android App Download Link
                  </h3>
                  <p className="text-xs text-[#5A6B62]">
                    Publish an APK or Play Store download button directly on the website homepage.
                  </p>
                </div>
              </div>
              <StatusBadge
                label={config.appDownloadEnabled && validUrl ? "LIVE ON HOMEPAGE" : "HIDDEN"}
                tone={config.appDownloadEnabled && validUrl ? "success" : "neutral"}
              />
            </div>

            <div className="mt-4 space-y-4">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] px-4 py-3 text-sm font-semibold text-[#18231D]">
                <span>Show Download Android App button on homepage</span>
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={config.appDownloadEnabled}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, appDownloadEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#16A36A]"
                />
              </label>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Direct APK / Google Play Download URL
                </label>
                <input
                  type="url"
                  disabled={!canWrite}
                  value={config.appDownloadUrl}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, appDownloadUrl: e.target.value }))
                  }
                  placeholder="https://example.com/downloads/ibkhabudget-latest.apk"
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2.5 text-sm focus:border-[#16A36A] focus:outline-none disabled:bg-gray-100"
                />
                <p className="mt-1 text-[11px] text-[#5A6B62]">
                  Paste a Google Play link, GitHub Release APK link, Firebase App Distribution link,
                  or Google Drive / cloud download link starting with <code>https://</code>.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                    Download Button Label
                  </label>
                  <input
                    disabled={!canWrite}
                    value={config.appDownloadLabel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, appDownloadLabel: e.target.value }))
                    }
                    placeholder="Download Android App"
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                    App Version / Badge Text
                  </label>
                  <input
                    disabled={!canWrite}
                    value={config.appVersionLabel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, appVersionLabel: e.target.value }))
                    }
                    placeholder="v2.1 • Android APK"
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Android Download Banner Description
                </label>
                <textarea
                  rows={2}
                  disabled={!canWrite}
                  value={config.appReleaseNotes}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, appReleaseNotes: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 2. Theme Colors & Presets */}
          <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#16A36A]">
                <Palette className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#18231D]">Homepage Colors &amp; Theme</h3>
                <p className="text-xs text-[#5A6B62]">
                  Pick a one-click palette or fine-tune brand, button, hero, and background colors.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {HOMEPAGE_THEME_PRESETS.map((preset) => {
                const selected =
                  preset.primaryColor === config.primaryColor &&
                  preset.accentColor === config.accentColor;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => applyPreset(preset.id)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      selected
                        ? "border-[#16A36A] bg-emerald-50 text-[#123C2D]"
                        : "border-[#CBD8D1] bg-white text-[#18231D] hover:bg-[#F4F7F5]"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.primaryColor }}
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.accentColor }}
                    />
                    <span>{preset.label}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-[#16A36A]" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <ColorField
                label="Primary Brand"
                value={config.primaryColor}
                disabled={!canWrite}
                onChange={(v) => setConfig((prev) => ({ ...prev, primaryColor: v }))}
              />
              <ColorField
                label="Accent & Buttons"
                value={config.accentColor}
                disabled={!canWrite}
                onChange={(v) => setConfig((prev) => ({ ...prev, accentColor: v }))}
              />
              <ColorField
                label="Hero Start Gradient"
                value={config.heroFromColor}
                disabled={!canWrite}
                onChange={(v) => setConfig((prev) => ({ ...prev, heroFromColor: v }))}
              />
              <ColorField
                label="Hero End Gradient"
                value={config.heroToColor}
                disabled={!canWrite}
                onChange={(v) => setConfig((prev) => ({ ...prev, heroToColor: v }))}
              />
              <ColorField
                label="Page Background"
                value={config.pageBackgroundColor}
                disabled={!canWrite}
                onChange={(v) => setConfig((prev) => ({ ...prev, pageBackgroundColor: v }))}
              />
            </div>
          </div>

          {/* 3. Hero Copy & Feature Highlights */}
          <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#16A36A]">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#18231D]">Homepage Text &amp; Features</h3>
                <p className="text-xs text-[#5A6B62]">
                  Customize hero messaging, calls to action, and feature cards shown to visitors.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Top Hero Badge
                </label>
                <input
                  disabled={!canWrite}
                  value={config.heroBadge}
                  onChange={(e) => setConfig((prev) => ({ ...prev, heroBadge: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Headline Line 1
                </label>
                <input
                  disabled={!canWrite}
                  value={config.heroTitlePrefix}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, heroTitlePrefix: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Headline Highlight
                </label>
                <input
                  disabled={!canWrite}
                  value={config.heroTitleHighlight}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, heroTitleHighlight: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Hero Subtitle
                </label>
                <textarea
                  rows={3}
                  disabled={!canWrite}
                  value={config.heroSubtitle}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, heroSubtitle: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Primary Button Text
                </label>
                <input
                  disabled={!canWrite}
                  value={config.primaryCtaLabel}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, primaryCtaLabel: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Secondary Button Text
                </label>
                <input
                  disabled={!canWrite}
                  value={config.secondaryCtaLabel}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, secondaryCtaLabel: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Hero Showcase Card Title
                </label>
                <input
                  disabled={!canWrite}
                  value={config.heroCardTitle}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, heroCardTitle: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
                  Hero Showcase Summary
                </label>
                <input
                  disabled={!canWrite}
                  value={config.heroCardSubtitle}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, heroCardSubtitle: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 border-t border-[#E2EAE5] pt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#5A6B62]">
                Feature Grid Cards
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {config.features.map((feat, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#E2EAE5] bg-[#F9FBFA] p-3 space-y-2"
                  >
                    <input
                      disabled={!canWrite}
                      value={feat.title}
                      onChange={(e) => updateFeature(idx, "title", e.target.value)}
                      placeholder={`Feature ${idx + 1} title`}
                      className="w-full rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1.5 text-xs font-bold text-[#18231D]"
                    />
                    <textarea
                      rows={2}
                      disabled={!canWrite}
                      value={feat.desc}
                      onChange={(e) => updateFeature(idx, "desc", e.target.value)}
                      placeholder="Description"
                      className="w-full rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1.5 text-xs text-[#5A6B62]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {canWrite && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm">
              <button
                type="button"
                disabled={saving}
                onClick={() => setResetModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD8D1] px-4 py-2.5 text-xs font-semibold text-[#18231D] hover:bg-[#F4F7F5] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset to Defaults
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#123C2D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Publishing..." : "Save & Publish Homepage"}
              </button>
            </div>
          )}
        </div>

        {/* Right: Sticky Live Preview */}
        <div className="xl:col-span-5">
          <div className="sticky top-24 space-y-3 rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5A6B62]">
                Live Homepage Preview
              </p>
              {config.updatedAt && (
                <span className="text-[11px] text-[#5A6B62]">
                  Updated {new Date(config.updatedAt).toLocaleDateString()}
                </span>
              )}
            </div>

            <div
              className="overflow-hidden rounded-2xl border border-[#E2EAE5] shadow-inner"
              style={{ backgroundColor: config.pageBackgroundColor }}
            >
              {/* Mini Topbar */}
              <div className="flex items-center justify-between border-b border-black/10 bg-white px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <img
                    src="/ibkha-logo.jpg"
                    alt="IBKHABUDGET"
                    className="h-7 w-7 rounded-lg object-cover"
                  />
                  <span
                    className="text-xs font-extrabold tracking-tight"
                    style={{ color: config.primaryColor }}
                  >
                    IBKHABUDGET
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {config.appDownloadEnabled && validUrl && (
                    <span
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-white"
                      style={{ backgroundColor: config.primaryColor }}
                    >
                      <Download className="h-2.5 w-2.5" /> App
                    </span>
                  )}
                  <span
                    className="rounded-lg px-2.5 py-1 text-[10px] font-bold text-white"
                    style={{ backgroundColor: config.accentColor }}
                  >
                    Get Started
                  </span>
                </div>
              </div>

              {/* Mini Hero */}
              <div
                className="p-5 text-white"
                style={{
                  backgroundImage: `linear-gradient(135deg, ${config.heroFromColor}, ${config.primaryColor}, ${config.heroToColor})`
                }}
              >
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest">
                  <Sparkles className="h-3 w-3" style={{ color: config.accentColor }} />
                  {config.heroBadge}
                </div>
                <h4 className="mt-3 text-xl font-extrabold leading-tight">
                  {config.heroTitlePrefix}
                  <span className="block opacity-90">{config.heroTitleHighlight}</span>
                </h4>
                <p className="mt-2 text-[11px] leading-relaxed text-white/85">
                  {config.heroSubtitle}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <span
                    className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-white shadow"
                    style={{ backgroundColor: config.accentColor }}
                  >
                    {config.primaryCtaLabel}
                  </span>
                  <span className="rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white">
                    {config.secondaryCtaLabel}
                  </span>
                  {config.appDownloadEnabled && validUrl && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-[#18231D]">
                      <Download className="h-3 w-3" style={{ color: config.accentColor }} />
                      {config.appDownloadLabel}
                    </span>
                  )}
                </div>
              </div>

              {/* Mini Android App Banner Preview */}
              {config.appDownloadEnabled && validUrl && (
                <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-xl border border-black/10 bg-white p-3">
                  <div className="min-w-0">
                    <p
                      className="text-[10px] font-bold uppercase tracking-wide"
                      style={{ color: config.accentColor }}
                    >
                      {config.appVersionLabel}
                    </p>
                    <p className="truncate text-[11px] text-[#5A6B62]">
                      {config.appReleaseNotes}
                    </p>
                  </div>
                  <a
                    href={config.appDownloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-white"
                    style={{ backgroundColor: config.primaryColor }}
                  >
                    <ExternalLink className="h-3 w-3" /> Test Link
                  </a>
                </div>
              )}

              {/* Mini Features Preview */}
              <div className="grid grid-cols-2 gap-2 p-3">
                {config.features.slice(0, 4).map((f, i) => (
                  <div key={i} className="rounded-xl border border-black/5 bg-white p-2.5">
                    <p className="truncate text-[11px] font-bold" style={{ color: config.primaryColor }}>
                      {f.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[10px] text-[#5A6B62]">{f.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </form>

      <ConfirmModal
        open={resetModalOpen}
        title="Reset Website Homepage"
        description="Restore default IBKHABUDGET colors, hero text, feature cards, and hide the Android app download link?"
        confirmLabel="Reset Defaults"
        danger
        busy={saving}
        onCancel={() => setResetModalOpen(false)}
        onConfirm={resetToDefaults}
      />
    </div>
  );
}
