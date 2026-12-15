"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Check, Copy, Database, Eye, EyeOff, FileLock2, HardDrive, KeyRound, RefreshCw, Settings2, ShieldAlert, Webhook } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, hasPermission } from "@/lib/types";
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatCard,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface SystemLog {
  id: string;
  level: string;
  service: string;
  message: string;
  trace_id: string | null;
  created_at: string;
}

export function MonitoringSection({ token }: { token: string }) {
  const [level, setLevel] = useState("ALL");
  const [service, setService] = useState("ALL");
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [syncHealth, setSyncHealth] = useState({ pending: 0, failed: 0, synced: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        logs: SystemLog[];
        syncHealth: { pending: number; failed: number; synced: number };
      }>(`/api/admin/monitoring?level=${encodeURIComponent(level)}&service=${encodeURIComponent(service)}`, {
        token
      });
      setLogs(res.logs);
      setSyncHealth(res.syncHealth);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load system logs");
    } finally {
      setLoading(false);
    }
  }, [token, level, service]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Sync Queue Synced"
          value={syncHealth.synced}
          subtitle="Completed mobile deltas"
          icon={Activity}
          accent="emerald"
        />
        <StatCard
          title="Sync Queue Pending"
          value={syncHealth.pending}
          subtitle="Awaiting background upload"
          icon={RefreshCw}
          accent="amber"
        />
        <StatCard
          title="Sync Queue Failures"
          value={syncHealth.failed}
          subtitle="Requires technical inspection"
          icon={ShieldAlert}
          accent={syncHealth.failed > 0 ? "red" : "deep"}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-3">
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">All Severity Levels</option>
            <option value="INFO">INFO</option>
            <option value="WARN">WARN</option>
            <option value="ERROR">ERROR</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <select
            value={service}
            onChange={(e) => setService(e.target.value)}
            className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">All Services</option>
            <option value="API">API</option>
            <option value="PAYVESSEL_WEBHOOK">PAYVESSEL_WEBHOOK</option>
            <option value="SYNC_BATCH">SYNC_BATCH</option>
          </select>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD8D1] px-3 py-2 text-xs font-semibold hover:bg-[#F4F7F5]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Telemetry
        </button>
      </div>

      {loading ? (
        <LoadingState />
      ) : logs.length === 0 ? (
        <EmptyState
          title="No Technical Logs"
          description="No payment webhook, auth, or Firestore sync error events match your selected filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F9FBFA]">
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={l.level}
                        tone={
                          l.level === "CRITICAL" || l.level === "ERROR"
                            ? "danger"
                            : l.level === "WARN"
                              ? "warning"
                              : "info"
                        }
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#123C2D]">
                      {l.service}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#18231D]">{l.message}</td>
                    <td className="px-4 py-3 text-xs text-[#5A6B62]">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

interface BackupRow {
  id: string;
  backup_type: string;
  status: string;
  size_bytes: number;
  storage_location: string;
  checksum_sha256: string | null;
  notes: string;
  initiated_by: string | null;
  started_at: string;
}

export function BackupsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canWrite = hasPermission(admin, "backups:write");
  const [items, setItems] = useState<BackupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: BackupRow[] }>("/api/admin/backups", { token });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load backup history");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function verifySnapshot() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/backups", {
        method: "POST",
        token,
        body: { backupType: "MANUAL_VERIFICATION", notes }
      });
      setNotes("");
      setNotice("Live Cloud Firestore integrity snapshot verified and recorded.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Snapshot verification failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#123C2D]/10 p-2.5 text-[#123C2D]">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#18231D]">Cloud Firestore Backup Monitor</h3>
            <p className="text-xs text-[#5A6B62]">
              Verify live collection counts and record SHA-256 deterministic integrity checkpoints.
            </p>
          </div>
        </div>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional checkpoint note..."
              className="rounded-xl border border-[#CBD8D1] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={verifySnapshot}
              className="inline-flex items-center gap-2 rounded-xl bg-[#123C2D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
            >
              <HardDrive className="h-4 w-4" />
              {busy ? "Verifying..." : "Verify & Record Snapshot"}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="No Backup Checkpoints Yet"
          description="Click Verify & Record Snapshot to log a SHA-256 Cloud Firestore integrity verification record."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">Type / Storage</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Checksum & Notes</th>
                  <th className="px-4 py-3">Initiated By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {items.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F9FBFA]">
                    <td className="px-4 py-3 text-xs">
                      <p className="font-bold text-[#123C2D]">{b.backup_type}</p>
                      <p className="text-[#5A6B62]">{b.storage_location}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={b.status}
                        tone={b.status === "COMPLETED" ? "success" : "danger"}
                      />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-[#18231D]">{b.notes}</p>
                      {b.checksum_sha256 && (
                        <p className="font-mono text-[11px] text-[#5A6B62]">
                          SHA256: {b.checksum_sha256.slice(0, 24)}...
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5A6B62]">
                      <p>{b.initiated_by || "system"}</p>
                      <p>{new Date(b.started_at).toLocaleString()}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

interface AuditLogRow {
  id: string;
  admin_email: string;
  admin_role: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  created_at: string;
}

export function AuditSecuritySection({ token }: { token: string }) {
  const [actionFilter, setActionFilter] = useState("");
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [mfaUsers, setMfaUsers] = useState<
    Array<{ id: string; email: string; full_name: string; role_code: string; mfa_enabled: boolean; is_active: boolean }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        logs: AuditLogRow[];
        mfaStatus: Array<{
          id: string;
          email: string;
          full_name: string;
          role_code: string;
          mfa_enabled: boolean;
          is_active: boolean;
        }>;
      }>(`/api/admin/audit?action=${encodeURIComponent(actionFilter)}`, { token });
      setLogs(res.logs);
      setMfaUsers(res.mfaStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs");
    } finally {
      setLoading(false);
    }
  }, [token, actionFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-2xl border border-[#123C2D]/20 bg-[#123C2D]/5 p-4 text-xs text-[#123C2D]">
        <FileLock2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A36A]" />
        <div>
          <p className="font-bold">Append-Only Immutable Audit Trail</p>
          <p className="text-[#5A6B62]">
            Protected by Cloud Firestore Zero-Trust Security Rules (`allow read, write: if false;` on client SDK). Audit events cannot be modified or deleted by mobile clients or unauthenticated requests.
          </p>
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#18231D]">MFA Security Compliance Snapshot</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {mfaUsers.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-2 rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] px-3 py-2 text-xs"
            >
              <span className="font-semibold text-[#18231D]">{u.full_name}</span>
              <span className="text-[#5A6B62]">({u.role_code})</span>
              <StatusBadge
                label={u.mfa_enabled ? "MFA ON" : "MFA OFF"}
                tone={u.mfa_enabled ? "success" : "warning"}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm">
        <input
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder="Filter by action (e.g. REFUND, SETTINGS, SUPPORT_ACCESS)..."
          className="flex-1 rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
        />
      </div>

      {loading ? (
        <LoadingState />
      ) : logs.length === 0 ? (
        <EmptyState title="No Audit Entries" description="No matching administrative audit actions recorded yet." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Administrator</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">IP & Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {logs.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F9FBFA]">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-[#123C2D]">{a.action}</td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold">{a.admin_email}</p>
                      <p className="text-[#5A6B62]">{a.admin_role}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5A6B62]">
                      {a.resource_type} {a.resource_id ? `• ${a.resource_id.slice(0, 12)}` : ""}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5A6B62]">
                      <p>{a.ip_address || "unknown"}</p>
                      <p>{new Date(a.created_at).toLocaleString()}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

interface PlatformSettings {
  platform_name: string;
  tagline: string;
  support_email: string;
  default_currency: string;
  maintenance_mode: boolean;
  allow_new_registrations: boolean;
  payvessel_enabled: boolean;
  payvessel_mode: "LIVE" | "SANDBOX";
  payvessel_public_key: string;
  payvessel_business_id: string;
  webhook_base_url: string;
  auto_webhook_enabled: boolean;
  grace_period_days: number;
  backup_retention_days: number;
  fcm_notifications_enabled: boolean;
}

interface SecretStatus {
  payvessel_api_key_configured: boolean;
  payvessel_secret_key_configured: boolean;
  payvessel_public_key_configured: boolean;
  payvessel_business_id_configured: boolean;
  payvessel_api_key_masked: string;
  payvessel_secret_key_masked: string;
  source?: {
    apiKey?: string;
    apiSecret?: string;
    publicKey?: string;
    businessId?: string;
  };
}

interface GatewayTestDiagnostic {
  payvessel: { configured: boolean; ok: boolean; mode: string; message: string };
  testedAt: string;
}

export function SettingsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canEditSettings = hasPermission(admin, "settings:write");
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [payvesselApiKeyInput, setPayvesselApiKeyInput] = useState("");
  const [payvesselSecretKeyInput, setPayvesselSecretKeyInput] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [secretStatus, setSecretStatus] = useState<SecretStatus>({
    payvessel_api_key_configured: false,
    payvessel_secret_key_configured: false,
    payvessel_public_key_configured: false,
    payvessel_business_id_configured: false,
    payvessel_api_key_masked: "",
    payvessel_secret_key_masked: ""
  });
  const [testResult, setTestResult] = useState<GatewayTestDiagnostic | null>(null);
  const [testingPayment, setTestingPayment] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ settings: PlatformSettings; secret_status?: SecretStatus }>(
        "/api/admin/settings",
        { token }
      );
      const currentOrigin = typeof window !== "undefined" ? window.location.origin : "";
      setForm({
        ...res.settings,
        webhook_base_url: res.settings.webhook_base_url || currentOrigin
      });
      if (res.secret_status) setSecretStatus(res.secret_status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load platform configuration");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveSettings(options: { testAfterSave?: boolean } = {}) {
    if (!form) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cleanApiKey = payvesselApiKeyInput.trim();
      const cleanSecretKey = payvesselSecretKeyInput.trim();
      const payload = {
        ...form,
        payvessel_business_id: form.payvessel_business_id.trim(),
        payvessel_public_key: form.payvessel_public_key.trim(),
        webhook_base_url: form.webhook_base_url.trim(),
        ...(cleanApiKey ? { payvessel_api_key: cleanApiKey } : {}),
        ...(cleanSecretKey ? { payvessel_secret_key: cleanSecretKey } : {})
      };
      const res = await apiFetch<{ settings: PlatformSettings; secret_status?: SecretStatus }>(
        "/api/admin/settings",
        {
          method: "PATCH",
          token,
          body: payload
        }
      );
      setForm(res.settings);
      if (res.secret_status) setSecretStatus(res.secret_status);
      setPayvesselApiKeyInput("");
      setPayvesselSecretKeyInput("");
      setShowApiKey(false);
      setShowSecretKey(false);
      setNotice("Global platform & PayVessel configuration saved securely and audited.");

      if (options.testAfterSave) {
        setTestingPayment(true);
        try {
          const diag = await apiFetch<GatewayTestDiagnostic>("/api/admin/settings/test-payment", {
            method: "POST",
            token
          });
          setTestResult(diag);
        } catch (diagErr) {
          setError(diagErr instanceof Error ? diagErr.message : "PayVessel test check failed");
        } finally {
          setTestingPayment(false);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update settings");
    } finally {
      setConfirmSave(false);
      setBusy(false);
    }
  }

  async function runPaymentTest() {
    setTestingPayment(true);
    setError(null);
    try {
      const res = await apiFetch<GatewayTestDiagnostic>("/api/admin/settings/test-payment", {
        method: "POST",
        token
      });
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PayVessel API test failed");
    } finally {
      setTestingPayment(false);
    }
  }

  function copyWebhookUrl(url: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl((curr) => (curr === url ? null : curr)), 2000);
  }

  if (loading || !form) return <LoadingState />;

  return (
    <div className="space-y-5">
      {!canEditSettings && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Read-only view: Only authorized Admin, Finance Admin, Technical Admin, or Super Admin accounts can modify platform and PayVessel configuration.
        </div>
      )}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-2">
          <Settings2 className="h-5 w-5 text-[#16A36A]" />
          <h3 className="text-base font-bold text-[#18231D]">General Platform Configuration</h3>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-sm">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Platform Name</label>
            <input
              disabled={!canEditSettings}
              value={form.platform_name}
              onChange={(e) => setForm({ ...form, platform_name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 disabled:bg-[#F4F7F5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Tagline</label>
            <input
              disabled={!canEditSettings}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 disabled:bg-[#F4F7F5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Support Email</label>
            <input
              type="email"
              disabled={!canEditSettings}
              value={form.support_email}
              onChange={(e) => setForm({ ...form, support_email: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 disabled:bg-[#F4F7F5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Default Currency</label>
            <select
              disabled={!canEditSettings}
              value={form.default_currency}
              onChange={(e) => setForm({ ...form, default_currency: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3.5 py-2 disabled:bg-[#F4F7F5]"
            >
              <option value="NGN">NGN (₦)</option>
              <option value="GHS">GHS (₵)</option>
              <option value="KES">KES (KSh)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              Subscription Grace Period (Days)
            </label>
            <input
              type="number"
              min={0}
              max={30}
              disabled={!canEditSettings}
              value={form.grace_period_days}
              onChange={(e) => setForm({ ...form, grace_period_days: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 disabled:bg-[#F4F7F5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              Backup Retention (Days)
            </label>
            <input
              type="number"
              min={7}
              max={365}
              disabled={!canEditSettings}
              value={form.backup_retention_days}
              onChange={(e) => setForm({ ...form, backup_retention_days: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 disabled:bg-[#F4F7F5]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[#E2EAE5] pt-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {(
            [
              ["maintenance_mode", "Maintenance Mode (Pauses Client Sync)"],
              ["allow_new_registrations", "Allow New Registrations"],
              ["payvessel_enabled", "Enable PayVessel Payments"],
              ["fcm_notifications_enabled", "Enable Push Notifications"]
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2.5 rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] px-3.5 py-2.5 font-semibold text-[#18231D]"
            >
              <input
                type="checkbox"
                disabled={!canEditSettings}
                checked={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>

        {canEditSettings && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setConfirmSave(true)}
              className="rounded-xl bg-[#123C2D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2F23]"
            >
              Save Platform Configuration
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Webhook className="h-5 w-5 text-[#16A36A]" />
            <div>
              <h3 className="text-base font-bold text-[#18231D]">PayVessel API Keys &amp; Automatic Webhooks</h3>
              <p className="text-xs text-[#5A6B62]">
                Enter your PayVessel credentials below so both the Website and Android App can generate Virtual Accounts, process checkouts, and auto-activate subscriptions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={testingPayment}
            onClick={runPaymentTest}
            className="inline-flex items-center gap-2 rounded-xl border border-[#123C2D] px-4 py-2 text-xs font-semibold text-[#123C2D] hover:bg-[#123C2D]/5 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testingPayment ? "animate-spin" : ""}`} />
            {testingPayment ? "Testing PayVessel..." : "Test PayVessel Connection"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] p-3.5 text-xs">
          <KeyRound className="h-4 w-4 text-[#123C2D]" />
          <span className="font-semibold text-[#18231D]">PayVessel Credential Status:</span>
          <StatusBadge
            label={
              secretStatus.payvessel_api_key_configured
                ? `API KEY SET (${secretStatus.payvessel_api_key_masked})`
                : "API KEY MISSING"
            }
            tone={secretStatus.payvessel_api_key_configured ? "success" : "warning"}
          />
          <StatusBadge
            label={
              secretStatus.payvessel_secret_key_configured
                ? `SECRET KEY SET (${secretStatus.payvessel_secret_key_masked})`
                : "SECRET KEY MISSING"
            }
            tone={secretStatus.payvessel_secret_key_configured ? "success" : "warning"}
          />
          <StatusBadge
            label={secretStatus.payvessel_business_id_configured ? "BUSINESS ID SET" : "BUSINESS ID MISSING"}
            tone={secretStatus.payvessel_business_id_configured ? "success" : "warning"}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-sm">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              PayVessel Environment Mode
            </label>
            <select
              disabled={!canEditSettings}
              value={form.payvessel_mode}
              onChange={(e) =>
                setForm({
                  ...form,
                  payvessel_mode: e.target.value === "SANDBOX" ? "SANDBOX" : "LIVE"
                })
              }
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3.5 py-2 text-xs font-semibold disabled:bg-[#F4F7F5]"
            >
              <option value="LIVE">LIVE (Production - api.payvessel.com)</option>
              <option value="SANDBOX">SANDBOX (Test - sandbox.payvessel.com)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              PayVessel Business ID
            </label>
            <input
              disabled={!canEditSettings}
              placeholder="Enter PayVessel Business ID"
              value={form.payvessel_business_id}
              onChange={(e) => setForm({ ...form, payvessel_business_id: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 font-mono text-xs disabled:bg-[#F4F7F5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              PayVessel API Key (Server-Only)
            </label>
            <div className="relative mt-1">
              <input
                type={showApiKey ? "text" : "password"}
                autoComplete="new-password"
                disabled={!canEditSettings}
                placeholder={
                  secretStatus.payvessel_api_key_configured
                    ? `Saved (${secretStatus.payvessel_api_key_masked}) — leave blank to keep`
                    : "Enter PayVessel API Key (PVKEY-...)"
                }
                value={payvesselApiKeyInput}
                onChange={(e) => setPayvesselApiKeyInput(e.target.value)}
                className="w-full rounded-xl border border-[#CBD8D1] py-2 pl-3.5 pr-10 font-mono text-xs disabled:bg-[#F4F7F5]"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? "Hide API key" : "Show API key"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A6B62] hover:text-[#123C2D]"
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              PayVessel Secret Key (Server-Only &amp; Webhook HMAC)
            </label>
            <div className="relative mt-1">
              <input
                type={showSecretKey ? "text" : "password"}
                autoComplete="new-password"
                disabled={!canEditSettings}
                placeholder={
                  secretStatus.payvessel_secret_key_configured
                    ? `Saved (${secretStatus.payvessel_secret_key_masked}) — leave blank to keep`
                    : "Enter PayVessel Secret Key (PVSECRET-...)"
                }
                value={payvesselSecretKeyInput}
                onChange={(e) => setPayvesselSecretKeyInput(e.target.value)}
                className="w-full rounded-xl border border-[#CBD8D1] py-2 pl-3.5 pr-10 font-mono text-xs disabled:bg-[#F4F7F5]"
              />
              <button
                type="button"
                onClick={() => setShowSecretKey((v) => !v)}
                aria-label={showSecretKey ? "Hide secret key" : "Show secret key"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A6B62] hover:text-[#123C2D]"
              >
                {showSecretKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              PayVessel Public Key (Optional Checkout)
            </label>
            <input
              disabled={!canEditSettings}
              placeholder="PVPUBK-..."
              value={form.payvessel_public_key}
              onChange={(e) => setForm({ ...form, payvessel_public_key: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 font-mono text-xs disabled:bg-[#F4F7F5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase text-[#5A6B62]">
              Public Payment &amp; Webhook Base URL (HTTPS)
            </label>
            <input
              disabled={!canEditSettings}
              placeholder="https://admin.ibkhabudget.com"
              value={form.webhook_base_url}
              onChange={(e) => setForm({ ...form, webhook_base_url: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 font-mono text-xs disabled:bg-[#F4F7F5]"
            />
          </div>
        </div>

        {(() => {
          const origin =
            (form.webhook_base_url || (typeof window !== "undefined" ? window.location.origin : "https://your-domain.com")).replace(
              /\/+$/,
              ""
            );
          const endpoints = [
            { label: "PayVessel Webhook Callback URL (PAYVESSEL-HTTP-SIGNATURE)", url: `${origin}/api/webhooks/payvessel` },
            { label: "Website & Android Virtual Account Init URL", url: `${origin}/api/payments/initialize` },
            { label: "Website & Android Payment Verify URL", url: `${origin}/api/payments/verify-reference` }
          ];
          return (
            <div className="space-y-2 rounded-xl border border-[#E2EAE5] bg-[#F9FBFA] p-4">
              <p className="text-xs font-bold text-[#18231D]">PayVessel Integration &amp; Webhook Endpoints</p>
              {endpoints.map((ep) => (
                <div key={ep.url} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#5A6B62]">{ep.label}</p>
                    <p className="font-mono text-[#123C2D]">{ep.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyWebhookUrl(ep.url)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#18231D] hover:bg-[#F4F7F5]"
                  >
                    {copiedUrl === ep.url ? <Check className="h-3.5 w-3.5 text-[#16A36A]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUrl === ep.url ? "Copied" : "Copy"}
                  </button>
                </div>
              ))}
            </div>
          );
        })()}

        <label className="flex items-center gap-2.5 rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] px-3.5 py-2.5 text-xs font-semibold text-[#18231D]">
          <input
            type="checkbox"
            disabled={!canEditSettings}
            checked={form.auto_webhook_enabled}
            onChange={(e) => setForm({ ...form, auto_webhook_enabled: e.target.checked })}
          />
          Auto-Activate Customer Plan Immediately When Verified PayVessel Webhook Arrives
        </label>

        <div className="rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] p-4 text-xs text-[#5A6B62] space-y-1">
          <p className="font-bold text-[#18231D]">PayVessel Setup Steps (docs.payvessel.com)</p>
          <p>1. Get your <strong>Business ID</strong>, <strong>API Key</strong>, and <strong>Secret Key</strong> from your PayVessel Merchant Dashboard and save them above (private secrets stay server-side in <code className="font-mono text-[#123C2D]">admin_secrets/payvessel</code>).</p>
          <p>2. Paste the PayVessel Webhook URL above into your PayVessel Dashboard webhook settings so transfers and checkouts auto-upgrade customers in real time.</p>
          <p>3. Click <strong>Test PayVessel Connection</strong> to verify your credentials and HMAC-SHA512 webhook verification.</p>
        </div>

        {testResult && (
          <div className="space-y-2 rounded-xl border border-[#CBD8D1] bg-white p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#18231D]">PayVessel Diagnostic Result ({testResult.payvessel.mode})</span>
              <span className="text-[#5A6B62]">{new Date(testResult.testedAt).toLocaleTimeString()}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>{testResult.payvessel.message}</span>
              <StatusBadge label={testResult.payvessel.ok ? "PASS" : "CHECK"} tone={testResult.payvessel.ok ? "success" : "warning"} />
            </div>
          </div>
        )}

        {canEditSettings && (
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              disabled={busy || testingPayment}
              onClick={() => void saveSettings({ testAfterSave: true })}
              className="rounded-xl bg-[#123C2D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
            >
              {busy
                ? "Saving PayVessel Keys..."
                : testingPayment
                  ? "Verifying Connection..."
                  : "Save PayVessel Keys & Test Connection"}
            </button>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmSave}
        title="Confirm Platform Configuration Update"
        description="Saving global settings immediately affects payment gateways, registration gates, and maintenance status across the IBKHABUDGET platform."
        confirmLabel="Apply Changes"
        busy={busy}
        onCancel={() => setConfirmSave(false)}
        onConfirm={() => void saveSettings()}
      />
    </div>
  );
}
