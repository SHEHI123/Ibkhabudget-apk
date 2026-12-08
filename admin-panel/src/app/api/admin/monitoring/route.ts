import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "monitoring:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const level = (url.searchParams.get("level") ?? "ALL").toUpperCase();
  const service = (url.searchParams.get("service") ?? "ALL").toUpperCase();

  const [logsSnap, bizCount, prodCount, saleCount, expCount, auditErrSnap] = await Promise.all([
    guard.db.collection("system_logs").limit(250).get(),
    guard.db.collection("businesses").count().get(),
    guard.db.collection("products").count().get(),
    guard.db.collection("sales").count().get(),
    guard.db.collection("expenses").count().get(),
    guard.db.collection("system_logs").where("level", "in", ["ERROR", "CRITICAL"]).count().get()
  ]);

  let logs = logsSnap.docs
    .map((doc) => {
      const l = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        level: String(l.level ?? "INFO"),
        service: String(l.service ?? "API"),
        message: String(l.message ?? ""),
        trace_id: (l.traceId ?? l.trace_id ?? null) as string | null,
        created_at: toIso(l.createdAt ?? l.created_at),
        _sortMs: toEpochMs(l.createdAt ?? l.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (level !== "ALL") logs = logs.filter((l) => l.level.toUpperCase() === level);
  if (service !== "ALL") logs = logs.filter((l) => l.service.toUpperCase() === service);

  const syncedRecords =
    bizCount.data().count +
    prodCount.data().count +
    saleCount.data().count +
    expCount.data().count;

  return NextResponse.json({
    logs: logs.slice(0, 150).map(({ _sortMs: _ignored, ...rest }) => rest),
    syncHealth: {
      pending: 0,
      failed: auditErrSnap.data().count,
      synced: syncedRecords
    }
  });
}
