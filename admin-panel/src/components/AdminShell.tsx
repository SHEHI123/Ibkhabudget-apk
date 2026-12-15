"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  CreditCard,
  Database,
  FileLock2,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  X
} from "lucide-react";
import { AdminPermission, AdminProfile, ROLE_META, hasPermission } from "@/lib/types";
import { AdminsSection } from "./sections/AdminsSection";
import { AnnouncementsSection } from "./sections/AnnouncementsSection";
import { BusinessesSection } from "./sections/BusinessesSection";
import {
  AuditSecuritySection,
  BackupsSection,
  MonitoringSection,
  SettingsSection
} from "./sections/OperationsSection";
import { OverviewSection } from "./sections/OverviewSection";
import { PaymentsSection } from "./sections/PaymentsSection";
import { RevenueAnalyticsSection } from "./sections/RevenueAnalyticsSection";
import { SubscriptionsSection } from "./sections/SubscriptionsSection";
import { SupportTicketsSection } from "./sections/SupportTicketsSection";
import { UsersSection } from "./sections/UsersSection";
import { WebsiteHomepageSection } from "./sections/WebsiteHomepageSection";
import { StatusBadge } from "./ui/Primitives";

export type NavSectionId =
  | "overview"
  | "users"
  | "businesses"
  | "subscriptions"
  | "payments"
  | "revenue"
  | "tickets"
  | "announcements"
  | "admins"
  | "monitoring"
  | "backups"
  | "audit"
  | "website"
  | "settings";

interface NavItem {
  id: NavSectionId;
  label: string;
  permission: AdminPermission;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", permission: "overview:read", icon: LayoutDashboard },
  { id: "users", label: "Users", permission: "users:read", icon: Users },
  { id: "businesses", label: "Businesses", permission: "businesses:read", icon: Building2 },
  { id: "subscriptions", label: "Subscriptions", permission: "subscriptions:read", icon: Receipt },
  { id: "payments", label: "Payments", permission: "payments:read", icon: CreditCard },
  { id: "revenue", label: "Revenue Analytics", permission: "revenue:read", icon: BarChart3 },
  { id: "tickets", label: "Support Tickets", permission: "tickets:read", icon: LifeBuoy },
  { id: "announcements", label: "Notifications", permission: "announcements:read", icon: Megaphone },
  { id: "admins", label: "Administrators", permission: "admins:read", icon: ShieldCheck },
  { id: "monitoring", label: "System Monitoring", permission: "monitoring:read", icon: Activity },
  { id: "backups", label: "Database Backups", permission: "backups:read", icon: Database },
  { id: "audit", label: "Audit & Security", permission: "audit:read", icon: FileLock2 },
  { id: "website", label: "Website & App", permission: "website:read", icon: Globe },
  { id: "settings", label: "Platform Config", permission: "settings:read", icon: Settings }
];

export function AdminShell({
  token,
  admin,
  onSignOut
}: {
  token: string;
  admin: AdminProfile;
  onSignOut: () => void;
}) {
  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => hasPermission(admin, item.permission)),
    [admin]
  );

  const [activeId, setActiveId] = useState<NavSectionId>(visibleNav[0]?.id ?? "overview");
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeItem = visibleNav.find((n) => n.id === activeId) ?? visibleNav[0];

  function renderSection() {
    switch (activeItem?.id ?? "overview") {
      case "overview":
        return <OverviewSection token={token} />;
      case "users":
        return <UsersSection token={token} admin={admin} />;
      case "businesses":
        return <BusinessesSection token={token} admin={admin} />;
      case "subscriptions":
        return <SubscriptionsSection token={token} admin={admin} />;
      case "payments":
        return <PaymentsSection token={token} admin={admin} />;
      case "revenue":
        return <RevenueAnalyticsSection token={token} />;
      case "tickets":
        return <SupportTicketsSection token={token} admin={admin} />;
      case "announcements":
        return <AnnouncementsSection token={token} admin={admin} />;
      case "admins":
        return <AdminsSection token={token} admin={admin} />;
      case "monitoring":
        return <MonitoringSection token={token} />;
      case "backups":
        return <BackupsSection token={token} admin={admin} />;
      case "audit":
        return <AuditSecuritySection token={token} />;
      case "website":
        return <WebsiteHomepageSection token={token} admin={admin} />;
      case "settings":
        return <SettingsSection token={token} admin={admin} />;
      default:
        return <OverviewSection token={token} />;
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#123C2D] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <div className="flex items-center gap-3">
          <img
            src="/ibkha-logo.jpg"
            alt="IBKHABUDGET logo"
            className="h-10 w-10 rounded-xl object-cover shadow border border-white/15"
          />
          <div>
            <p className="text-sm font-bold tracking-wide">IBKHABUDGET</p>
            <p className="text-[10px] font-semibold tracking-widest text-emerald-300">
              SUPER ADMIN
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-white/70 hover:bg-white/10 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeItem?.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveId(item.id);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-[#16A36A] text-white shadow-sm"
                  : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4 text-xs">
        <p className="truncate font-semibold text-white">{admin.fullName}</p>
        <p className="truncate text-emerald-200/70">{admin.email}</p>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2 font-semibold text-white hover:bg-white/20"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F7F5]">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <div className="flex-1 bg-black/45" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E2EAE5] bg-white/95 px-4 py-3.5 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[#E2EAE5] p-2 text-[#18231D] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-[#18231D]">{activeItem?.label ?? "Overview"}</h1>
              <p className="text-xs text-[#5A6B62]">SMART BUSINESS. BETTER CONTROL.</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge label={ROLE_META[admin.roleCode]?.label ?? admin.roleCode} tone="info" />
            {admin.mfaVerified && <StatusBadge label="MFA Verified" tone="success" />}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{renderSection()}</main>
      </div>
    </div>
  );
}
