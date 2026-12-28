import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Create Free Account",
  description:
    "Start using IBKHABUDGET free on Web and Android. Track sales, manage inventory, record expenses, and collect customer debts easily.",
  alternates: {
    canonical: "/register"
  }
};

export default function RegisterLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
