import React from "react";
import { AppShell } from "@/components/AppShell";

export default function AppWorkspaceLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <AppShell>{children}</AppShell>;
}
