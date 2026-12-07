import { createClient, SupabaseClient } from "@supabase/supabase-js";

export interface SupabaseConnectionState {
  configured: boolean;
  url: string;
  client: SupabaseClient | null;
}

export function getSupabaseAdmin(): SupabaseConnectionState {
  if (typeof window !== "undefined") {
    throw new Error("getSupabaseAdmin must only be called on the server");
  }
  const url = (process.env.SUPABASE_URL ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  if (!url || !serviceKey || url.includes("YOUR_PROJECT_ID")) {
    return { configured: false, url, client: null };
  }

  const client = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  return { configured: true, url, client };
}
