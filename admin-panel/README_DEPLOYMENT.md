# IBKHABUDGET Super Admin Panel — Deployment & Operations Guide

**IBKHABUDGET** (`SMART BUSINESS. BETTER CONTROL.`) — Subscription SaaS Super Admin Control Plane integrated with the IBKHABUDGET native Android app and **Google Firebase (Cloud Firestore + Firebase Auth + FCM)** backend.

---

## 1. Architecture Summary

- **Frontend & API Control Plane**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS (`admin-panel/`).
- **Database & Auth Backend**: Google Cloud Firestore (named database `ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4` in project `gen-lang-client-0468854742`), Firebase Authentication (Google Sign-In via Jetpack Credential Manager on Android), Firebase Cloud Messaging v1, and `scrypt` + HMAC-SHA256 admin sessions with mandatory RFC 6238 TOTP Multi-Factor Authentication for privileged roles.
- **Zero-Trust Customer Privacy**: Private customer business ledgers (`products`, `sales`, `sale_items`, `expenses`, `customer_debts`, `supplier_debts`, `stock_movements`) remain isolated by strict Firestore Security Rules (`firestore.rules`). Administrators only inspect metadata/subscription metrics unless a time-bounded, justified `controlled_support_access_grants` record is authorized and audited.

---

## 2. Firestore Security Rules & Seed Data

- `firestore.rules` enforces strict owner-only access (`ownerUserId == request.auth.uid`) for business data, read-only public/signed-in access for `subscription_plans` and `admin_announcements`, and `allow read, write: if false;` on all internal admin collections (`admin_users`, `admin_audit_logs`, `controlled_support_access_grants`, `system_logs`, `database_backups`).
- Default subscription tiers (`FREE`, `STARTER`, `PROFESSIONAL`, `BUSINESS_PLUS`) and `platform_settings/global` are automatically seeded on first connection by the Admin Panel.

---

## 3. Admin Panel Environment Variables (Vercel / Node.js)

Copy `admin-panel/.env.example` to `admin-panel/.env.local` (or set in Vercel Project Settings -> Environment Variables):

```env
FIREBASE_PROJECT_ID=gen-lang-client-0468854742
FIREBASE_DATABASE_ID=ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxx@gen-lang-client-0468854742.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
ADMIN_SESSION_SECRET=REPLACE_WITH_64_CHAR_RANDOM_HEX
ADMIN_BOOTSTRAP_PASSCODE=OPTIONAL_FIRST_RUN_SECRET
# PayVessel credentials (can also be set directly in Super Admin -> Platform Config)
PAYVESSEL_MODE=LIVE
PAYVESSEL_BUSINESS_ID=YOUR_PAYVESSEL_BUSINESS_ID
PAYVESSEL_API_KEY=YOUR_PAYVESSEL_API_KEY
PAYVESSEL_SECRET_KEY=YOUR_PAYVESSEL_SECRET_KEY
PAYVESSEL_PUBLIC_KEY=YOUR_PAYVESSEL_PUBLIC_KEY
```

Alternatively, you can pass `FIREBASE_SERVICE_ACCOUNT_JSON` (raw or base64-encoded service account JSON). Never commit `.env.local` or prefix any Firebase Admin credential with `NEXT_PUBLIC_`.

---

## 4. Build & Run

```bash
cd admin-panel
npm install
npm run typecheck
npm run lint
npm run build
npm run start
```

---

## 5. First-Run Super Admin & MFA Setup

1. Open the deployed Admin Panel URL (`/`).
2. When zero `SUPER_ADMIN` documents exist in `admin_users`, the **First-Run Super Admin Claim** form appears automatically (optionally protected by `ADMIN_BOOTSTRAP_PASSCODE`).
3. Create the initial Super Admin account (`>= 10` character password).
4. Scan or enter the generated Base32 TOTP secret in Google Authenticator / Authy / 1Password and verify the 6-digit code to unlock the console.
5. Once the first Super Admin exists, the bootstrap route permanently locks (`409`). Additional admins (`Admin`, `Finance Admin`, `Support Agent`, `Technical Admin`, `Marketing Admin`) are provisioned strictly by the `SUPER_ADMIN` inside the **Administrators** section.
