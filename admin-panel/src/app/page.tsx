"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { AuthGate, HealthStatus } from "@/components/AuthGate";
import { LoadingState } from "@/components/ui/Primitives";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile } from "@/lib/types";

export default function HomePage() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const visitTrackedRef = useRef(false);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<HealthStatus>("/api/health");
      setHealth(res);
    } catch (err) {
      const detail = err instanceof Error && err.message ? err.message : "Network or server error";
      setHealth({
        firebaseConfigured: false,
        schemaReady: false,
        bootstrapNeeded: false,
        message: `Unable to reach the admin backend API (${detail}).`
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    if (!visitTrackedRef.current) {
      visitTrackedRef.current = true;
      fetch("/api/track-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: typeof window !== "undefined" ? window.location.pathname : "/",
          referrer: typeof document !== "undefined" ? document.referrer : ""
        })
      }).catch(() => {});
    }
  }, [checkHealth]);

  if (loading || !health) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7F5] p-6">
        <div className="w-full max-w-md">
          <LoadingState label="Connecting to IBKHABUDGET platform backend..." />
        </div>
      </div>
    );
  }

  if (!token || !admin) {
    return (
      <AuthGate
        health={health}
        onAuthenticated={(newToken, profile) => {
          setToken(newToken);
          setAdmin(profile);
        }}
        onRecheckHealth={checkHealth}
      />
    );
  }

  return (
    <AdminShell
      token={token}
      admin={admin}
      onSignOut={() => {
        setToken(null);
        setAdmin(null);
        checkHealth();
      }}
    />
  );
}
