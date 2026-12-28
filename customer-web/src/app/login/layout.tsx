import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Sign In",
  description:
    "Sign in to your IBKHABUDGET business workspace to manage sales, POS, stock, customer debts, expenses, and financial reports.",
  alternates: {
    canonical: "/login"
  }
};

export default function LoginLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
