import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { getPayVesselConfig } from "@/lib/payvessel";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "payments:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const provider = (url.searchParams.get("provider") ?? "ALL").toUpperCase();
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();

  const [paymentsSnap, usersSnap, pv] = await Promise.all([
    guard.db.collection("subscription_payments").get(),
    guard.db.collection("users").get(),
    getPayVesselConfig(guard.db)
  ]);

  const userMap = new Map<string, { full_name: string; email: string }>();
  for (const doc of usersSnap.docs) {
    const u = doc.data() as Record<string, unknown>;
    userMap.set(doc.id, {
      full_name: String(u.fullName ?? u.full_name ?? "Customer"),
      email: String(u.email ?? "")
    });
  }

  let items = paymentsSnap.docs
    .map((doc) => {
      const p = doc.data() as Record<string, unknown>;
      const userId = String(p.userId ?? p.user_id ?? "");
      return {
        id: doc.id,
        user_id: userId,
        plan_code: String(p.planCode ?? p.plan_code ?? "FREE"),
        billing_cycle: String(p.billingCycle ?? p.billing_cycle ?? "MONTHLY"),
        amount_minor: Number(p.amountMinor ?? p.amount_minor ?? 0),
        provider: String(p.provider ?? "PAYVESSEL"),
        reference: String(p.reference ?? ""),
        virtual_account_number: String(p.virtualAccountNumber ?? ""),
        virtual_bank_name: String(p.virtualBankName ?? ""),
        verification_status: String(
          p.verificationStatus ?? p.verification_status ?? "PENDING_WEBHOOK"
        ),
        refund_status: String(p.refundStatus ?? p.refund_status ?? "NONE"),
        refund_reason: String(p.refundReason ?? p.refund_reason ?? ""),
        created_at: toIso(p.createdAt ?? p.created_at),
        user: userMap.get(userId) ?? null,
        _sortMs: toEpochMs(p.createdAt ?? p.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (provider !== "ALL") items = items.filter((p) => p.provider.toUpperCase() === provider);
  if (status !== "ALL") items = items.filter((p) => p.verification_status === status);
  if (search) {
    items = items.filter(
      (p) =>
        p.reference.toLowerCase().includes(search) ||
        p.plan_code.toLowerCase().includes(search) ||
        p.virtual_account_number.toLowerCase().includes(search) ||
        (p.user?.email.toLowerCase().includes(search) ?? false)
    );
  }

  const sliced = items.slice(0, 200).map(({ _sortMs: _ignored, ...rest }) => rest);

  return NextResponse.json({
    items: sliced,
    total: items.length,
    payvesselConfigured: Boolean(pv.apiKey && pv.apiSecret && pv.businessId)
  });
}
