export type AdminRoleCode =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "FINANCE_ADMIN"
  | "SUPPORT_AGENT"
  | "TECHNICAL_ADMIN"
  | "MARKETING_ADMIN";

export type AdminPermission =
  | "overview:read"
  | "users:read"
  | "users:write"
  | "businesses:read"
  | "businesses:write"
  | "subscriptions:read"
  | "subscriptions:write"
  | "payments:read"
  | "payments:verify"
  | "payments:refund"
  | "revenue:read"
  | "tickets:read"
  | "tickets:write"
  | "announcements:read"
  | "announcements:write"
  | "admins:read"
  | "admins:manage"
  | "monitoring:read"
  | "backups:read"
  | "backups:write"
  | "audit:read"
  | "settings:read"
  | "settings:write"
  | "website:read"
  | "website:write"
  | "support_access:request"
  | "support_access:inspect";

export const PRIVILEGED_MFA_ROLES: ReadonlySet<AdminRoleCode> = new Set([
  "SUPER_ADMIN",
  "ADMIN",
  "FINANCE_ADMIN",
  "TECHNICAL_ADMIN"
]);

export const ROLE_META: Record<
  AdminRoleCode,
  { label: string; description: string; requiresMfa: boolean }
> = {
  SUPER_ADMIN: {
    label: "Super Admin",
    description: "Unrestricted control over admin permissions, MFA, and critical platform settings.",
    requiresMfa: true
  },
  ADMIN: {
    label: "Admin",
    description: "Manages users, businesses, announcements, and daily platform operations.",
    requiresMfa: true
  },
  FINANCE_ADMIN: {
    label: "Finance Admin",
    description: "Manages subscription pricing, PayVessel verification, refunds, and revenue.",
    requiresMfa: true
  },
  SUPPORT_AGENT: {
    label: "Support Agent",
    description: "Resolves customer tickets and requests audited, time-bounded diagnostic access.",
    requiresMfa: false
  },
  TECHNICAL_ADMIN: {
    label: "Technical Admin",
    description: "Monitors system logs, Edge Function webhooks, sync health, and database backups.",
    requiresMfa: true
  },
  MARKETING_ADMIN: {
    label: "Marketing Admin",
    description: "Manages targeted notifications, announcements, and growth performance.",
    requiresMfa: false
  }
};

export const ROLE_PERMISSIONS: Record<AdminRoleCode, AdminPermission[]> = {
  SUPER_ADMIN: [
    "overview:read",
    "users:read",
    "users:write",
    "businesses:read",
    "businesses:write",
    "subscriptions:read",
    "subscriptions:write",
    "payments:read",
    "payments:verify",
    "payments:refund",
    "revenue:read",
    "tickets:read",
    "tickets:write",
    "announcements:read",
    "announcements:write",
    "admins:read",
    "admins:manage",
    "monitoring:read",
    "backups:read",
    "backups:write",
    "audit:read",
    "settings:read",
    "settings:write",
    "website:read",
    "website:write",
    "support_access:request",
    "support_access:inspect"
  ],
  ADMIN: [
    "overview:read",
    "users:read",
    "users:write",
    "businesses:read",
    "businesses:write",
    "subscriptions:read",
    "payments:read",
    "revenue:read",
    "tickets:read",
    "tickets:write",
    "announcements:read",
    "announcements:write",
    "admins:read",
    "audit:read",
    "settings:read",
    "settings:write",
    "website:read",
    "website:write",
    "support_access:request"
  ],
  FINANCE_ADMIN: [
    "overview:read",
    "businesses:read",
    "subscriptions:read",
    "subscriptions:write",
    "payments:read",
    "payments:verify",
    "payments:refund",
    "revenue:read",
    "audit:read",
    "settings:read",
    "settings:write"
  ],
  SUPPORT_AGENT: [
    "overview:read",
    "users:read",
    "businesses:read",
    "subscriptions:read",
    "tickets:read",
    "tickets:write",
    "support_access:request",
    "support_access:inspect"
  ],
  TECHNICAL_ADMIN: [
    "overview:read",
    "businesses:read",
    "monitoring:read",
    "backups:read",
    "backups:write",
    "audit:read",
    "settings:read",
    "settings:write"
  ],
  MARKETING_ADMIN: [
    "overview:read",
    "businesses:read",
    "subscriptions:read",
    "announcements:read",
    "announcements:write",
    "revenue:read"
  ]
};

export interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
  roleCode: AdminRoleCode;
  permissions: AdminPermission[];
  mfaEnabled: boolean;
  mfaRequired: boolean;
  mfaVerified: boolean;
  lastLoginAt: string | null;
}

export function hasPermission(
  admin: Pick<AdminProfile, "permissions"> | null | undefined,
  perm: AdminPermission
): boolean {
  return Boolean(admin && admin.permissions.includes(perm));
}

export function formatNairaMinor(minor: number, currency = "NGN"): string {
  const symbol =
    currency === "USD"
      ? "$"
      : currency === "GHS"
        ? "₵"
        : currency === "KES"
          ? "KSh "
          : currency === "GBP"
            ? "£"
            : currency === "EUR"
              ? "€"
              : "₦";
  const amount = (Number(minor) || 0) / 100;
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}
