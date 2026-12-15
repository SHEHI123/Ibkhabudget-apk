import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  appendPaymentCallbackParams,
  buildPayVesselAccountRequestCandidates,
  isValidPaymentReturnUrl,
  normalizeNigerianPhone,
  parsePayVesselWebhookPayload,
  stripBearerPrefix,
  verifyPayVesselWebhookSignature
} from "../src/lib/payvessel.ts";

test("buildPayVesselAccountRequestCandidates selects STATIC for PalmPay+9PSB and never pairs PalmPay with DYNAMIC", () => {
  const defaultPlan = buildPayVesselAccountRequestCandidates();
  assert.deepEqual(defaultPlan[0], {
    bankcode: ["999991", "120001"],
    accountType: "STATIC"
  });
  for (const attempt of defaultPlan) {
    if (attempt.accountType === "DYNAMIC") {
      assert.equal(attempt.bankcode.includes("999991"), false);
    }
  }
});

test("stripBearerPrefix and HMAC-SHA512 webhook signature verification work", () => {
  const testSecret = "PVSECRET-TEST-ONLY-000000000000000000000";
  const body = JSON.stringify({ event: "transaction.success", order: { amount: "2000.00" } });
  const expectedSig = crypto
    .createHmac("sha512", testSecret)
    .update(body)
    .digest("hex");

  assert.equal(stripBearerPrefix(`Bearer ${testSecret}`), testSecret);
  assert.equal(verifyPayVesselWebhookSignature(body, expectedSig, testSecret), true);
  assert.equal(verifyPayVesselWebhookSignature(body, expectedSig, `Bearer ${testSecret}`), true);
  assert.equal(verifyPayVesselWebhookSignature(body, "deadbeef", testSecret), false);
});

test("parsePayVesselWebhookPayload parses PayVessel order, transaction, and virtualAccount.account_number", () => {
  const parsed = parsePayVesselWebhookPayload({
    event: "transaction.success",
    order: {
      amount: "5000.00",
      settlement_amount: "4950.00",
      status: "completed"
    },
    transaction: {
      reference: "PV-TXN-999111",
      status: "successful"
    },
    virtualAccount: {
      account_name: "IBKHA Merchant",
      account_number: "9012345678",
      bank_name: "PalmPay"
    }
  });

  assert.equal(parsed.isSuccessEvent, true);
  assert.equal(parsed.reference, "PV-TXN-999111");
  assert.equal(parsed.virtualAccountNumber, "9012345678");
  assert.equal(parsed.paidAmountMinor, 500000);
});

test("normalizeNigerianPhone handles +234, 10-digit, and empty values cleanly", () => {
  assert.equal(normalizeNigerianPhone("+234 801 234 5678"), "08012345678");
  assert.equal(normalizeNigerianPhone("8012345678"), "08012345678");
  assert.equal(normalizeNigerianPhone(""), "08000000000");
});

test("isValidPaymentReturnUrl and appendPaymentCallbackParams allow safe web and Android deep links", () => {
  assert.equal(isValidPaymentReturnUrl("https://ibkhabudget.vercel.app/app/billing"), true);
  assert.equal(isValidPaymentReturnUrl("ibkhabudget://payment-callback"), true);
  assert.equal(isValidPaymentReturnUrl("javascript:alert(1)"), false);
  assert.equal(isValidPaymentReturnUrl("ibkhabudget://other-host"), false);

  const webRedirect = appendPaymentCallbackParams("https://ibkhabudget.vercel.app/app/billing", {
    reference: "SUB-123",
    status: "paid",
    planCode: "STARTER"
  });
  assert.equal(
    webRedirect,
    "https://ibkhabudget.vercel.app/app/billing?payvessel_ref=SUB-123&reference=SUB-123&payvessel_status=paid&planCode=STARTER"
  );

  const androidRedirect = appendPaymentCallbackParams("ibkhabudget://payment-callback", {
    reference: "PV-999",
    status: "paid",
    planCode: "PROFESSIONAL"
  });
  assert.equal(
    androidRedirect,
    "ibkhabudget://payment-callback?payvessel_ref=PV-999&reference=PV-999&payvessel_status=paid&planCode=PROFESSIONAL"
  );
});
