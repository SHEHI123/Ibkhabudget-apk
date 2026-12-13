import crypto from "crypto";
import { Firestore } from "firebase-admin/firestore";

export type PayVesselMode = "LIVE" | "SANDBOX";

export interface PayVesselConfig {
  enabled: boolean;
  mode: PayVesselMode;
  baseUrl: string;
  apiKey: string;
  apiSecret: string;
  publicKey: string;
  businessId: string;
  autoWebhookEnabled: boolean;
  source: {
    apiKey: "FIRESTORE" | "ENV" | "NONE";
    apiSecret: "FIRESTORE" | "ENV" | "NONE";
    publicKey: "FIRESTORE" | "ENV" | "NONE";
    businessId: "FIRESTORE" | "ENV" | "NONE";
  };
}

export interface PayVesselVirtualAccountBank {
  bankName: string;
  accountNumber: string;
  accountName: string;
  accountType: string;
  trackingReference: string;
  expireDate: string;
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function getPayVesselConfig(db: Firestore): Promise<PayVesselConfig> {
  const [settingsSnap, secretSnap] = await Promise.all([
    db.collection("platform_settings").doc("global").get(),
    db.collection("admin_secrets").doc("payvessel").get()
  ]);

  const settings = (settingsSnap.data() ?? {}) as Record<string, unknown>;
  const secretDoc = (secretSnap.data() ?? {}) as Record<string, unknown>;

  const rawMode = String(
    secretDoc.mode ?? settings.payvesselMode ?? process.env.PAYVESSEL_MODE ?? "LIVE"
  )
    .trim()
    .toUpperCase();
  const mode: PayVesselMode = rawMode === "SANDBOX" ? "SANDBOX" : "LIVE";
  const baseUrl =
    mode === "SANDBOX" ? "https://sandbox.payvessel.com" : "https://api.payvessel.com";

  const fsApiKey = String(secretDoc.apiKey ?? "").trim();
  const envApiKey = (process.env.PAYVESSEL_API_KEY ?? "").trim();
  const apiKey = fsApiKey || envApiKey;

  const fsApiSecret = String(secretDoc.apiSecret ?? "").trim();
  const envApiSecret = (process.env.PAYVESSEL_SECRET_KEY ?? "").trim();
  const apiSecret = fsApiSecret || envApiSecret;

  const fsPublicKey = String(
    secretDoc.publicKey ?? settings.payvesselPublicKey ?? ""
  ).trim();
  const envPublicKey = (process.env.PAYVESSEL_PUBLIC_KEY ?? "").trim();
  const publicKey = fsPublicKey || envPublicKey;

  const fsBusinessId = String(
    secretDoc.businessId ?? settings.payvesselBusinessId ?? ""
  ).trim();
  const envBusinessId = (process.env.PAYVESSEL_BUSINESS_ID ?? "").trim();
  const businessId = fsBusinessId || envBusinessId;

  return {
    enabled: Boolean(settings.payvesselEnabled ?? true),
    mode,
    baseUrl,
    apiKey,
    apiSecret,
    publicKey,
    businessId,
    autoWebhookEnabled: Boolean(settings.autoWebhookEnabled ?? true),
    source: {
      apiKey: fsApiKey ? "FIRESTORE" : envApiKey ? "ENV" : "NONE",
      apiSecret: fsApiSecret ? "FIRESTORE" : envApiSecret ? "ENV" : "NONE",
      publicKey: fsPublicKey ? "FIRESTORE" : envPublicKey ? "ENV" : "NONE",
      businessId: fsBusinessId ? "FIRESTORE" : envBusinessId ? "ENV" : "NONE"
    }
  };
}

export async function createPayVesselDynamicAccount(params: {
  config: PayVesselConfig;
  email: string;
  name: string;
  phoneNumber: string;
  bankCodes?: string[];
}): Promise<{
  ok: boolean;
  banks: PayVesselVirtualAccountBank[];
  message: string;
  raw?: unknown;
}> {
  const { config, email, name, phoneNumber } = params;
  if (!config.apiKey || !config.apiSecret || !config.businessId) {
    return {
      ok: false,
      banks: [],
      message:
        "PayVessel API Key, Secret Key, and Business ID must be configured in Admin → Platform Config."
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const cleanPhone = phoneNumber.replace(/[^\d+]/g, "").trim() || "08000000000";
    const res = await fetch(
      `${config.baseUrl}/pms/api/external/request/customerReservedAccount/`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": config.apiKey,
          "api-secret": config.apiSecret
        },
        body: JSON.stringify({
          email,
          name: name.slice(0, 120) || "IBKHABUDGET Merchant",
          phoneNumber: cleanPhone,
          bankcode: params.bankCodes ?? ["999991", "120001"],
          account_type: "DYNAMIC",
          businessid: config.businessId
        }),
        signal: controller.signal
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      status?: boolean;
      message?: string;
      banks?: Array<Record<string, unknown>>;
    };

    const rawBanks = Array.isArray(json.banks) ? json.banks : [];
    const banks: PayVesselVirtualAccountBank[] = rawBanks
      .map((b) => ({
        bankName: String(b.bankName ?? b.bank_name ?? "PayVessel Bank").trim(),
        accountNumber: String(b.accountNumber ?? b.account_number ?? "").trim(),
        accountName: String(b.accountName ?? b.account_name ?? name).trim(),
        accountType: String(b.account_type ?? b.accountType ?? "DYNAMIC").trim(),
        trackingReference: String(
          b.trackingReference ?? b.tracking_reference ?? ""
        ).trim(),
        expireDate: String(b.expire_date ?? b.expireDate ?? "").trim()
      }))
      .filter((b) => Boolean(b.accountNumber));

    if (!res.ok || !json.status || banks.length === 0) {
      return {
        ok: false,
        banks: [],
        message: json.message ?? `PayVessel returned HTTP ${res.status}.`,
        raw: json
      };
    }

    return {
      ok: true,
      banks,
      message: json.message ?? "PayVessel dynamic virtual account generated.",
      raw: json
    };
  } catch (err) {
    return {
      ok: false,
      banks: [],
      message:
        err instanceof Error && err.name === "AbortError"
          ? "PayVessel API request timed out after 15 seconds."
          : err instanceof Error
            ? err.message
            : "Unable to reach PayVessel API."
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function confirmPayVesselTransaction(
  config: PayVesselConfig,
  reference: string
): Promise<{
  ok: boolean;
  paid: boolean;
  amountMinor: number;
  transactionId: string;
  message: string;
  httpStatus?: number;
}> {
  if (!config.apiKey || !config.apiSecret) {
    return {
      ok: false,
      paid: false,
      amountMinor: 0,
      transactionId: "",
      message: "PayVessel API credentials are not configured."
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(
      `${config.baseUrl}/pms/transactions/${encodeURIComponent(reference)}/confirm/`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "api-key": config.apiKey,
          "api-secret": config.apiSecret
        },
        signal: controller.signal
      }
    );

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const data = (
      typeof json.data === "object" && json.data !== null ? json.data : json
    ) as Record<string, unknown>;

    const statusStr = String(
      data.status ?? json.status ?? data.transaction_status ?? ""
    )
      .trim()
      .toUpperCase();
    const message = String(json.message ?? data.message ?? "");

    const isPaid =
      res.ok &&
      (json.status === true ||
        statusStr === "SUCCESS" ||
        statusStr === "SUCCESSFUL" ||
        statusStr === "COMPLETED" ||
        statusStr === "PAID");

    const rawAmount = Number(
      data.amount ?? data.order_amount ?? data.settlement_amount ?? 0
    );
    const amountMinor = Number.isFinite(rawAmount) && rawAmount > 0
      ? Math.round(rawAmount * 100)
      : 0;
    const transactionId = String(
      data.reference ?? data.transaction_id ?? data.id ?? reference
    ).trim();

    return {
      ok: res.ok,
      paid: isPaid,
      amountMinor,
      transactionId,
      message: message || (res.ok ? "Transaction checked" : `HTTP ${res.status}`),
      httpStatus: res.status
    };
  } catch (err) {
    return {
      ok: false,
      paid: false,
      amountMinor: 0,
      transactionId: "",
      message:
        err instanceof Error && err.name === "AbortError"
          ? "PayVessel verification timed out."
          : err instanceof Error
            ? err.message
            : "PayVessel verification request failed."
    };
  } finally {
    clearTimeout(timer);
  }
}

export function verifyPayVesselWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  apiSecret: string
): boolean {
  const sig = signatureHeader.trim().toLowerCase();
  if (!sig || !apiSecret) return false;
  const expected = crypto
    .createHmac("sha512", apiSecret)
    .update(rawBody)
    .digest("hex")
    .toLowerCase();
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}
