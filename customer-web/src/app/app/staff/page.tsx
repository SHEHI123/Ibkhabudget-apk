"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Building2, Plus, ShieldCheck, UserCheck, UserX, X } from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { StaffRoleCode } from "@/lib/types";
import { addStaffMemberRecord, toggleStaffActiveRecord } from "@/lib/workspace-service";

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
    firebaseUser,
    activeBusiness,
    activeBranchId,
    branches,
    members,
    activeSubscription,
    notify
  } = useWorkspace();

  const planCode = activeSubscription?.planCode ?? "FREE";
  const maxStaff =
    planCode === "FREE"
      ? 2
      : planCode === "STARTER"
        ? 5
        : planCode === "PROFESSIONAL"
          ? 20
          : 1000;

  const activeStaffCount = useMemo(
    () => members.filter((m) => m.active).length,
    [members]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [roleCode, setRoleCode] = useState<StaffRoleCode>("CASHIER");
  const [branchId, setBranchId] = useState(activeBranchId);
  const [saving, setSaving] = useState(false);

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSaving(true);
    try {
      await addStaffMemberRecord(db, {
        ownerUserId: firebaseUser.uid,
        businessId: activeBusiness.id,
        branchId: branchId || activeBranchId,
        staffName,
        staffEmail,
        staffPhone,
        roleCode,
        planCode,
        activeStaffCount
      });
      notify("Staff member added.", "success");
      setModalOpen(false);
      setStaffName("");
      setStaffEmail("");
      setStaffPhone("");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Staff & Role Permissions</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {activeStaffCount} / {maxStaff >= 1000 ? "Unlimited" : maxStaff} active team member(s)
            on {planCode} plan
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setBranchId(activeBranchId);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" /> Add Staff Member
        </button>
      </div>

      {activeStaffCount >= maxStaff && maxStaff < 1000 && (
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
          return (
            <div
              key={m.id}
              className="flex flex-col justify-between rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-surfaceTint text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-display text-sm font-bold">{m.staffName}</p>
                      <p className="text-xs text-brand-muted">{m.roleCode}</p>
                    </div>
                  </div>
                  <StatusPill
                    label={m.active ? "ACTIVE" : "INACTIVE"}
                    tone={m.active ? "success" : "neutral"}
                  />
                </div>
                <div className="mt-4 space-y-1 text-xs text-brand-muted">
                  <p>{m.staffEmail || "No email"}</p>
                  <p>{m.staffPhone || "No phone"}</p>
                  <p className="inline-flex items-center gap-1 text-brand-text dark:text-brand-darkText">
                    <Building2 className="h-3.5 w-3.5 text-brand-emerald" /> {branchName}
                  </p>
                </div>
              </div>
              {m.roleCode !== "OWNER" && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!db) return;
                    try {
                      await toggleStaffActiveRecord(db, m.id, !m.active);
                      notify(
                        m.active ? `${m.staffName} deactivated.` : `${m.staffName} reactivated.`,
                        "info"
                      );
                    } catch (err) {
                      notify(friendlyFirebaseError(err), "error");
                    }
                  }}
                  className="mt-4 flex items-center justify-center gap-1.5 rounded-xl border border-brand-border py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                >
                  {m.active ? (
                    <>
                      <UserX className="h-3.5 w-3.5 text-red-600" /> Deactivate
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-brand-emerald" /> Activate
                    </>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleAddStaff}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">Add Staff Member</h2>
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
                <label className="mb-1 block text-xs font-semibold">Email</label>
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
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
                    {ROLES.map((r) => (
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
                {saving ? "Saving..." : "Add Staff"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
