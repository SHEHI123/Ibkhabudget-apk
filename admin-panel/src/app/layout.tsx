import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "IBKHABUDGET Super Admin — SMART BUSINESS. BETTER CONTROL.",
  description: "Centralized administration, billing, analytics, support, and security console for IBKHABUDGET."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
