import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  normalizeNigerianPhone,
  parsePayVesselWebhookPayload,
  stripBearerPrefix,
  verifyPayVesselWebhookSignature
} from "../src/lib/payvessel.ts";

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
