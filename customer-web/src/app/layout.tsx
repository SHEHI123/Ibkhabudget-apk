import type { Metadata } from "next";
import React from "react";
import { ToastViewport } from "@/components/BrandMark";
import { WorkspaceProvider } from "@/context/WorkspaceContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "IBKHABUDGET — Smart Business. Better Control.",
  description:
    "Cloud-synced POS, inventory, customer debt ledger, expense tracking, and financial reporting for SMEs on Web and Android."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <WorkspaceProvider>
          {children}
          <ToastViewport />
        </WorkspaceProvider>
      </body>
    </html>
  );
}
