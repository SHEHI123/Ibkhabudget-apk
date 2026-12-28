import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Set Up Business",
  robots: {
    index: false,
    follow: false
  }
};

export default function OnboardingLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
