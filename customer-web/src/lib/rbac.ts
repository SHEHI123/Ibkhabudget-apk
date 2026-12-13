import { StaffRoleCode } from "./types";

export type AppPermission =
  | "POS"
  | "INVENTORY"
  | "PURCHASES"
  | "EXPENSES"
  | "REPORTS"
  | "CUSTOMERS"
  | "SUPPLIERS"
  | "STAFF"
  | "SETTINGS"
  | "BILLING"
  | "REVERSE_SALE";

const ALL_PERMISSIONS: AppPermission[] = [
  "POS",
  "INVENTORY",
  "PURCHASES",
  "EXPENSES",
  "REPORTS",
  "CUSTOMERS",
  "SUPPLIERS",
  "STAFF",
  "SETTINGS",
  "BILLING",
  "REVERSE_SALE"
];

const ROLE_PERMISSIONS: Record<StaffRoleCode, ReadonlyArray<AppPermission>> = {
  OWNER: ALL_PERMISSIONS,
  ADMIN: [
    "POS",
    "INVENTORY",
    "PURCHASES",
    "EXPENSES",
    "REPORTS",
    "CUSTOMERS",
    "SUPPLIERS",
    "STAFF",
    "SETTINGS",
    "REVERSE_SALE"
  ],
  MANAGER: [
    "POS",
    "INVENTORY",
    "PURCHASES",
    "EXPENSES",
    "REPORTS",
    "CUSTOMERS",
    "SUPPLIERS",
    "STAFF",
    "REVERSE_SALE"
  ],
  CASHIER: ["POS", "CUSTOMERS"],
  INVENTORY_MANAGER: ["INVENTORY", "PURCHASES", "SUPPLIERS"],
  ACCOUNTANT: ["EXPENSES", "REPORTS", "CUSTOMERS", "SUPPLIERS"]
};

export function hasRolePermission(role: StaffRoleCode, permission: AppPermission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRoleLabel(role: StaffRoleCode): string {
  switch (role) {
    case "OWNER":
      return "Owner (Full Access)";
    case "ADMIN":
      return "Administrator";
    case "MANAGER":
      return "Store Manager";
    case "CASHIER":
      return "POS Cashier";
    case "INVENTORY_MANAGER":
      return "Inventory Manager";
    case "ACCOUNTANT":
      return "Accountant";
    default:
      return role;
  }
}

export function getRoleSummary(role: StaffRoleCode): string {
  switch (role) {
    case "OWNER":
      return "Full control of shops, billing, staff, reports, and reversals.";
    case "ADMIN":
      return "Full operations, staff, settings, POS, inventory, and reports.";
    case "MANAGER":
      return "POS, inventory, purchases, expenses, customers, suppliers, staff, and sale reversals.";
    case "CASHIER":
      return "POS checkout, receipt printing, and customer lookup/debt payments.";
    case "INVENTORY_MANAGER":
      return "Manage products, stock adjustments, purchase orders, and suppliers.";
    case "ACCOUNTANT":
      return "Financial reports, operating expenses, customer debts, and supplier payables.";
    default:
      return "Team member";
  }
}
