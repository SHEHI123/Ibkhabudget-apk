"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatQuotaValue, isUnlimitedQuota } from "@/lib/entitlements";
import { friendlyFirebaseError, hashPinSha256 } from "@/lib/firebase";
import { getRoleLabel, getRoleSummary } from "@/lib/rbac";
import { BusinessMember, StaffRoleCode } from "@/lib/types";
import {
  addStaffMemberRecord,
  deleteStaffMemberRecord,
  toggleStaffActiveRecord,
  updateStaffMemberRecord
} from "@/lib/workspace-service";

const ROLES: StaffRoleCode[] = [
  "OWNER",
  "ADMIN",
  "MANAGER",
  "CASHIER",
  "INVENTORY_MANAGER",
  "ACCOUNTANT"
];

export default function StaffPage() {
  const {
    db,
    tenantOwnerId,
    isBusinessOwner,
    activeBusiness,
    activeBranchId,
    branches,
    members,
    currentRoleCode,
    activeOperator,
    activeOperatorName,
    hasPermission,
    switchOperator,
    entitlements,
    notify
  } = useWorkspace();

  const canManageStaff = hasPermission("STAFF");

  const planCode = entitlements.effectivePlanCode;
  const maxStaff = entitlements.limits.maxStaff;
  const staffUnlimited = isUnlimitedQuota(maxStaff);

  const activeStaffCount = useMemo(
    () => members.filter((m) => m.active).length,
    [members]
  );

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<BusinessMember | null>(null);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [roleCode, setRoleCode] = useState<StaffRoleCode>("CASHIER");
  const [branchId, setBranchId] = useState(activeBranchId);
  const [pinInput, setPinInput] = useState("");
  const [clearPin, setClearPin] = useState(false);
  const [saving, setSaving] = useState(false);

  // Switch Operator PIN prompt state
  const [pinPromptMember, setPinPromptMember] = useState<BusinessMember | null>(null);
  const [switchPin, setSwitchPin] = useState("");
  const [switching, setSwitching] = useState(false);

  if (!canManageStaff) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-center gap-2 font-display text-base font-bold">
          <Lock className="h-5 w-5" /> Staff & Role Management Restricted
        </div>
        <p className="mt-2 text-xs">
          Your current role (<strong>{getRoleLabel(currentRoleCode)}</strong>) does not have
          permission to manage team members.
        </p>
      </div>
    );
  }

  function openAddModal() {
    setEditingMember(null);
    setStaffName("");
    setStaffEmail("");
    setStaffPhone("");
    setRoleCode("CASHIER");
    setBranchId(activeBranchId);
    setPinInput("");
    setClearPin(false);
    setModalOpen(true);
  }

  function openEditModal(m: BusinessMember) {
    setEditingMember(m);
    setStaffName(m.staffName);
    setStaffEmail(m.staffEmail);
    setStaffPhone(m.staffPhone);
    setRoleCode(m.roleCode);
    setBranchId(m.branchId || activeBranchId);
    setPinInput("");
    setClearPin(false);
    setModalOpen(true);
  }

  async function handleSaveStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !activeBusiness) return;
    if (pinInput.trim() && !/^\d{4,6}$/.test(pinInput.trim())) {
      notify("Operator PIN must be 4 to 6 digits.", "error");
      return;
    }

    setSaving(true);
    try {
      const pinHash = pinInput.trim() ? await hashPinSha256(pinInput.trim()) : undefined;
      if (editingMember) {
        await updateStaffMemberRecord(db, editingMember, {
          staffName,
          staffEmail,
          staffPhone,
          roleCode,
          branchId: branchId || activeBranchId,
          operatorPinHash: pinHash,
          clearPin
        });
        notify(`${staffName} updated.`, "success");
      } else {
        await addStaffMemberRecord(db, {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          branchId: branchId || activeBranchId,
          staffName,
          staffEmail,
          staffPhone,
          roleCode,
          operatorPinHash: pinHash,
          planCode,
          activeStaffCount,
          maxStaffAllowed: maxStaff
        });
        notify("Staff member added & invite ready.", "success");
      }
      setModalOpen(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleStartOperatorShift(m: BusinessMember) {
    if (m.operatorPinHash) {
      setPinPromptMember(m);
      setSwitchPin("");
      return;
    }
    await switchOperator(m);
  }

  async function handleConfirmPinShift(e: React.FormEvent) {
    e.preventDefault();
    if (!pinPromptMember) return;
    setSwitching(true);
    try {
      const ok = await switchOperator(pinPromptMember, switchPin.trim());
      if (ok) {
        setPinPromptMember(null);
        setSwitchPin("");
      }
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Staff, Shifts & Role Permissions</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {activeStaffCount} / {formatQuotaValue(maxStaff)} active team member(s)
            on {planCode} plan
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" /> Add Staff Member
        </button>
      </div>

      {/* Active Operator / Shift Switcher Card */}
      <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-brand-emerald">
              Active Operator Shift (Shared Device / POS Mode)
            </p>
            <h2 className="mt-1 font-display text-base font-bold">
              {activeOperatorName} • {getRoleLabel(currentRoleCode)}
            </h2>
            <p className="text-xs text-brand-muted">
              {getRoleSummary(currentRoleCode)}
            </p>
          </div>
          {activeOperator && isBusinessOwner && (
            <button
              type="button"
              onClick={() => void switchOperator(null)}
              className="rounded-xl bg-brand-deep px-4 py-2 text-xs font-bold text-white hover:bg-brand-deepHover"
            >
              Return to Owner Session
            </button>
          )}
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-brand-bg p-3 text-xs dark:bg-brand-darkBg">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-brand-emerald" />
          <p className="text-brand-muted dark:text-brand-darkMuted">
            <strong className="text-brand-text dark:text-white">Two Ways Staff Can Work:</strong>{" "}
            (1) Enter a staff member&apos;s verified email so they can sign in on their own phone or
            browser with <strong>{activeBusiness?.name}</strong> auto-linked; or (2) Switch Operator
            Shift right on this counter device using their optional 4-digit PIN.
          </p>
        </div>
      </div>

      {!staffUnlimited && activeStaffCount >= maxStaff && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Staff limit ({maxStaff}) reached on <strong>{planCode}</strong> plan.
            </span>
          </div>
          <Link
            href="/app/billing"
            className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white"
          >
            Upgrade Plan
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {members.map((m) => {
          const branchName = branches.find((b) => b.id === m.branchId)?.name ?? "Main Branch";
          const isCurrentOp = activeOperator?.id === m.id;
          return (
            <div
              key={m.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm ${
                isCurrentOp
                  ? "border-brand-emerald bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/20"
                  : "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-surfaceTint text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-display text-sm font-bold">{m.staffName}</p>
                      <p className="text-xs font-semibold text-brand-emerald">{m.roleCode}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <StatusPill
                      label={m.active ? "ACTIVE" : "INACTIVE"}
                      tone={m.active ? "success" : "neutral"}
                    />
                    {m.userId && (
                      <span className="text-[10px] font-semibold text-brand-emerald">
                        Account Linked
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-4 space-y-1 text-xs text-brand-muted">
                  <p>{m.staffEmail || "No invite email"}</p>
                  <p>{m.staffPhone || "No phone"}</p>
                  <p className="inline-flex items-center gap-1 text-brand-text dark:text-brand-darkText">
                    <Building2 className="h-3.5 w-3.5 text-brand-emerald" /> {branchName}
                  </p>
                  {m.operatorPinHash && (
                    <p className="inline-flex items-center gap-1 pl-2 text-[11px] font-semibold text-brand-deep dark:text-brand-emeraldLight">
                      <KeyRound className="h-3 w-3" /> PIN Protected
                    </p>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-brand-muted">{getRoleSummary(m.roleCode)}</p>
              </div>

              <div className="mt-4 space-y-2">
                {m.active && isBusinessOwner && m.roleCode !== "OWNER" && (
                  <button
                    type="button"
                    onClick={() => void handleStartOperatorShift(m)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-surfaceTint py-2 text-xs font-bold text-brand-deep hover:bg-brand-emeraldContainer dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {isCurrentOp ? "Active Shift" : "Switch To This Staff"}
                  </button>
                )}

                {m.roleCode !== "OWNER" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-brand-border py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!db) return;
                        try {
                          await toggleStaffActiveRecord(db, m, !m.active);
                          notify(
                            m.active ? `${m.staffName} deactivated.` : `${m.staffName} reactivated.`,
                            "info"
                          );
                        } catch (err) {
                          notify(friendlyFirebaseError(err), "error");
                        }
                      }}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-brand-border py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                    >
                      {m.active ? (
                        <>
                          <UserX className="h-3.5 w-3.5 text-red-600" /> Disable
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5 text-brand-emerald" /> Enable
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${m.staffName}`}
                      onClick={async () => {
                        if (!db) return;
                        try {
                          await deleteStaffMemberRecord(db, m);
                          notify(`${m.staffName} removed from staff.`, "info");
                        } catch (err) {
                          notify(friendlyFirebaseError(err), "error");
                        }
                      }}
                      className="rounded-xl border border-red-200 px-2.5 py-2 text-red-600 hover:bg-red-50 dark:border-red-900/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Staff Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveStaff}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                {editingMember ? `Edit ${editingMember.staffName}` : "Add Staff Member"}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Staff Name *</label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Google / Login Email (for cross-device sign-in)
                </label>
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="staff@example.com"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Phone</label>
                <input
                  type="tel"
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Role</label>
                  <select
                    value={roleCode}
                    onChange={(e) => setRoleCode(e.target.value as StaffRoleCode)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    {ROLES.filter((r) => editingMember?.roleCode === "OWNER" || r !== "OWNER").map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Branch</label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="rounded-lg bg-brand-bg px-3 py-2 text-[11px] text-brand-muted dark:bg-brand-darkBg">
                <strong>{getRoleLabel(roleCode)}:</strong> {getRoleSummary(roleCode)}
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Operator Shift PIN (optional, 4–6 digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                  placeholder={editingMember?.operatorPinHash ? "Leave blank to keep existing PIN" : "e.g. 1234"}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
                {editingMember?.operatorPinHash && (
                  <label className="mt-1.5 flex items-center gap-2 text-[11px] text-brand-muted">
                    <input
                      type="checkbox"
                      checked={clearPin}
                      onChange={(e) => setClearPin(e.target.checked)}
                    />
                    Remove existing shift PIN
                  </label>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white"
              >
                {saving ? "Saving..." : editingMember ? "Save Changes" : "Add Staff"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Operator PIN Modal */}
      {pinPromptMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConfirmPinShift}
            className="w-full max-w-xs rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-base font-bold">
                Enter PIN for {pinPromptMember.staffName}
              </h2>
              <button type="button" onClick={() => setPinPromptMember(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="password"
              inputMode="numeric"
              required
              autoFocus
              maxLength={6}
              value={switchPin}
              onChange={(e) => setSwitchPin(e.target.value.replace(/\D/g, ""))}
              placeholder="4–6 digit PIN"
              className="w-full rounded-xl border border-brand-border bg-brand-bg px-3.5 py-2.5 text-center font-mono text-lg tracking-widest outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
            />
            <button
              type="submit"
              disabled={switching}
              className="mt-4 w-full rounded-xl bg-brand-emerald py-2.5 text-xs font-bold text-white"
            >
              {switching ? "Verifying..." : "Unlock Shift"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
