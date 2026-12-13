import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { corsJson, corsPreflight } from "@/lib/cors";
import { getFirebaseAdmin } from "@/lib/firebase-admin";

export async function OPTIONS() {
  return corsPreflight();
}

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return corsJson({ ok: true, tracked: false });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const rawPath = String(body.path ?? "/").trim();
  const path = rawPath.startsWith("/") ? rawPath.slice(0, 160) : "/";
  const referrer = String(body.referrer ?? "").trim().slice(0, 300);
  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 200);
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown";

  const visitorHash = crypto
    .createHash("sha256")
    .update(`${ip}:${userAgent}`)
    .digest("hex")
    .slice(0, 16);

  const dateKey = new Date().toISOString().slice(0, 10);

  try {
    await conn.db.collection("website_visits").add({
      path,
      referrer,
      visitorHash,
      userAgent,
      dateKey,
      createdAt: FieldValue.serverTimestamp()
    });
  } catch {
    return corsJson({ ok: true, tracked: false });
  }

  return corsJson({ ok: true, tracked: true });
}
