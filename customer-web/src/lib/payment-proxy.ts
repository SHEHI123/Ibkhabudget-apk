import { DEFAULT_FIREBASE_PROJECT_ID, DEFAULT_FIRESTORE_DATABASE_ID } from "@/lib/firebase-admin";

function sanitizeOrigin(raw: string, currentHost: string): string {
  let clean = raw.trim().replace(/\/+$/, "");
  if (!clean) return "";
  if (!/^https?:\/\//i.test(clean)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(clean);
    clean = `${isLocal ? "http" : "https"}://${clean}`;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (!parsed.host || parsed.host.toLowerCase() === currentHost.toLowerCase()) return "";
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "";
  }
}

export function getRequestHost(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (fwdHost) return fwdHost;
  try {
    return new URL(req.url).host;
  } catch {
    return "";
  }
}

export async function resolveRemotePaymentBackendOrigin(req: Request): Promise<string> {
  const currentHost = getRequestHost(req);
  const envUrl = sanitizeOrigin(
    process.env.PAYMENT_BACKEND_URL ?? process.env.NEXT_PUBLIC_PAYMENT_API_URL ?? "",
    currentHost
  );
  if (envUrl) return envUrl;

  const projectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? DEFAULT_FIREBASE_PROJECT_ID).trim();
  const dbId = (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID ?? DEFAULT_FIRESTORE_DATABASE_ID).trim();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(dbId)}/documents/public_site_config/homepage`;
      const res = await fetch(restUrl, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) return "";
      const json = (await res.json()) as {
        fields?: { publicPaymentBaseUrl?: { stringValue?: string } };
      };
      const rawUrl = json.fields?.publicPaymentBaseUrl?.stringValue ?? "";
      return sanitizeOrigin(rawUrl, currentHost);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return "";
  }
}
