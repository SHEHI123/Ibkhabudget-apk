# IBKHABUDGET Customer Website — Production Deployment Guide

This standalone Next.js 15 web application (`customer-web/`) connects directly to the existing **IBKHABUDGET** Firebase project (`gen-lang-client-0468854742`) and named Firestore database (`ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4`). It does not include any Firebase Admin SDK credentials and keeps the Android app and Super Admin Dashboard completely untouched.

---

## 1. Required Firebase Console Preparation

1. Open **Firebase Console** -> Project `gen-lang-client-0468854742`.
2. **Register a Web App (if not already registered):**
   - Go to **Project Settings** -> **Your apps** -> **Add app (`</>`)**.
   - Name it `IBKHABUDGET Web` and copy the public config values:
     - `apiKey` (`NEXT_PUBLIC_FIREBASE_API_KEY`)
     - `appId` (`NEXT_PUBLIC_FIREBASE_APP_ID`)
3. **Enable Sign-In Providers:**
   - Go to **Authentication** -> **Sign-in method**.
   - Ensure **Google** is enabled (shared with Android).
   - Enable **Email/Password** if you want browser users to register or reset passwords with email + password.
4. **Add Authorized Domains (Critical for Google Sign-In):**
   - Go to **Authentication** -> **Settings** -> **Authorized domains**.
   - Add your deployed Vercel domain (e.g. `ibkhabudget.vercel.app`), Firebase Hosting domain (`gen-lang-client-0468854742.web.app`), and your custom domain (e.g. `app.yourdomain.com`).

---

## 2. Environment Variables

Create `customer-web/.env.local` locally or configure these in Vercel / Hosting settings:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=your_public_firebase_web_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=gen-lang-client-0468854742.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=gen-lang-client-0468854742
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=gen-lang-client-0468854742.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=41477533936
NEXT_PUBLIC_FIREBASE_APP_ID=your_public_firebase_web_app_id
NEXT_PUBLIC_FIREBASE_DATABASE_ID=ai-studio-android-ibkhabud-c8233dbb-c587-4a7c-bf28-4af6035ac2d4
NEXT_PUBLIC_PAYMENT_API_URL=https://your-admin-server-domain.com
```

> Never add `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL`, `PAYSTACK_SECRET_KEY`, or `FLUTTERWAVE_SECRET_KEY` to `customer-web`.

---

## 3. Deploy to Vercel (Recommended)

1. Push the repository to GitHub (or import `SHEHI123/Ibkhabudget-apk` in Vercel).
2. In **Vercel Dashboard -> Add New Project**:
   - Set **Root Directory** to `customer-web`.
   - Framework Preset will auto-detect **Next.js**.
   - Add all `NEXT_PUBLIC_*` environment variables above.
   - Click **Deploy**.
3. **Custom Domain on Vercel:**
   - Open your Vercel project -> **Settings** -> **Domains**.
   - Add your domain (for example `app.ibkhabudget.com` or `ibkhabudget.com`).
   - Update your DNS registrar with the `A` / `CNAME` records shown by Vercel.
   - Add the exact custom domain to **Firebase Authentication -> Settings -> Authorized domains**.

---

## 4. Alternative: Deploy to Firebase Hosting

1. Install Firebase CLI and enable Next.js web frameworks support:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase experiments:enable webframeworks
   ```
2. Inside `customer-web/`:
   ```bash
   firebase use gen-lang-client-0468854742
   firebase deploy --only hosting
   ```
3. **Custom Domain on Firebase Hosting:**
   - Go to **Firebase Console -> Hosting -> Add custom domain**.
   - Complete DNS TXT verification and add the `A` records provided by Firebase.
   - Add the custom domain to **Firebase Authentication -> Settings -> Authorized domains**.

---

## 5. Local Verification Commands

```bash
cd customer-web
npm install
npm run typecheck
npm run lint
npm run build
npm run dev
```
