import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "monitoring:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const level = (url.searchParams.get("level") ?? "ALL").toUpperCase();
  const service = (url.searchParams.get("service") ?? "ALL").toUpperCase();

  let logQuery = guard.supabase
    .from("system_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(150);

  if (level !== "ALL") logQuery = logQuery.eq("level", level);
  if (service !== "ALL") logQuery = logQuery.eq("service", service);

  const [logsRes, syncPendingRes, syncFailedRes, syncSyncedRes] = await Promise.all([
    logQuery,
    guard.supabase.from("sync_queue").select("id", { count: "exact", head: true }).eq("status", "PENDING"),
    guard.supabase.from("sync_queue").select("id", { count: "exact", head: true }).eq("status", "FAILED"),
    guard.supabase.from("sync_queue").select("id", { count: "exact", head: true }).eq("status", "SYNCED")
  ]);

  if (logsRes.error) return NextResponse.json({ error: logsRes.error.message }, { status: 500 });

  return NextResponse.json({
    logs: logsRes.data ?? [],
    syncHealth: {
      pending: syncPendingRes.count ?? 0,
      failed: syncFailedRes.count ?? 0,
      synced: syncSyncedRes.count ?? 0
    }
  });
}
