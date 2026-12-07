# IBKHABUDGET — Setup & Deployment Guide

**Tagline:** SMART BUSINESS. BETTER CONTROL.

## 1. Architecture Overview
- **Mobile App:** Native Android (Kotlin, Jetpack Compose, Material 3, Room SQLite, WorkManager, DataStore, CameraX, PdfDocument, CSV export, English & Hausa localization).
- **Offline-First Engine:** All inventory, POS sales, purchases, expenses, customer debts, and supplier payments persist locally inside Room (`ibkhabudget.db`) with UUID primary keys and queue automatically to `sync_queue`.
- **Cloud Backend:** Supabase PostgreSQL (`supabase/migrations/20261206000001_ibkhabudget_schema.sql`) with Row Level Security (`public.is_business_member`) isolating every business's records.
- **Admin Web Panel:** `admin-panel/index.html` connects to Supabase Auth for platform overview without exposing private business ledgers unnecessarily.

## 2. Database & Backend Deployment (Supabase)
1. Install Supabase CLI (`npm i -g supabase`) and link your project:
   ```bash
   supabase link --project-ref YOUR_PROJECT_ID
   supabase db push
   ```
2. Deploy Edge Functions:
   ```bash
   supabase functions deploy paystack-webhook
   supabase functions deploy sync-batch
   ```
3. Set server-only secrets (NEVER place service-role or Paystack secret keys inside the Android APK):
   ```bash
   supabase secrets set PAYSTACK_SECRET_KEY=sk_live_xxx SUPABASE_SERVICE_ROLE_KEY=xxx
   ```
4. Configure your Paystack webhook URL to:
   `https://YOUR_PROJECT_ID.supabase.co/functions/v1/paystack-webhook`

## 3. Android Client Secrets
Set these public client values in the **Secrets panel in AI Studio** (or `.env` locally, never commit `.env`):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `PAYSTACK_PUBLIC_KEY`

## 4. Testing & Build Commands
- Run JVM & Robolectric tests:
  ```bash
  gradle :app:testDebugUnitTest
  ```
- Build testing APK / Release App Bundle:
  ```bash
  gradle :app:assembleDebug
  gradle :app:bundleRelease
  ```
