import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "payments:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const provider = (url.searchParams.get("provider") ?? "ALL").toUpperCase();
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const search = (url.searchParams.get("search") ?? "").trim();

  let query = guard.supabase
    .from("subscription_payments")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .limit(200);

  if (provider !== "ALL") query = query.eq("provider", provider);
  if (status !== "ALL") query = query.eq("verification_status", status);
  if (search) {
    const escaped = search.replace(/[%_,()]/g, "");
    query = query.or(`reference.ilike.%${escaped}%,plan_code.ilike.%${escaped}%`);
  }

  const { data: payments, count, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const userIds = [...new Set((payments ?? []).map((p) => p.user_id))];
  const usersRes =
    userIds.length > 0
      ? await guard.supabase
          .from("users")
          .select("id, full_name, email")
          .in("id", userIds)
      : { data: [] };

  const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const items = (payments ?? []).map((p) => ({
    ...p,
    user: userMap.get(p.user_id) ?? null
  }));

  return NextResponse.json({
    items,
    total: count ?? items.length,
    paystackConfigured: Boolean((process.env.PAYSTACK_SECRET_KEY ?? "").trim()),
    flutterwaveConfigured: Boolean((process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim())
  });
}
