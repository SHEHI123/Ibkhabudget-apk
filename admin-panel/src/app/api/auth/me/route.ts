import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req);
  if (!guard.ok) return guard.response;
  return NextResponse.json({ admin: guard.admin });
}
