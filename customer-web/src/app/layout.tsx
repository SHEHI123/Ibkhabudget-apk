import type { Metadata } from "next";
import { JetBrains_Mono, Outfit, Plus_Jakarta_Sans } from "next/font/google";
import React from "react";
import { ToastViewport } from "@/components/BrandMark";
import { WorkspaceProvider } from "@/context/WorkspaceContext";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-outfit"
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta"
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-mono"
});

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
    <html
      lang="en"
      suppressHydrationWarning
      className={`${outfit.variable} ${jakarta.variable} ${mono.variable}`}
    >
      <body className="min-h-screen antialiased">
        <WorkspaceProvider>
          {children}
          <ToastViewport />
        </WorkspaceProvider>
      </body>
    </html>
  );
}
