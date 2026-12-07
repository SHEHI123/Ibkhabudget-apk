# IBKHABUDGET Super Admin Panel — Deployment & Operations Guide

**IBKHABUDGET** (`SMART BUSINESS. BETTER CONTROL.`) — Subscription SaaS Super Admin Control Plane integrated with the IBKHABUDGET native Android app and Supabase PostgreSQL backend.

---

## 1. Architecture Summary

- **Frontend & API Control Plane**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS (`admin-panel/`).
- **Database & Auth Backend**: Supabase PostgreSQL with Row Level Security (RLS), Edge Functions, and `scrypt` + HMAC-SHA256 admin sessions with mandatory RFC 6238 TOTP Multi-Factor Authentication for privileged roles.
- **Zero-Trust Customer Privacy**: Private customer business ledgers (`products`, `sales`, `sale_items`, `expenses`, `customer_debts`, `supplier_debts`, `stock_movements`) remain isolated by PostgreSQL RLS. Administrators only inspect metadata/subscription metrics unless a time-bounded, justified `controlled_support_access_grants` record is authorized and executed via the audited `admin_get_business_support_summary` RPC.

---

## 2. Database Schema & Migrations

Apply both migrations in order on your Supabase PostgreSQL instance (`supabase db push` or Supabase SQL Editor):

1. `supabase/migrations/20261206000001_ibkhabudget_schema.sql` — Core IBKHABUDGET multi-tenant business, inventory, sales, subscription, and sync schema.
2. `supabase/migrations/20261207000002_super_admin_platform.sql` — RBAC (`admin_roles`, `admin_role_permissions`, `admin_users`), `support_tickets`, `support_ticket_messages`, `controlled_support_access_grants`, `system_logs`, `database_backups`, `platform_settings`, immutable `admin_audit_logs` (guarded by `prevent_audit_log_mutation`), and zero-trust RLS policies.

---

## 3. Supabase Edge Functions & Payment Webhooks

Deploy the Supabase Edge Functions:

```bash
supabase functions deploy sync-batch
supabase functions deploy paystack-webhook
supabase functions deploy flutterwave-webhook
```

Configure Supabase Edge Function Secrets:

- `PAYSTACK_SECRET_KEY`
- `FLW_SECRET_KEY`
- `FLW_WEBHOOK_SECRET_HASH`

Register webhook endpoints in your provider dashboards:
- **Paystack**: `https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/paystack-webhook`
- **Flutterwave**: `https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/flutterwave-webhook`

---

## 4. Admin Panel Environment Variables

Copy `admin-panel/.env.example` to `admin-panel/.env.local` (or set in Vercel / Cloud Run / Docker environment):

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
ADMIN_SESSION_SECRET=REPLACE_WITH_64_CHAR_RANDOM_HEX
ADMIN_BOOTSTRAP_PASSCODE=OPTIONAL_FIRST_RUN_SECRET
PAYSTACK_SECRET_KEY=sk_live_or_test_...
FLUTTERWAVE_SECRET_KEY=FLWSECK_...
FCM_SERVER_KEY=OPTIONAL_FIREBASE_CLOUD_MESSAGING_KEY
```

Never commit `.env.local` or expose `SUPABASE_SERVICE_ROLE_KEY` to client code.

---

## 5. Build & Run

```bash
cd admin-panel
npm install
npm run typecheck
npm run lint
npm run build
npm run start
```

---

## 6. First-Run Super Admin & MFA Setup

1. Open the deployed Admin Panel URL (`/`).
2. When zero `SUPER_ADMIN` rows exist, the **First-Run Super Admin Claim** form appears automatically (optionally protected by `ADMIN_BOOTSTRAP_PASSCODE`).
3. Create the initial Super Admin account (`>= 10` character password).
4. Scan or enter the generated Base32 TOTP secret in Google Authenticator / Authy / 1Password and verify the 6-digit code to unlock the console.
5. Once the first Super Admin exists, the bootstrap route permanently locks (`403`). Additional admins (`Admin`, `Finance Admin`, `Support Agent`, `Technical Admin`, `Marketing Admin`) are provisioned strictly by the `SUPER_ADMIN` inside the **Administrators** section.
