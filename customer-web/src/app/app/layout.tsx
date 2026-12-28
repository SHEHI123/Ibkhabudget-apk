import type { Metadata } from "next";
import React from "react";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: {
    index: false,
    follow: false
  }
};

export default function AppWorkspaceLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <AppShell>{children}</AppShell>;
}
