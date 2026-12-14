import crypto from "crypto";
import { Auth } from "firebase-admin/auth";
import { FieldValue, Firestore } from "firebase-admin/firestore";
import { Messaging } from "firebase-admin/messaging";
import { NextResponse } from "next/server";
import { getFirebaseAdmin, toIsoOrNull } from "./firebase-admin";
import {
  AdminPermission,
  AdminProfile,
  AdminRoleCode,
  PRIVILEGED_MFA_ROLES,
  ROLE_PERMISSIONS
} from "./types";

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const globalForSession = globalThis as unknown as {
  __ibkhaSessionSecret?: string;
  __ibkhaSessionSecretPromise?: Promise<string>;
};

function getEnvSessionSecret(): string {
  return (process.env.ADMIN_SESSION_SECRET ?? "").trim();
}

function getSessionSecret(override?: string): string {
  if (override && override.trim()) return override.trim();
  return getEnvSessionSecret() || globalForSession.__ibkhaSessionSecret || EPHEMERAL_FALLBACK_SECRET;
}

export async function getOrCreateSessionSecret(db: Firestore): Promise<string> {
  const envSecret = getEnvSessionSecret();
  if (envSecret) return envSecret;

  if (globalForSession.__ibkhaSessionSecret) {
    return globalForSession.__ibkhaSessionSecret;
  }

  if (!globalForSession.__ibkhaSessionSecretPromise) {
    globalForSession.__ibkhaSessionSecretPromise = (async () => {
      const ref = db.collection("admin_secrets").doc("session_hmac");
      try {
        const snap = await ref.get();
        const existing = String(snap.data()?.secret ?? "").trim();
        if (existing.length >= 32) {
          globalForSession.__ibkhaSessionSecret = existing;
          return existing;
        }
        const generated = crypto.randomBytes(32).toString("hex");
        try {
          await ref.create({
            secret: generated,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp()
          });
          globalForSession.__ibkhaSessionSecret = generated;
          return generated;
        } catch {
          const retrySnap = await ref.get();
          const retryExisting = String(retrySnap.data()?.secret ?? "").trim();
          const finalSecret = retryExisting.length >= 32 ? retryExisting : generated;
          globalForSession.__ibkhaSessionSecret = finalSecret;
          return finalSecret;
        }
      } catch {
        globalForSession.__ibkhaSessionSecret = EPHEMERAL_FALLBACK_SECRET;
        return EPHEMERAL_FALLBACK_SECRET;
      } finally {
        globalForSession.__ibkhaSessionSecretPromise = undefined;
      }
    })();
  }

  return globalForSession.__ibkhaSessionSecretPromise;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt$")) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  const expected = Buffer.from(hexDigest, "hex");
  const actual = crypto.scryptSync(password, salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// --- RFC 6238 TOTP MFA ---

export function generateTotpSecret(bytesLength = 20): string {
  const buf = crypto.randomBytes(bytesLength);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(key: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(secret: string, code: string, windowSteps = 1): boolean {
  const cleanCode = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const key = decodeBase32(secret);
  if (key.length < 10) return false;
  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const codeBuf = Buffer.from(cleanCode, "utf8");
  for (let step = -windowSteps; step <= windowSteps; step++) {
    const expected = Buffer.from(hotp(key, currentCounter + step), "utf8");
    if (expected.length === codeBuf.length && crypto.timingSafeEqual(expected, codeBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, secret: string): string {
  const issuer = encodeURIComponent("IBKHABUDGET Admin");
  const account = encodeURIComponent(email);
  return `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

// --- Signed Session Tokens (Bearer) ---

export interface SignedSessionPayload {
  sub: string;
  email: string;
  roleCode: AdminRoleCode;
  mfaVerified: boolean;
  iat: number;
  exp: number;
}

export function signSessionToken(
  payload: Omit<SignedSessionPayload, "iat" | "exp">,
  ttlSeconds = 8 * 60 * 60,
  secretOverride?: string
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const full: SignedSessionPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds
  };
  const body = Buffer.from(JSON.stringify(full)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret(secretOverride))
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export async function signSessionTokenAsync(
  db: Firestore,
  payload: Omit<SignedSessionPayload, "iat" | "exp">,
  ttlSeconds = 8 * 60 * 60
): Promise<string> {
  const secret = await getOrCreateSessionSecret(db);
  return signSessionToken(payload, ttlSeconds, secret);
}

export function verifySessionToken(
  token: string,
  secretOverride?: string
): SignedSessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret(secretOverride))
    .update(body)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SignedSessionPayload;
    if (!decoded.sub || !decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export interface AuthGuardSuccess {
  ok: true;
  admin: AdminProfile;
  db: Firestore;
  auth: Auth | null;
  messaging: Messaging | null;
}

export interface AuthGuardFailure {
  ok: false;
  response: NextResponse;
}

export async function requireAdminSession(
  req: Request,
  requiredPermission?: AdminPermission,
  options: { allowPendingMfa?: boolean } = {}
): Promise<AuthGuardSuccess | AuthGuardFailure> {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: conn.configError ?? "Firebase Admin credentials are not configured on the server." },
        { status: 503 }
      )
    };
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required" }, { status: 401 })
    };
  }

  const sessionSecret = await getOrCreateSessionSecret(conn.db);
  const parsed = verifySessionToken(token, sessionSecret);
  if (!parsed) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Session expired or invalid" }, { status: 401 })
    };
  }

  const snap = await conn.db.collection("admin_users").doc(parsed.sub).get();
  const row = snap.exists ? (snap.data() as Record<string, unknown>) : null;
  const isActive = Boolean(row?.isActive ?? row?.is_active);

  if (!row || !isActive) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Administrator account is inactive or missing" },
        { status: 403 }
      )
    };
  }

  const roleCode = String(row.roleCode ?? row.role_code) as AdminRoleCode;
  const mfaRequired = PRIVILEGED_MFA_ROLES.has(roleCode);
  if (mfaRequired && !parsed.mfaVerified && !options.allowPendingMfa) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Multi-factor authentication verification is required for this privileged role." },
        { status: 403 }
      )
    };
  }

  const permissions = ROLE_PERMISSIONS[roleCode] ?? [];
  if (requiredPermission && !permissions.includes(requiredPermission)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Permission denied: requires ${requiredPermission}` },
        { status: 403 }
      )
    };
  }

  return {
    ok: true,
    db: conn.db,
    auth: conn.auth,
    messaging: conn.messaging,
    admin: {
      id: snap.id,
      email: String(row.email ?? ""),
      fullName: String(row.fullName ?? row.full_name ?? "Admin"),
      roleCode,
      permissions,
      mfaEnabled: Boolean(row.mfaEnabled ?? row.mfa_enabled),
      mfaRequired,
      mfaVerified: parsed.mfaVerified,
      lastLoginAt: toIsoOrNull(row.lastLoginAt ?? row.last_login_at)
    }
  };
}

export async function writeAdminAuditLog(params: {
  db: Firestore;
  admin: Pick<AdminProfile, "id" | "email" | "roleCode">;
  action: string;
  resourceType: string;
  resourceId?: string;
  justification?: string;
  req?: Request;
  metadata?: Record<string, unknown>;
}) {
  const ip =
    params.req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    params.req?.headers.get("x-real-ip") ??
    "";
  const ua = params.req?.headers.get("user-agent") ?? "";

  await params.db.collection("admin_audit_logs").add({
    adminUserId: params.admin.id,
    adminEmail: params.admin.email,
    adminRole: params.admin.roleCode,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId ?? "",
    justification: params.justification ?? "",
    ipAddress: ip,
    userAgent: ua.slice(0, 250),
    metadata: params.metadata ?? {},
    createdAt: FieldValue.serverTimestamp()
  });
}
