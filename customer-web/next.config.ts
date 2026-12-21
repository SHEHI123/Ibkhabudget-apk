import type { NextConfig } from "next";

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || "gen-lang-client-0468854742";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    unoptimized: true
  },
  async rewrites() {
    return [
      {
        source: "/__/auth/:path*",
        destination: `https://${FIREBASE_PROJECT_ID}.firebaseapp.com/__/auth/:path*`
      },
      {
        source: "/__/firebase/init.json",
        destination: `https://${FIREBASE_PROJECT_ID}.firebaseapp.com/__/firebase/init.json`
      }
    ];
  }
};

export default nextConfig;
