import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  const conn = getSupabaseAdmin();
  if (!conn.configured || !conn.client) {
    return NextResponse.json({
      supabaseConfigured: false,
      schemaReady: false,
      bootstrapNeeded: false,
      passcodeRequired: Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim()),
      message: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server environment variables."
    });
  }

  try {
    const { count, error } = await conn.client
      .from("admin_users")
      .select("id", { count: "exact", head: true })
      .eq("role_code", "SUPER_ADMIN");

    if (error) {
      return NextResponse.json({
        supabaseConfigured: true,
        schemaReady: false,
        bootstrapNeeded: false,
        passcodeRequired: Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim()),
        message: `Connected to Supabase, but admin schema is not migrated yet: ${error.message}`
      });
    }

    return NextResponse.json({
      supabaseConfigured: true,
      schemaReady: true,
      bootstrapNeeded: (count ?? 0) === 0,
      passcodeRequired: Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim())
    });
  } catch (err) {
    return NextResponse.json({
      supabaseConfigured: true,
      schemaReady: false,
      bootstrapNeeded: false,
      message: err instanceof Error ? err.message : "Database health check failed"
    });
  }
}
