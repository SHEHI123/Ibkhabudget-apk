// Supabase Edge Function: Offline Sync Batch Processor with Duplicate & Conflict Protection
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_TABLES = new Set([
  "businesses", "branches", "business_members", "business_settings",
  "categories", "products", "stock_movements", "customers",
  "sales", "sale_items", "sale_payments", "returns",
  "customer_debts", "debt_payments", "suppliers", "purchases",
  "purchase_items", "supplier_payments", "expenses", "cash_transactions",
  "audit_logs"
]);

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" }
    });
  }

  let body: { items?: Array<{ id?: string; table_name?: string; operation?: string; record_id?: string; payload?: Record<string, unknown> }> };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const results: Array<{ id: string; status: string; error?: string }> = [];

  for (const item of body.items ?? []) {
    const queueId = item.id ?? "";
    const tableName = item.table_name ?? "";
    if (!ALLOWED_TABLES.has(tableName)) {
      results.push({ id: queueId, status: "REJECTED", error: `Table not allowed: ${tableName}` });
      continue;
    }

    if (item.operation === "DELETE") {
      const targetId = item.record_id ?? String(item.payload?.id ?? "");
      if (!targetId) {
        results.push({ id: queueId, status: "FAILED", error: "Missing record_id for DELETE" });
        continue;
      }
      const { error } = await supabase.from(tableName).delete().eq("id", targetId);
      results.push(error ? { id: queueId, status: "FAILED", error: error.message } : { id: queueId, status: "SYNCED" });
      continue;
    }

    if (!item.payload || !item.payload.id) {
      results.push({ id: queueId, status: "FAILED", error: "Missing payload.id for UPSERT" });
      continue;
    }

    const { error } = await supabase
      .from(tableName)
      .upsert(item.payload, { onConflict: "id", ignoreDuplicates: item.table_name === "debt_payments" });

    results.push(error ? { id: queueId, status: "FAILED", error: error.message } : { id: queueId, status: "SYNCED" });
  }

  return new Response(JSON.stringify({ results }), {
    headers: { "Content-Type": "application/json" }
  });
});
