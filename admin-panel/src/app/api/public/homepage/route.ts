import { NextResponse } from "next/server";
import { getFirebaseAdmin, toIsoOrNull } from "@/lib/firebase-admin";
import { normalizeHomepageConfig } from "@/lib/homepage-config";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return NextResponse.json(
      { config: normalizeHomepageConfig(null) },
      { headers: CORS_HEADERS }
    );
  }

  try {
    const snap = await conn.db.collection("public_site_config").doc("homepage").get();
    const data = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    const updatedAt = toIsoOrNull(data?.updatedAt) ?? undefined;
    return NextResponse.json(
      { config: normalizeHomepageConfig(data, updatedAt) },
      { headers: CORS_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { config: normalizeHomepageConfig(null) },
      { headers: CORS_HEADERS }
    );
  }
}
