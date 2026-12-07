"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, AdminRoleCode, ROLE_META } from "@/lib/types";
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  role_code: AdminRoleCode;
  mfa_enabled: boolean;
  mfa_verified_at: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

interface RoleDef {
  code: AdminRoleCode;
  label: string;
  description: string;
  requiresMfa: boolean;
  permissions: string[];
}

export function AdminsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const isSuperAdmin = admin.roleCode === "SUPER_ADMIN";
  const [items, setItems] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mfaProvisioning, setMfaProvisioning] = useState<{
    email: string;
    manualSecret: string;
    otpAuthUri: string;
  } | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roleCode, setRoleCode] = useState<AdminRoleCode>("SUPPORT_AGENT");
  const [password, setPassword] = useState("");

  const [pendingAction, setPendingAction] = useState<{
    admin: AdminUserRow;
    action: "TOGGLE_ACTIVE" | "RESET_MFA";
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: AdminUserRow[]; roles: RoleDef[] }>("/api/admin/admins", {
        token
      });
      setItems(res.items);
      setRoles(res.roles);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load administrators");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function createAdmin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMfaProvisioning(null);
    try {
      const res = await apiFetch<{
        item: AdminUserRow;
        manualSecret?: string;
        otpAuthUri?: string;
      }>("/api/admin/admins", {
        method: "POST",
        token,
        body: { fullName, email, roleCode, password }
      });
      if (res.manualSecret && res.otpAuthUri) {
        setMfaProvisioning({
          email: res.item.email,
          manualSecret: res.manualSecret,
          otpAuthUri: res.otpAuthUri
        });
      }
      setFullName("");
      setEmail("");
      setPassword("");
      setNotice(`Administrator ${res.item.email} created with role ${ROLE_META[roleCode].label}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create administrator");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(targetId: string, nextRole: AdminRoleCode) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/admins", {
        method: "PATCH",
        token,
        body: { adminId: targetId, action: "CHANGE_ROLE", roleCode: nextRole }
      });
      setNotice("Administrator role updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update role");
    } finally {
      setBusy(false);
    }
  }

  async function runConfirmedAction() {
    if (!pendingAction) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ manualSecret?: string; otpAuthUri?: string }>(
        "/api/admin/admins",
        {
          method: "PATCH",
          token,
          body: {
            adminId: pendingAction.admin.id,
            action: pendingAction.action,
            ...(pendingAction.action === "TOGGLE_ACTIVE"
              ? { isActive: !pendingAction.admin.is_active }
              : {})
          }
        }
      );
      if (pendingAction.action === "RESET_MFA" && res.manualSecret && res.otpAuthUri) {
        setMfaProvisioning({
          email: pendingAction.admin.email,
          manualSecret: res.manualSecret,
          otpAuthUri: res.otpAuthUri
        });
      }
      setNotice("Administrator security control applied.");
      setPendingAction(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {!isSuperAdmin && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Read-only RBAC view: Only the <strong>Super Admin</strong> can create administrators, change roles, or reset MFA credentials.
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {mfaProvisioning && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-xs text-emerald-950">
          <div className="flex items-center gap-2 font-bold">
            <KeyRound className="h-4 w-4 text-[#16A36A]" />
            TOTP MFA Provisioning Secret for {mfaProvisioning.email}
          </div>
          <p className="mt-1">
            Share securely with the administrator to enroll in Google Authenticator / Authy on first sign-in:
          </p>
          <p className="mt-2 break-all rounded-lg bg-white p-2.5 font-mono text-sm font-bold text-[#123C2D]">
            {mfaProvisioning.manualSecret}
          </p>
          <p className="mt-1 break-all text-[11px] text-[#5A6B62]">{mfaProvisioning.otpAuthUri}</p>
        </div>
      )}

      {isSuperAdmin && (
        <form
          onSubmit={createAdmin}
          className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-[#16A36A]" />
            <h3 className="text-base font-bold text-[#18231D]">Create Administrator Account</h3>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name"
              className="rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@ibkhabudget.com"
              className="rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm"
            />
            <select
              value={roleCode}
              onChange={(e) => setRoleCode(e.target.value as AdminRoleCode)}
              className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-sm"
            >
              {Object.entries(ROLE_META).map(([code, meta]) => (
                <option key={code} value={code}>
                  {meta.label} {meta.requiresMfa ? "(MFA Required)" : ""}
                </option>
              ))}
            </select>
            <input
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 10 chars)"
              className="rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm"
            />
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#123C2D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E2F23]"
            >
              {busy ? "Creating..." : "Provision Administrator"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState title="No Administrators" description="No admin accounts exist yet." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">Administrator</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">MFA Status</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3 text-right">Security Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {items.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F9FBFA]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#18231D]">{row.full_name}</p>
                      <p className="text-xs text-[#5A6B62]">{row.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {isSuperAdmin && row.id !== admin.id ? (
                        <select
                          disabled={busy}
                          value={row.role_code}
                          onChange={(e) => changeRole(row.id, e.target.value as AdminRoleCode)}
                          className="rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1 text-xs font-semibold"
                        >
                          {Object.entries(ROLE_META).map(([code, meta]) => (
                            <option key={code} value={code}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <StatusBadge label={ROLE_META[row.role_code]?.label ?? row.role_code} tone="info" />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={
                          row.mfa_enabled
                            ? "TOTP VERIFIED"
                            : ROLE_META[row.role_code]?.requiresMfa
                              ? "PENDING ENROLLMENT"
                              : "OPTIONAL"
                        }
                        tone={
                          row.mfa_enabled
                            ? "success"
                            : ROLE_META[row.role_code]?.requiresMfa
                              ? "warning"
                              : "neutral"
                        }
                      />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={row.is_active ? "ACTIVE" : "DISABLED"}
                        tone={row.is_active ? "success" : "danger"}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isSuperAdmin && row.id !== admin.id ? (
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPendingAction({ admin: row, action: "RESET_MFA" })}
                            className="rounded-lg border border-[#CBD8D1] px-2.5 py-1 text-xs font-semibold hover:bg-[#F4F7F5]"
                          >
                            Reset MFA
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingAction({ admin: row, action: "TOGGLE_ACTIVE" })}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-white ${
                              row.is_active ? "bg-red-600" : "bg-[#16A36A]"
                            }`}
                          >
                            {row.is_active ? "Disable" : "Enable"}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#5A6B62]">
                          {row.id === admin.id ? "Current Session" : "Super Admin Only"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#16A36A]" />
          <h3 className="text-base font-bold text-[#18231D]">Role-Based Access Control Matrix</h3>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {roles.map((r) => (
            <div key={r.code} className="rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-[#123C2D]">{r.label}</p>
                {r.requiresMfa && <StatusBadge label="Mandatory MFA" tone="warning" />}
              </div>
              <p className="mt-1 text-xs text-[#5A6B62]">{r.description}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {r.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#18231D] border border-[#E2EAE5]"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(pendingAction)}
        title={
          pendingAction?.action === "RESET_MFA"
            ? "Reset Administrator MFA"
            : pendingAction?.admin.is_active
              ? "Disable Administrator"
              : "Enable Administrator"
        }
        description={
          pendingAction?.action === "RESET_MFA"
            ? `Generate a fresh TOTP secret for ${pendingAction.admin.email}? They must re-verify on next login.`
            : `Change active access for ${pendingAction?.admin.email ?? ""}?`
        }
        confirmLabel="Confirm"
        danger={pendingAction?.action === "TOGGLE_ACTIVE" && pendingAction.admin.is_active}
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={runConfirmedAction}
      />
    </div>
  );
}
