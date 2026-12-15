import crypto from "crypto";
import type { Firestore } from "firebase-admin/firestore";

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
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  accountType: string;
  trackingReference: string;
  expireDate: string;
}

export interface PayVesselHostedInitResult {
  ok: boolean;
  checkoutUrl: string;
  accessCode: string;
  providerReference: string;
  message: string;
}

export interface ParsedPayVesselWebhook {
  eventName: string;
  isSuccessEvent: boolean;
  reference: string;
  trackingReference: string;
  virtualAccountNumber: string;
  providerTransactionId: string;
  paidAmountMinor: number;
  metadataUserId: string;
  metadataPlanCode: string;
  metadataBillingCycle: string;
  metadataBusinessId: string;
  rawGatewayMessage: string;
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function normalizeNigerianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/[^\d]/g, "");
  if (!digits) return "08000000000";
  if (digits.startsWith("234") && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  if (digits.length === 10 && !digits.startsWith("0")) {
    return `0${digits}`;
  }
  return digits.slice(0, 15);
}

export function stripBearerPrefix(secret: string): string {
  return secret.trim().replace(/^Bearer\s+/i, "").trim();
}

export function isValidPaymentReturnUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return Boolean(parsed.hostname);
    }
    if (parsed.protocol === "ibkhabudget:") {
      return parsed.hostname === "payment-callback";
    }
    return false;
  } catch {
    return false;
  }
}

export function appendPaymentCallbackParams(
  returnUrl: string,
  params: { reference: string; status: "paid" | "pending" | "cancelled"; planCode?: string }
): string {
  const u = new URL(returnUrl);
  u.searchParams.set("payvessel_ref", params.reference);
  u.searchParams.set("reference", params.reference);
  u.searchParams.set("payvessel_status", params.status);
  if (params.planCode) {
    u.searchParams.set("planCode", params.planCode);
  }
  return u.toString();
}

export interface PayVesselCheckoutTokenPayload {
  ref: string;
  uid: string;
  exp: number;
}

const EPHEMERAL_CHECKOUT_SECRET = crypto.randomBytes(32).toString("hex");
const globalForCheckoutHmac = globalThis as unknown as { __ibkhaCheckoutHmac?: string };

async function getCheckoutHmacSecret(db: Firestore): Promise<string> {
  const envSecret = (process.env.ADMIN_SESSION_SECRET ?? "").trim();
  if (envSecret) return envSecret;
  if (globalForCheckoutHmac.__ibkhaCheckoutHmac) {
    return globalForCheckoutHmac.__ibkhaCheckoutHmac;
  }
  try {
    const snap = await db.collection("admin_secrets").doc("session_hmac").get();
    const stored = String(snap.data()?.secret ?? "").trim();
    if (stored.length >= 32) {
      globalForCheckoutHmac.__ibkhaCheckoutHmac = stored;
      return stored;
    }
  } catch {
    // ignore and use ephemeral fallback
  }
  return EPHEMERAL_CHECKOUT_SECRET;
}

export async function signPayVesselCheckoutToken(
  db: Firestore,
  reference: string,
  userId: string,
  ttlSeconds = 60 * 60 * 4
): Promise<string> {
  const secret = await getCheckoutHmacSecret(db);
  const payload: PayVesselCheckoutTokenPayload = {
    ref: reference,
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export async function verifyPayVesselCheckoutToken(
  db: Firestore,
  token: string,
  expectedReference?: string
): Promise<PayVesselCheckoutTokenPayload | null> {
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const secret = await getCheckoutHmacSecret(db);
  const expectedSig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    ) as PayVesselCheckoutTokenPayload;
    if (!decoded.ref || !decoded.uid || !decoded.exp) return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    if (expectedReference && decoded.ref !== expectedReference) return null;
    return decoded;
  } catch {
    return null;
  }
}

async function fetchPayVesselWithAuthFallback(
  url: string,
  config: PayVesselConfig,
  options: { method: "GET" | "POST"; body?: string; timeoutMs?: number }
): Promise<Response> {
  const cleanKey = config.apiKey.trim();
  const cleanSecret = stripBearerPrefix(config.apiSecret);
  const secretCandidates = config.apiSecret.trim().toLowerCase().startsWith("bearer ")
    ? [config.apiSecret.trim(), cleanSecret]
    : [`Bearer ${cleanSecret}`, cleanSecret];

  let lastResponse: Response | null = null;
  for (let i = 0; i < secretCandidates.length; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
    try {
      const res = await fetch(url, {
        method: options.method,
        headers: {
          "Content-Type": "application/json",
          "api-key": cleanKey,
          "api-secret": secretCandidates[i]
        },
        ...(options.body !== undefined ? { body: options.body } : {}),
        signal: controller.signal
      });
      lastResponse = res;
      if (res.status !== 401 && res.status !== 403) {
        return res;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return lastResponse as Response;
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

export async function initializePayVesselHostedCheckout(params: {
  config: PayVesselConfig;
  email: string;
  name: string;
  phoneNumber: string;
  amountNaira: number;
  currency: string;
  reference: string;
  redirectUrl: string;
  metadata?: Record<string, string>;
}): Promise<PayVesselHostedInitResult> {
  const { config, email, name, phoneNumber, amountNaira, currency, reference, redirectUrl, metadata } =
    params;

  if (!config.apiKey || !config.apiSecret || !config.businessId) {
    return {
      ok: false,
      checkoutUrl: "",
      accessCode: "",
      providerReference: "",
      message: "PayVessel credentials incomplete"
    };
  }

  const endpoints = [
    `${config.baseUrl}/pms/transactions/initialize/`,
    `${config.baseUrl}/pms/transactions/initialize`
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchPayVesselWithAuthFallback(endpoint, config, {
        method: "POST",
        timeoutMs: 12000,
        body: JSON.stringify({
          email,
          name: name.slice(0, 120) || "IBKHABUDGET Merchant",
          phoneNumber: normalizeNigerianPhone(phoneNumber),
          amount: amountNaira,
          currency: currency || "NGN",
          reference,
          businessid: config.businessId.trim(),
          redirect_url: redirectUrl,
          callback_url: redirectUrl,
          channels: ["BANK_TRANSFER", "CARD"],
          ...(metadata ? { metadata } : {})
        })
      });

      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const data = (
        typeof json.data === "object" && json.data !== null ? json.data : json
      ) as Record<string, unknown>;
      const orderObj = (
        typeof data.order === "object" && data.order !== null ? data.order : {}
      ) as Record<string, unknown>;

      const checkoutUrl = String(
        data.checkout_url ??
          data.checkoutUrl ??
          data.payment_url ??
          data.paymentUrl ??
          data.authorization_url ??
          data.authorizationUrl ??
          data.link ??
          json.checkout_url ??
          json.payment_url ??
          orderObj.checkout_url ??
          ""
      ).trim();

      const accessCode = String(
        data.access_code ?? data.accessCode ?? json.access_code ?? json.accessCode ?? ""
      ).trim();
      const providerReference = String(
        data.reference ?? json.reference ?? reference
      ).trim();

      const validUrl =
        checkoutUrl.startsWith("https://") || checkoutUrl.startsWith("http://");

      if (res.ok && validUrl) {
        return {
          ok: true,
          checkoutUrl,
          accessCode,
          providerReference,
          message: String(json.message ?? data.message ?? "Hosted checkout initialized.")
        };
      }
    } catch {
      // try next endpoint or fall back to dynamic virtual account bridge
    }
  }

  return {
    ok: false,
    checkoutUrl: "",
    accessCode: "",
    providerReference: "",
    message: "Using direct PayVessel checkout & bank transfer session."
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

  try {
    const cleanPhone = normalizeNigerianPhone(phoneNumber);
    const res = await fetchPayVesselWithAuthFallback(
      `${config.baseUrl}/pms/api/external/request/customerReservedAccount/`,
      config,
      {
        method: "POST",
        timeoutMs: 15000,
        body: JSON.stringify({
          email,
          name: name.slice(0, 120) || "IBKHABUDGET Merchant",
          phoneNumber: cleanPhone,
          bankcode: params.bankCodes ?? ["999991", "120001"],
          account_type: "DYNAMIC",
          businessid: config.businessId.trim()
        })
      }
    );

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const nestedData =
      typeof json.data === "object" && json.data !== null
        ? (json.data as Record<string, unknown>)
        : {};
    const rawBanks = Array.isArray(json.banks)
      ? (json.banks as Array<Record<string, unknown>>)
      : Array.isArray(nestedData.banks)
        ? (nestedData.banks as Array<Record<string, unknown>>)
        : [];

    const banks: PayVesselVirtualAccountBank[] = rawBanks
      .map((b) => ({
        bankCode: String(b.bankCode ?? b.bank_code ?? "").trim(),
        bankName: String(b.bankName ?? b.bank_name ?? "PayVessel Bank").trim(),
        accountNumber: String(b.accountNumber ?? b.account_number ?? "").trim(),
        accountName: String(b.accountName ?? b.account_name ?? name).trim(),
        accountType: String(b.account_type ?? b.accountType ?? "DYNAMIC").trim(),
        trackingReference: String(
          b.trackingReference ??
            b.tracking_reference ??
            json.trackingReference ??
            nestedData.trackingReference ??
            ""
        ).trim(),
        expireDate: String(b.expire_date ?? b.expireDate ?? "").trim()
      }))
      .filter((b) => Boolean(b.accountNumber));

    const statusFlag = json.status;
    const statusOk =
      statusFlag === true ||
      String(statusFlag ?? "").toLowerCase() === "true" ||
      String(statusFlag ?? "").toLowerCase() === "success" ||
      (res.ok && banks.length > 0);
    const gatewayMsg = String(
      json.message ?? nestedData.message ?? json.error ?? json.detail ?? ""
    ).trim();

    if (!res.ok || !statusOk || banks.length === 0) {
      return {
        ok: false,
        banks: [],
        message: gatewayMsg || `PayVessel returned HTTP ${res.status}.`,
        raw: json
      };
    }

    return {
      ok: true,
      banks,
      message: gatewayMsg || "PayVessel dynamic virtual account generated.",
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

  try {
    const res = await fetchPayVesselWithAuthFallback(
      `${config.baseUrl}/pms/transactions/${encodeURIComponent(reference)}/confirm/`,
      config,
      { method: "GET", timeoutMs: 12000 }
    );

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const data = (
      typeof json.data === "object" && json.data !== null ? json.data : json
    ) as Record<string, unknown>;
    const txObj = (
      typeof data.transaction === "object" && data.transaction !== null
        ? data.transaction
        : typeof json.transaction === "object" && json.transaction !== null
          ? json.transaction
          : {}
    ) as Record<string, unknown>;
    const orderObj = (
      typeof data.order === "object" && data.order !== null
        ? data.order
        : typeof json.order === "object" && json.order !== null
          ? json.order
          : {}
    ) as Record<string, unknown>;

    const statusStr = String(
      txObj.status ??
        orderObj.status ??
        data.status ??
        data.transaction_status ??
        json.status ??
        ""
    )
      .trim()
      .toUpperCase();
    const message = String(json.message ?? data.message ?? json.detail ?? "").trim();

    const isPaid =
      res.ok &&
      (json.status === true ||
        statusStr === "SUCCESS" ||
        statusStr === "SUCCESSFUL" ||
        statusStr === "COMPLETED" ||
        statusStr === "PAID" ||
        statusStr === "SETTLED" ||
        statusStr === "00");

    const rawAmount = Number(
      orderObj.amount ??
        data.order_amount ??
        data.amount ??
        txObj.amount ??
        data.settlement_amount ??
        0
    );
    const amountMinor =
      Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount * 100) : 0;
    const transactionId = String(
      txObj.reference ??
        data.reference ??
        txObj.id ??
        data.transaction_id ??
        data.id ??
        reference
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
  }
}

export function verifyPayVesselWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  apiSecret: string
): boolean {
  const sig = signatureHeader.trim().toLowerCase();
  const cleanSecret = stripBearerPrefix(apiSecret);
  if (!sig || !cleanSecret) return false;
  const expected = crypto
    .createHmac("sha512", cleanSecret)
    .update(rawBody)
    .digest("hex")
    .toLowerCase();
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

export function parsePayVesselWebhookPayload(
  payload: Record<string, unknown>
): ParsedPayVesselWebhook {
  const eventName = String(payload.event ?? payload.type ?? "").trim().toLowerCase();
  const txObj = (
    typeof payload.transaction === "object" && payload.transaction !== null
      ? payload.transaction
      : typeof payload.data === "object" && payload.data !== null
        ? payload.data
        : payload
  ) as Record<string, unknown>;
  const orderObj = (
    typeof payload.order === "object" && payload.order !== null ? payload.order : {}
  ) as Record<string, unknown>;
  const vaObj = (
    typeof payload.virtualAccount === "object" && payload.virtualAccount !== null
      ? payload.virtualAccount
      : typeof payload.virtual_account === "object" && payload.virtual_account !== null
        ? payload.virtual_account
        : typeof payload.customer === "object" && payload.customer !== null
          ? payload.customer
          : {}
  ) as Record<string, unknown>;

  const txStatus = String(txObj.status ?? "").trim().toUpperCase();
  const orderStatus = String(orderObj.status ?? "").trim().toUpperCase();
  const payloadMsg = String(payload.message ?? "").trim().toLowerCase();

  const isSuccessEvent =
    eventName === "transaction.success" ||
    eventName === "reserved_account.credit" ||
    txStatus === "SUCCESS" ||
    txStatus === "SUCCESSFUL" ||
    txStatus === "COMPLETED" ||
    txStatus === "PAID" ||
    orderStatus === "COMPLETED" ||
    orderStatus === "SUCCESS" ||
    orderStatus === "SUCCESSFUL" ||
    payloadMsg === "success";

  const reference = String(
    txObj.reference ?? orderObj.reference ?? payload.reference ?? ""
  ).trim();
  const trackingReference = String(
    orderObj.trackingReference ??
      orderObj.tracking_reference ??
      txObj.trackingReference ??
      txObj.tracking_reference ??
      vaObj.trackingReference ??
      vaObj.tracking_reference ??
      payload.trackingReference ??
      ""
  ).trim();
  const virtualAccountNumber = String(
    vaObj.virtualAccountNumber ??
      vaObj.virtual_account_number ??
      vaObj.accountNumber ??
      vaObj.account_number ??
      txObj.virtualAccountNumber ??
      txObj.account_number ??
      payload.virtualAccountNumber ??
      payload.account_number ??
      ""
  ).trim();
  const providerTransactionId = String(
    txObj.reference ?? txObj.sessionid ?? txObj.id ?? payload.id ?? reference
  ).trim();

  const rawAmountNaira = Number(
    orderObj.amount ?? txObj.amount ?? payload.amount ?? orderObj.settlement_amount ?? 0
  );
  const paidAmountMinor =
    Number.isFinite(rawAmountNaira) && rawAmountNaira > 0
      ? Math.round(rawAmountNaira * 100)
      : 0;

  const meta = (
    typeof payload.metadata === "object" && payload.metadata !== null
      ? payload.metadata
      : typeof txObj.metadata === "object" && txObj.metadata !== null
        ? txObj.metadata
        : {}
  ) as Record<string, unknown>;

  return {
    eventName,
    isSuccessEvent,
    reference,
    trackingReference,
    virtualAccountNumber,
    providerTransactionId,
    paidAmountMinor,
    metadataUserId: String(meta.userId ?? ""),
    metadataPlanCode: String(meta.planCode ?? ""),
    metadataBillingCycle: String(meta.billingCycle ?? ""),
    metadataBusinessId: String(meta.businessId ?? ""),
    rawGatewayMessage: String(payload.message ?? eventName)
  };
}
