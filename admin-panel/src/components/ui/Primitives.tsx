"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Inbox, Loader2, X } from "lucide-react";

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = "deep"
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "deep" | "emerald" | "amber" | "red";
}) {
  const accentStyles = {
    deep: "bg-[#123C2D]/10 text-[#123C2D]",
    emerald: "bg-[#16A36A]/15 text-[#16A36A]",
    amber: "bg-amber-100 text-amber-700",
    red: "bg-red-100 text-red-700"
  }[accent];

  return (
    <div className="rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5A6B62]">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#18231D]">{value}</p>
          {subtitle && <p className="mt-1 text-xs text-[#5A6B62]">{subtitle}</p>}
        </div>
        <div className={`rounded-xl p-2.5 ${accentStyles}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({
  label,
  tone = "neutral"
}: {
  label: string;
  tone?: "success" | "warning" | "danger" | "info" | "neutral";
}) {
  const styles = {
    success: "bg-emerald-100 text-emerald-800 border-emerald-200",
    warning: "bg-amber-100 text-amber-800 border-amber-200",
    danger: "bg-red-100 text-red-800 border-red-200",
    info: "bg-[#123C2D]/10 text-[#123C2D] border-[#123C2D]/20",
    neutral: "bg-slate-100 text-slate-700 border-slate-200"
  }[tone];

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles}`}>
      {label}
    </span>
  );
}

export function LoadingState({ label = "Loading live database records..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E2EAE5] bg-white p-12 text-center">
      <Loader2 className="h-8 w-8 animate-spin text-[#16A36A]" />
      <p className="mt-3 text-sm font-medium text-[#5A6B62]">{label}</p>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD8D1] bg-white p-12 text-center">
      <div className="rounded-full bg-[#F4F7F5] p-3 text-[#5A6B62]">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="mt-3 text-base font-semibold text-[#18231D]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#5A6B62]">{description}</p>
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-red-500 hover:text-red-700">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      <div className="flex items-start gap-2.5">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A36A]" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-emerald-600 hover:text-emerald-800">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  danger = false,
  requireReason = false,
  busy = false,
  onCancel,
  onConfirm
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-xl">
        <h3 className="text-lg font-bold text-[#18231D]">{title}</h3>
        <p className="mt-2 text-sm text-[#5A6B62]">{description}</p>
        {requireReason && (
          <div className="mt-4">
            <label className="block text-xs font-semibold uppercase tracking-wide text-[#5A6B62]">
              Audit Justification / Reason
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter clear reason for audit trail..."
              className="mt-1.5 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
            />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[#CBD8D1] bg-white px-4 py-2 text-sm font-semibold text-[#18231D] hover:bg-[#F4F7F5]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || (requireReason && reason.trim().length < 5)}
            onClick={() => onConfirm(reason.trim())}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
              danger ? "bg-red-600 hover:bg-red-700" : "bg-[#123C2D] hover:bg-[#0E2F23]"
            }`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function InteractiveBarChart({
  data,
  formatValue
}: {
  data: Array<{ label: string; value: number; secondary?: string }>;
  formatValue: (val: number) => string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="space-y-3">
      <div className="flex h-48 items-end gap-2 rounded-xl bg-[#F4F7F5] p-4">
        {data.map((d, idx) => {
          const pct = Math.max(4, Math.round((d.value / max) * 100));
          const active = hoveredIdx === idx;
          return (
            <div
              key={`${d.label}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="group relative flex h-full flex-1 flex-col items-center justify-end"
            >
              {active && (
                <div className="absolute -top-9 z-10 whitespace-nowrap rounded-lg bg-[#123C2D] px-2.5 py-1 text-xs font-semibold text-white shadow">
                  {d.label}: {formatValue(d.value)}
                  {d.secondary ? ` (${d.secondary})` : ""}
                </div>
              )}
              <div
                style={{ height: `${pct}%` }}
                className={`w-full max-w-[34px] rounded-t-lg transition-all ${
                  d.value === 0
                    ? "bg-[#D3DFD8]"
                    : active
                      ? "bg-[#123C2D]"
                      : "bg-[#16A36A]"
                }`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between gap-1 overflow-x-auto text-[11px] font-medium text-[#5A6B62]">
        {data.map((d, idx) => (
          <span key={`lbl-${d.label}-${idx}`} className="flex-1 truncate text-center">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}
