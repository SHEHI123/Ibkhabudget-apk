"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CreditCard,
  FileSpreadsheet,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Truck,
  User,
  Users,
  Wifi,
  WifiOff,
  X
} from "lucide-react";
import { BrandLogoMark, BusinessAvatar, StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { t } from "@/lib/i18n";
import { AppPermission, getRoleLabel } from "@/lib/rbac";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    authLoading,
    businessesLoaded,
    configured,
    firebaseUser,
    userProfile,
    businesses,
    activeBusiness,
    setActiveBusinessId,
    branches,
    activeBranchId,
    setActiveBranchId,
    branchFilterMode,
    setBranchFilterMode,
    currentRoleCode,
    activeOperator,
    activeOperatorName,
    hasPermission,
    switchOperator,
    notifications,
    entitlements,
    announcements,
    isOnline,
    syncing,
    lang,
    setLang,
    theme,
    setTheme,
    logout
  } = useWorkspace();

  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!configured || !firebaseUser) {
      router.replace("/login");
      return;
    }
    if (!businessesLoaded) return;
    if (businesses.length === 0) {
      router.replace("/onboarding");
    }
  }, [authLoading, businessesLoaded, configured, firebaseUser, businesses.length, router]);

  if (authLoading || !firebaseUser || !businessesLoaded || !activeBusiness) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-bg dark:bg-brand-darkBg">
        <div className="flex flex-col items-center gap-3">
          <BrandLogoMark size={48} />
          <p className="text-sm font-medium text-brand-muted dark:text-brand-darkMuted">
            Loading your IBKHABUDGET workspace...
          </p>
        </div>
      </div>
    );
  }

  if (userProfile?.suspended) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-bg p-4 dark:bg-brand-darkBg">
        <div className="max-w-md rounded-2xl border border-red-300 bg-white p-7 text-center shadow-lg dark:border-red-900 dark:bg-brand-darkSurface">
          <h1 className="font-display text-xl font-bold text-red-600">Account Suspended</h1>
          <p className="mt-2 text-sm text-brand-muted dark:text-brand-darkMuted">
            Your IBKHABUDGET account has been suspended by an administrator. Contact platform
            support for assistance.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="mt-5 rounded-xl bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const planCode = entitlements.effectivePlanCode;
  const planPillTone = entitlements.isExpired
    ? "danger"
    : entitlements.isGracePeriod
      ? "warning"
      : "success";
  const latestAnnouncement = announcements[0];

  const allNavItems: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    permission?: AppPermission;
    badge?: number;
  }> = [
    { href: "/app", label: t(lang, "nav_dashboard"), icon: LayoutDashboard },
    { href: "/app/pos", label: t(lang, "nav_pos"), icon: ShoppingCart, permission: "POS" },
    { href: "/app/inventory", label: t(lang, "nav_inventory"), icon: Package, permission: "INVENTORY" },
    { href: "/app/sales", label: t(lang, "nav_sales"), icon: History },
    { href: "/app/purchases", label: t(lang, "nav_purchases"), icon: ShoppingBag, permission: "PURCHASES" },
    { href: "/app/customers", label: t(lang, "nav_customers"), icon: Users, permission: "CUSTOMERS" },
    { href: "/app/suppliers", label: t(lang, "nav_suppliers"), icon: Truck, permission: "SUPPLIERS" },
    { href: "/app/expenses", label: t(lang, "nav_expenses"), icon: Receipt, permission: "EXPENSES" },
    { href: "/app/reports", label: t(lang, "nav_reports"), icon: BarChart3, permission: "REPORTS" },
    { href: "/app/staff", label: t(lang, "nav_staff"), icon: Building2, permission: "STAFF" },
    {
      href: "/app/notifications",
      label: t(lang, "nav_notifications"),
      icon: Bell,
      badge: unreadCount
    },
    { href: "/app/billing", label: t(lang, "nav_billing"), icon: CreditCard, permission: "BILLING" },
    { href: "/app/settings", label: t(lang, "nav_settings"), icon: Settings, permission: "SETTINGS" },
    { href: "/app/profile", label: t(lang, "nav_profile"), icon: User },
    { href: "/app/support", label: t(lang, "nav_support"), icon: HelpCircle }
  ];

  const navItems = allNavItems.filter(
    (item) => !item.permission || hasPermission(item.permission)
  );

  const mobileBottomItems = [
    { href: "/app", label: "Home", icon: LayoutDashboard },
    ...(hasPermission("INVENTORY")
      ? [{ href: "/app/inventory", label: "Stock", icon: Package }]
      : []),
    ...(hasPermission("POS")
      ? [{ href: "/app/pos", label: "POS", icon: ShoppingCart }]
      : []),
    ...(hasPermission("REPORTS")
      ? [{ href: "/app/reports", label: "Reports", icon: FileSpreadsheet }]
      : []),
    { href: "/app/profile", label: "Profile", icon: User }
  ];

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
      {navItems.map((item) => {
        const active =
          item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-brand-deep text-white shadow-sm dark:bg-brand-emerald"
                : "text-brand-muted hover:bg-brand-surfaceTint hover:text-brand-deep dark:text-brand-darkMuted dark:hover:bg-brand-darkSurfaceVariant dark:hover:text-white"
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge && item.badge > 0 ? (
              <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-brand-bg text-brand-text dark:bg-brand-darkBg dark:text-brand-darkText">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface lg:flex">
        <div className="flex items-center gap-3 border-b border-brand-border px-4 py-4 dark:border-brand-darkBorder">
          <BrandLogoMark size={38} />
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold tracking-tight text-brand-deep dark:text-white">
              IBKHABUDGET
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              <StatusPill label={`${planCode} PLAN`} tone={planPillTone} />
              <StatusPill label={currentRoleCode} tone="neutral" />
            </div>
          </div>
        </div>
        {renderNavLinks()}
        <div className="border-t border-brand-border p-3 dark:border-brand-darkBorder">
          {activeOperator && (
            <button
              type="button"
              onClick={() => void switchOperator(null)}
              className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-200 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> End {activeOperator.staffName} Shift
            </button>
          )}
          <button
            type="button"
            onClick={() => logout()}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <LogOut className="h-4 w-4" />
            {t(lang, "action_sign_out")}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between border-b border-brand-border px-4 py-4 dark:border-brand-darkBorder">
              <div className="flex items-center gap-2.5">
                <BrandLogoMark size={34} />
                <div>
                  <span className="block font-display text-sm font-bold">IBKHABUDGET</span>
                  <span className="block text-[10px] font-semibold text-brand-muted">
                    {getRoleLabel(currentRoleCode)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1 text-brand-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
            <div className="border-t border-brand-border p-3 dark:border-brand-darkBorder">
              {activeOperator && (
                <button
                  type="button"
                  onClick={() => {
                    void switchOperator(null);
                    setMobileOpen(false);
                  }}
                  className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900"
                >
                  End {activeOperator.staffName} Shift
                </button>
              )}
              <button
                type="button"
                onClick={() => logout()}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-red-600"
              >
                <LogOut className="h-4 w-4" />
                {t(lang, "action_sign_out")}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="no-print sticky top-0 z-30 border-b border-brand-border bg-white/95 px-3 py-2.5 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/95 sm:px-6 sm:py-3">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="shrink-0 rounded-xl border border-brand-border p-2 text-brand-text dark:border-brand-darkBorder dark:text-white lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="hidden shrink-0 sm:block">
                <BusinessAvatar logoUri={activeBusiness.logoUri} name={activeBusiness.name} />
              </div>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:gap-2">
                <select
                  aria-label="Active business"
                  value={activeBusiness.id}
                  onChange={(e) => {
                    if (e.target.value === "__NEW__") {
                      router.push("/onboarding?new=1");
                    } else {
                      setActiveBusinessId(e.target.value);
                    }
                  }}
                  className="min-w-0 max-w-[155px] truncate rounded-xl border border-brand-border bg-brand-bg px-2.5 py-1.5 font-display text-xs font-bold outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg sm:max-w-[230px] sm:text-sm"
                >
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.currencyCode})
                    </option>
                  ))}
                  <option value="__NEW__">+ Register New Business</option>
                </select>
                {branches.length > 0 && (
                  <select
                    aria-label="Active branch"
                    value={activeBranchId}
                    onChange={(e) => {
                      setActiveBranchId(e.target.value);
                      if (branchFilterMode === "ALL") {
                        setBranchFilterMode("ACTIVE");
                      }
                    }}
                    className={`min-w-0 max-w-[115px] truncate rounded-xl border border-brand-border bg-brand-bg px-2 py-1.5 text-[11px] font-semibold outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg sm:max-w-[170px] sm:px-2.5 sm:text-xs ${
                      branches.length === 1 ? "hidden sm:block" : "block"
                    }`}
                  >
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </select>
                )}
                {branches.length > 1 && entitlements.capabilities.featureBranchTransfers && (
                  <button
                    type="button"
                    onClick={() =>
                      setBranchFilterMode(branchFilterMode === "ALL" ? "ACTIVE" : "ALL")
                    }
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                      branchFilterMode === "ALL"
                        ? "bg-brand-emerald text-white"
                        : "border border-brand-border bg-white text-brand-muted hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                    }`}
                    title="Toggle between viewing all branches together or only the selected branch"
                  >
                    {branchFilterMode === "ALL" ? "All Branches" : "Single Branch"}
                  </button>
                )}
                <span className="hidden items-center gap-1 rounded-xl border border-brand-border bg-brand-surfaceTint px-2.5 py-1 text-[11px] font-bold text-brand-deep dark:border-brand-darkBorder dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight md:inline-flex">
                  <ShieldCheck className="h-3 w-3" />
                  {activeOperatorName} ({currentRoleCode})
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <span
                title={syncing ? "Syncing..." : isOnline ? t(lang, "action_sync") : "Offline Cache"}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                  isOnline
                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                }`}
              >
                {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                <span className="hidden sm:inline">
                  {syncing ? "Syncing..." : isOnline ? t(lang, "action_sync") : "Offline Cache"}
                </span>
              </span>

              <button
                type="button"
                onClick={() => setLang(lang === "en" ? "ha" : "en")}
                className="rounded-xl border border-brand-border px-2 py-1.5 text-[11px] font-bold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:hover:bg-brand-darkSurfaceVariant sm:px-2.5 sm:text-xs"
              >
                {lang.toUpperCase()}
              </button>

              <button
                type="button"
                aria-label="Toggle color theme"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="rounded-xl border border-brand-border p-1.5 hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:hover:bg-brand-darkSurfaceVariant sm:p-2"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <Link
                href="/app/notifications"
                className="relative rounded-xl border border-brand-border p-1.5 hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:hover:bg-brand-darkSurfaceVariant sm:p-2"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>

              {hasPermission("POS") && (
                <Link
                  href="/app/pos"
                  className="hidden items-center gap-1.5 rounded-xl bg-brand-emerald px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 sm:inline-flex"
                >
                  <Plus className="h-3.5 w-3.5" /> New Sale
                </Link>
              )}
            </div>
          </div>
        </header>

        {latestAnnouncement && (
          <div className="no-print border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200 sm:px-6">
            <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2">
              <p className="truncate">
                <strong>{latestAnnouncement.title}:</strong> {latestAnnouncement.body}
              </p>
              <Link href="/app/support" className="shrink-0 font-semibold underline">
                Details
              </Link>
            </div>
          </div>
        )}

        {(entitlements.isGracePeriod || entitlements.downgradedToFree) && (
          <div
            className={`no-print border-b px-4 py-2.5 text-xs sm:px-6 ${
              entitlements.downgradedToFree
                ? "border-red-300 bg-red-50 text-red-950 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
            }`}
          >
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {entitlements.downgradedToFree ? (
                  <span>
                    Your <strong>{entitlements.rawPlanCode}</strong> subscription expired. Your
                    workspace is running on <strong>FREE</strong> plan limits (existing data is
                    safe).
                  </span>
                ) : (
                  <span>
                    Grace Period: Your <strong>{entitlements.rawPlanCode}</strong> subscription needs
                    renewal within <strong>{entitlements.graceDaysRemaining ?? 0} day(s)</strong>{" "}
                    before downgrading to Free caps.
                  </span>
                )}
              </p>
              {hasPermission("BILLING") && (
                <Link
                  href="/app/billing"
                  className={`shrink-0 rounded-lg px-3 py-1 font-bold text-white ${
                    entitlements.downgradedToFree ? "bg-red-600" : "bg-amber-600"
                  }`}
                >
                  Renew with PayVessel
                </Link>
              )}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 pb-24 sm:p-6 lg:pb-8">
          {children}
        </main>

        {/* Mobile Bottom Bar */}
        <nav className="no-print fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-brand-border bg-white/95 py-2 backdrop-blur dark:border-brand-darkBorder dark:bg-brand-darkSurface/95 lg:hidden">
          {mobileBottomItems.map((b) => {
            const active = b.href === "/app" ? pathname === "/app" : pathname.startsWith(b.href);
            const Icon = b.icon;
            return (
              <Link
                key={b.href}
                href={b.href}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-semibold ${
                  active ? "text-brand-emerald" : "text-brand-muted dark:text-brand-darkMuted"
                }`}
              >
                <Icon className="h-4 w-4" />
                {b.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
