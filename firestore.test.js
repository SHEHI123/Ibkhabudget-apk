const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_uid_123";
const BOB_UID = "bob_uid_456";
const ADMIN_UID = "super_admin_001";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

function pastDate(msOffset = 1000) {
  return new Date(Date.now() - msOffset);
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated user cannot read or write any collection", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("users").get());
  await assertFails(unauthDb.collection("businesses").get());
  await assertFails(unauthDb.collection("products").get());
  await assertFails(unauthDb.collection("sales").get());
  await assertFails(
    unauthDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      fullName: "Hacker",
      email: "hacker@test.ng",
      phone: "080",
      emailVerified: true,
      suspended: false,
      createdAt: pastDate(),
      updatedAt: pastDate(),
    })
  );
});

test("User profile create, partial update, privilege escalation guard, and cross-user isolation", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: "bob@shop.ng", email_verified: true }).firestore();

  // Valid create with optional lastLoginAt and lastSeenAt
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      fullName: "Alice Kano",
      email: "alice@shop.ng",
      phone: "08012345678",
      emailVerified: true,
      suspended: false,
      lastLoginAt: pastDate(5000),
      lastSeenAt: pastDate(5000),
      createdAt: pastDate(5000),
      updatedAt: pastDate(5000),
    })
  );

  // Valid partial update including lastSeenAt
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      fullName: "Alice Kano Stores",
      lastSeenAt: pastDate(1000),
      updatedAt: pastDate(1000),
    })
  );

  // Reject suspended mutation by user (privilege escalation / self-unsuspend)
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      suspended: true,
      updatedAt: pastDate(500),
    })
  );

  // Reject ghost field shadow update
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      fullName: "Alice",
      isAdmin: true,
      updatedAt: pastDate(500),
    })
  );

  // Reject immutable createdAt mutation
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      createdAt: pastDate(100),
      updatedAt: pastDate(100),
    })
  );

  // Bob cannot read or update Alice's profile
  await assertFails(bobDb.collection("users").doc(ALICE_UID).get());
  await assertFails(bobDb.collection("users").doc(ALICE_UID).update({ fullName: "Hijacked" }));
});

test("Website visits collection is server-only for writes and admin-only for reads", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "khalifaidriss21@gmail.com",
    email_verified: true,
  }).firestore();

  await assertFails(unauthDb.collection("website_visits").get());
  await assertFails(aliceDb.collection("website_visits").get());
  await assertFails(
    aliceDb.collection("website_visits").add({
      path: "/",
      dateKey: "2026-12-10",
      createdAt: pastDate(1000),
    })
  );
  await assertSucceeds(adminDb.collection("website_visits").get());
});

test("Atomic batch business creation, products, POS sales, debt immutability, and reversal lock", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: "bob@shop.ng", email_verified: true }).firestore();
  const ts = pastDate(10000);
  const bizId = "biz_alice_01";
  const branchId = "branch_alice_01";
  const prodId = "prod_milk_01";
  const custId = "cust_musa_01";
  const saleId = "sale_inv_01";
  const debtId = "debt_01";

  // Atomic batch write creating business + branch + settings + member + category + audit
  const batch = aliceDb.batch();
  batch.set(aliceDb.collection("businesses").doc(bizId), {
    ownerUserId: ALICE_UID,
    name: "Alice Provisions",
    category: "Provision Store",
    ownerName: "Alice Kano",
    phone: "08012345678",
    email: "alice@shop.ng",
    address: "Kano",
    country: "Nigeria",
    currencyCode: "NGN",
    openingDate: Date.now() - 10000,
    taxRatePercent: 7.5,
    taxEnabled: true,
    createdAt: ts,
    updatedAt: ts,
  });
  batch.set(aliceDb.collection("branches").doc(branchId), {
    ownerUserId: ALICE_UID,
    businessId: bizId,
    name: "Main Branch",
    address: "Kano",
    phone: "08012345678",
    defaultBranch: true,
    createdAt: ts,
    updatedAt: ts,
  });
  batch.set(aliceDb.collection("business_settings").doc("set_01"), {
    ownerUserId: ALICE_UID,
    businessId: bizId,
    lowStockAlertEnabled: true,
    expiryAlertDays: 30,
    overdueDebtAlertEnabled: true,
    receiptFooter: "Thank you!",
    enableWholesalePricing: true,
    allowNegativeStock: false,
    createdAt: ts,
    updatedAt: ts,
  });
  await assertSucceeds(batch.commit());

  // Sales target updates on business_settings: valid non-negative succeeds, negative fails
  await assertSucceeds(
    aliceDb.collection("business_settings").doc("set_01").update({
      dailySalesTargetMinor: 5000000,
      monthlySalesTargetMinor: 150000000,
      updatedAt: ts,
    })
  );
  await assertFails(
    aliceDb.collection("business_settings").doc("set_01").update({
      dailySalesTargetMinor: -100,
      updatedAt: ts,
    })
  );

  // Create Product (NO "id" field!)
  await assertSucceeds(
    aliceDb.collection("products").doc(prodId).set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId,
      categoryName: "Provisions",
      name: "Peak Milk",
      sku: "PEAK-1",
      barcode: "6150001",
      purchasePriceMinor: 50000,
      sellingPriceMinor: 80000,
      wholesalePriceMinor: 75000,
      quantity: 10.5,
      minStockLevel: 3,
      unit: "tins",
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Reject product with extra @DocumentId "id" key
  await assertFails(
    aliceDb.collection("products").doc("prod_bad_id").set({
      id: "prod_bad_id",
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId,
      categoryName: "Provisions",
      name: "Bad",
      sku: "BAD",
      barcode: "",
      purchasePriceMinor: 100,
      sellingPriceMinor: 200,
      wholesalePriceMinor: 150,
      quantity: 1,
      minStockLevel: 1,
      unit: "pcs",
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Create Customer & Sale & Debt
  await assertSucceeds(
    aliceDb.collection("customers").doc(custId).set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      fullName: "Musa Ali",
      phone: "080999",
      address: "Kano",
      email: "",
      notes: "",
      registeredAt: Date.now() - 5000,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    aliceDb.collection("sales").doc(saleId).set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId,
      invoiceNumber: "INV-001",
      customerId: custId,
      customerName: "Musa Ali",
      subtotalMinor: 160000,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 160000,
      totalCostMinor: 100000,
      amountPaidMinor: 60000,
      balanceDueMinor: 100000,
      paymentMethod: "CASH",
      status: "PARTIAL",
      notes: "",
      cashierName: "Alice",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    aliceDb.collection("customer_debts").doc(debtId).set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      customerId: custId,
      customerName: "Musa Ali",
      saleId,
      invoiceNumber: "INV-001",
      originalAmountMinor: 100000,
      adjustmentsMinor: 0,
      notes: "Credit balance",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Debt originalAmountMinor is immutable
  await assertFails(
    aliceDb.collection("customer_debts").doc(debtId).update({
      originalAmountMinor: 50000,
      updatedAt: pastDate(100),
    })
  );

  // Debt adjustment allowed
  await assertSucceeds(
    aliceDb.collection("customer_debts").doc(debtId).update({
      adjustmentsMinor: 100000,
      notes: "Reversed",
      updatedAt: pastDate(500),
    })
  );

  // Reversing sale works once, then terminal-state locks subsequent edits
  await assertSucceeds(
    aliceDb.collection("sales").doc(saleId).update({
      status: "REVERSED",
      updatedAt: pastDate(500),
    })
  );
  await assertFails(
    aliceDb.collection("sales").doc(saleId).update({
      status: "COMPLETED",
      updatedAt: pastDate(100),
    })
  );

  // Filtered Kotlin queries succeed; unfiltered queries fail
  await assertSucceeds(
    aliceDb.collection("products").where("businessId", "==", bizId).where("ownerUserId", "==", ALICE_UID).get()
  );
  await assertFails(aliceDb.collection("products").where("businessId", "==", bizId).get());
  await assertFails(bobDb.collection("products").where("businessId", "==", bizId).where("ownerUserId", "==", ALICE_UID).get());
  await assertFails(bobDb.collection("products").doc(prodId).get());
});

test("Subscriptions, payments, and Super Admin email spoofing defense", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const spoofedAdminDb = testEnv.authenticatedContext("spoof_uid", {
    email: "khalifaidriss21@gmail.com",
    email_verified: false,
  }).firestore();
  const verifiedAdminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "khalifaidriss21@gmail.com",
    email_verified: true,
  }).firestore();
  const ts = pastDate(5000);

  // Alice can create her FREE subscription and PENDING_WEBHOOK payment
  await assertSucceeds(
    aliceDb.collection("subscriptions").doc(ALICE_UID).set({
      userId: ALICE_UID,
      planCode: "FREE",
      billingCycle: "MONTHLY",
      status: "ACTIVE",
      startedAt: Date.now() - 5000,
      renewsAt: Date.now() + 86400000,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Alice CANNOT self-grant PROFESSIONAL plan directly
  await assertFails(
    aliceDb.collection("subscriptions").doc("sub_pro_hack").set({
      userId: ALICE_UID,
      planCode: "PROFESSIONAL",
      billingCycle: "ANNUAL",
      status: "ACTIVE",
      startedAt: Date.now() - 5000,
      renewsAt: Date.now() + 86400000,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    aliceDb.collection("subscription_payments").doc("pay_01").set({
      userId: ALICE_UID,
      subscriptionId: ALICE_UID,
      planCode: "STARTER",
      billingCycle: "MONTHLY",
      amountMinor: 200000,
      provider: "PAYVESSEL",
      reference: "SUB-12345",
      verificationStatus: "PENDING_WEBHOOK",
      virtualAccountNumber: "9012345678",
      virtualBankName: "9Payment Service Bank",
      virtualAccountName: "IBKHABUDGET-Alice",
      trackingReference: "PV-TRK-001",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Legacy Paystack & Flutterwave providers must be rejected
  await assertFails(
    aliceDb.collection("subscription_payments").doc("pay_legacy_01").set({
      userId: ALICE_UID,
      subscriptionId: ALICE_UID,
      planCode: "STARTER",
      billingCycle: "MONTHLY",
      amountMinor: 200000,
      provider: "PAYSTACK",
      reference: "SUB-OLD-1",
      verificationStatus: "PENDING_WEBHOOK",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Server-only admin_secrets must be unreadable/unwritable from client SDKs
  await assertFails(aliceDb.collection("admin_secrets").doc("payvessel").get());
  await assertFails(verifiedAdminDb.collection("admin_secrets").doc("payvessel").get());
  await assertFails(
    verifiedAdminDb.collection("admin_secrets").doc("payvessel").set({ apiKey: "hack" })
  );

  // Spoofed admin (email_verified: false) MUST fail to read/write admin-protected collections
  await assertFails(spoofedAdminDb.collection("subscriptions").get());
  await assertFails(
    spoofedAdminDb.collection("subscription_payments").doc("pay_01").update({
      verificationStatus: "VERIFIED",
      updatedAt: pastDate(500),
    })
  );

  // Verified admin succeeds
  await assertSucceeds(verifiedAdminDb.collection("subscriptions").get());
  await assertSucceeds(
    verifiedAdminDb.collection("subscription_payments").doc("pay_01").update({
      verificationStatus: "VERIFIED",
      verifiedByAdminId: ADMIN_UID,
      updatedAt: pastDate(500),
    })
  );
});

test("Multi-user staff invite claim, email verification guard, and role-based permissions", async () => {
  const CHARLIE_UID = "charlie_cashier_789";
  const DANA_UID = "dana_inv_321";
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const charlieSpoofDb = testEnv.authenticatedContext(CHARLIE_UID, { email: "charlie@shop.ng", email_verified: false }).firestore();
  const charlieDb = testEnv.authenticatedContext(CHARLIE_UID, { email: "charlie@shop.ng", email_verified: true }).firestore();
  const danaDb = testEnv.authenticatedContext(DANA_UID, { email: "dana@shop.ng", email_verified: true }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: "bob@shop.ng", email_verified: true }).firestore();

  const ts = pastDate(10000);
  const bizId = "biz_staff_01";
  const branchId = "branch_staff_01";
  const prodId = "prod_bread_01";
  const charlieMemberId = "member_charlie_01";
  const danaMemberId = "member_dana_01";

  // Owner Alice creates business, branch, product, and 2 staff invites
  const batch = aliceDb.batch();
  batch.set(aliceDb.collection("businesses").doc(bizId), {
    ownerUserId: ALICE_UID,
    name: "Alice Mega Store",
    category: "Retail",
    ownerName: "Alice Kano",
    phone: "080111",
    email: "alice@shop.ng",
    address: "Kano",
    country: "Nigeria",
    currencyCode: "NGN",
    openingDate: Date.now() - 10000,
    taxRatePercent: 0,
    taxEnabled: false,
    createdAt: ts,
    updatedAt: ts,
  });
  batch.set(aliceDb.collection("branches").doc(branchId), {
    ownerUserId: ALICE_UID,
    businessId: bizId,
    name: "Main",
    address: "Kano",
    phone: "080111",
    defaultBranch: true,
    createdAt: ts,
    updatedAt: ts,
  });
  batch.set(aliceDb.collection("products").doc(prodId), {
    ownerUserId: ALICE_UID,
    businessId: bizId,
    branchId,
    categoryName: "Bakery",
    name: "Fresh Bread",
    sku: "BRD-1",
    barcode: "1001",
    purchasePriceMinor: 80000,
    sellingPriceMinor: 120000,
    wholesalePriceMinor: 110000,
    quantity: 20,
    minStockLevel: 5,
    unit: "pcs",
    archived: false,
    createdAt: ts,
    updatedAt: ts,
  });
  batch.set(aliceDb.collection("business_members").doc(charlieMemberId), {
    ownerUserId: ALICE_UID,
    businessId: bizId,
    staffName: "Charlie Cashier",
    staffEmail: "charlie@shop.ng",
    staffPhone: "080222",
    roleCode: "CASHIER",
    branchId,
    active: true,
    createdAt: ts,
    updatedAt: ts,
  });
  batch.set(aliceDb.collection("business_members").doc(danaMemberId), {
    ownerUserId: ALICE_UID,
    businessId: bizId,
    staffName: "Dana Inventory",
    staffEmail: "dana@shop.ng",
    staffPhone: "080333",
    roleCode: "INVENTORY_MANAGER",
    branchId,
    active: true,
    createdAt: ts,
    updatedAt: ts,
  });
  await assertSucceeds(batch.commit());

  // Spoofed email (email_verified: false) cannot list invite or claim access
  await assertFails(
    charlieSpoofDb.collection("business_members").where("staffEmail", "==", "charlie@shop.ng").get()
  );
  await assertFails(
    charlieSpoofDb.collection("staff_access").doc(`${bizId}_${CHARLIE_UID}`).set({
      businessId: bizId,
      ownerUserId: ALICE_UID,
      staffUid: CHARLIE_UID,
      memberId: charlieMemberId,
      roleCode: "CASHIER",
      branchId,
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Verified Cashier Charlie discovers invite
  await assertSucceeds(
    charlieDb.collection("business_members").where("staffEmail", "==", "charlie@shop.ng").get()
  );

  // Charlie cannot escalate roleCode to OWNER when claiming staff_access
  await assertFails(
    charlieDb.collection("staff_access").doc(`${bizId}_${CHARLIE_UID}`).set({
      businessId: bizId,
      ownerUserId: ALICE_UID,
      staffUid: CHARLIE_UID,
      memberId: charlieMemberId,
      roleCode: "OWNER",
      branchId,
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Charlie claims valid CASHIER staff_access grant and links userId
  await assertSucceeds(
    charlieDb.collection("staff_access").doc(`${bizId}_${CHARLIE_UID}`).set({
      businessId: bizId,
      ownerUserId: ALICE_UID,
      staffUid: CHARLIE_UID,
      memberId: charlieMemberId,
      roleCode: "CASHIER",
      branchId,
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    charlieDb.collection("business_members").doc(charlieMemberId).update({
      userId: CHARLIE_UID,
      updatedAt: pastDate(500),
    })
  );

  // Verified Inventory Manager Dana claims grant
  await assertSucceeds(
    danaDb.collection("staff_access").doc(`${bizId}_${DANA_UID}`).set({
      businessId: bizId,
      ownerUserId: ALICE_UID,
      staffUid: DANA_UID,
      memberId: danaMemberId,
      roleCode: "INVENTORY_MANAGER",
      branchId,
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Cashier Charlie can read business doc & list products by businessId (with or without ownerUserId)
  await assertSucceeds(charlieDb.collection("businesses").doc(bizId).get());
  await assertSucceeds(charlieDb.collection("products").where("businessId", "==", bizId).get());
  await assertSucceeds(
    charlieDb.collection("products").where("businessId", "==", bizId).where("ownerUserId", "==", ALICE_UID).get()
  );

  // Non-member Bob still gets denied
  await assertFails(bobDb.collection("businesses").doc(bizId).get());
  await assertFails(bobDb.collection("products").where("businessId", "==", bizId).get());

  // Cashier Charlie can record a POS sale (ownerUserId == ALICE_UID) and update product quantity only
  await assertSucceeds(
    charlieDb.collection("sales").doc("sale_charlie_01").set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId,
      invoiceNumber: "INV-C01",
      customerName: "Walk-in",
      subtotalMinor: 120000,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 120000,
      totalCostMinor: 80000,
      amountPaidMinor: 120000,
      balanceDueMinor: 0,
      paymentMethod: "CASH",
      status: "COMPLETED",
      notes: "",
      cashierName: "Charlie Cashier",
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    charlieDb.collection("products").doc(prodId).update({
      quantity: 19,
      updatedAt: pastDate(400),
    })
  );

  // Cashier Charlie CANNOT change product selling price, delete product, reverse a sale, or add expenses
  await assertFails(
    charlieDb.collection("products").doc(prodId).update({
      sellingPriceMinor: 100,
      updatedAt: pastDate(300),
    })
  );
  await assertFails(charlieDb.collection("products").doc(prodId).delete());
  await assertFails(
    charlieDb.collection("sales").doc("sale_charlie_01").update({
      status: "REVERSED",
      updatedAt: pastDate(200),
    })
  );
  await assertFails(
    charlieDb.collection("expenses").doc("exp_hack_01").set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId,
      title: "Fake expense",
      categoryName: "Supplies",
      amountMinor: 50000,
      description: "",
      paymentMethod: "CASH",
      transactionDate: Date.now() - 1000,
      recordedBy: "Charlie",
      editHistoryJson: "[]",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Inventory Manager Dana CAN create products, CANNOT add staff members
  await assertSucceeds(
    danaDb.collection("products").doc("prod_dana_02").set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId,
      categoryName: "Bakery",
      name: "Cake",
      sku: "CAK-1",
      barcode: "",
      purchasePriceMinor: 100000,
      sellingPriceMinor: 150000,
      wholesalePriceMinor: 140000,
      quantity: 12,
      minStockLevel: 2,
      unit: "pcs",
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertFails(
    danaDb.collection("business_members").doc("member_rogue_01").set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      staffName: "Rogue",
      staffEmail: "rogue@shop.ng",
      staffPhone: "",
      roleCode: "ADMIN",
      branchId,
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );
});

test("Timestamp tampering and ID poisoning rejected", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const future = new Date(Date.now() + 60000);

  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      fullName: "Future Alice",
      email: "alice@shop.ng",
      phone: "080",
      emailVerified: true,
      suspended: false,
      createdAt: future,
      updatedAt: future,
    })
  );

  await assertFails(
    aliceDb.collection("businesses").doc("bad id with spaces!").set({
      ownerUserId: ALICE_UID,
      name: "Bad Biz",
      category: "Retail",
      ownerName: "Alice",
      phone: "",
      email: "",
      address: "",
      country: "Nigeria",
      currencyCode: "NGN",
      openingDate: Date.now() - 1000,
      taxRatePercent: 0,
      taxEnabled: false,
      createdAt: pastDate(1000),
      updatedAt: pastDate(1000),
    })
  );
});

test("Synced base64 product images and business logos validate safely and reject oversized/unsafe schemes", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const ts = pastDate(5000);
  const bizId = "biz_img_01";
  const prodId = "prod_img_01";
  const sampleDataUri = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAA==";
  const largeValidDataUri = "data:image/jpeg;base64," + "A".repeat(40000);
  const oversizedDataUri = "data:image/jpeg;base64," + "A".repeat(160000);

  await assertSucceeds(
    aliceDb.collection("businesses").doc(bizId).set({
      ownerUserId: ALICE_UID,
      name: "Photo Store",
      category: "Retail",
      logoUri: largeValidDataUri,
      ownerName: "Alice Kano",
      phone: "080111",
      email: "alice@shop.ng",
      address: "Kano",
      country: "Nigeria",
      currencyCode: "NGN",
      openingDate: Date.now() - 10000,
      taxRatePercent: 0,
      taxEnabled: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Reject unsafe file:// or SVG/HTML schemes or oversized payloads
  await assertFails(
    aliceDb.collection("businesses").doc(bizId).update({
      logoUri: "file:///data/user/0/app/files/logo.jpg",
      updatedAt: pastDate(1000),
    })
  );
  await assertFails(
    aliceDb.collection("businesses").doc(bizId).update({
      logoUri: oversizedDataUri,
      updatedAt: pastDate(1000),
    })
  );

  // Clear logoUri to empty string
  await assertSucceeds(
    aliceDb.collection("businesses").doc(bizId).update({
      logoUri: "",
      updatedAt: pastDate(1000),
    })
  );

  // Create and update product image with compressed data URI
  await assertSucceeds(
    aliceDb.collection("products").doc(prodId).set({
      ownerUserId: ALICE_UID,
      businessId: bizId,
      branchId: "branch_01",
      categoryName: "Provisions",
      name: "Milo Tin",
      sku: "MILO-1",
      barcode: "1002",
      imageUri: sampleDataUri,
      purchasePriceMinor: 50000,
      sellingPriceMinor: 75000,
      wholesalePriceMinor: 70000,
      quantity: 12,
      minStockLevel: 2,
      unit: "pcs",
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertFails(
    aliceDb.collection("products").doc(prodId).update({
      imageUri: "data:image/svg+xml;base64,PHN2Zz4=",
      updatedAt: pastDate(500),
    })
  );
});

test("Public homepage config allows read of homepage doc only and blocks client writes, while users can register their own FCM push tokens", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@shop.ng", email_verified: true }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: "bob@shop.ng", email_verified: true }).firestore();
  const ts = pastDate(5000);

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("public_site_config").doc("homepage").set({
      heroTitlePrefix: "Run your business.",
      heroTitleHighlight: "Own your growth.",
      primaryColor: "#123C2D",
      accentColor: "#16A36A",
      appDownloadEnabled: true,
      appDownloadUrl: "https://ibkhabudget.vercel.app/ibkhabudget.apk",
    });
  });

  await assertSucceeds(unauthDb.collection("public_site_config").doc("homepage").get());
  await assertFails(unauthDb.collection("public_site_config").get());
  await assertFails(unauthDb.collection("public_site_config").doc("other").get());
  await assertFails(
    aliceDb.collection("public_site_config").doc("homepage").set({ heroTitlePrefix: "Hacked" })
  );

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      fullName: "Alice Kano",
      email: "alice@shop.ng",
      phone: "08012345678",
      emailVerified: false,
      suspended: false,
      fcmToken: "token_android_001",
      fcmTokens: ["token_android_001"],
      fcmPlatform: "ANDROID",
      fcmUpdatedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      fcmToken: "token_android_002",
      fcmTokens: ["token_android_001", "token_android_002"],
      fcmPlatform: "ANDROID",
      fcmUpdatedAt: pastDate(1000),
      updatedAt: pastDate(1000),
    })
  );

  await assertFails(
    bobDb.collection("users").doc(ALICE_UID).update({
      fcmToken: "hijacked_token",
      updatedAt: pastDate(500),
    })
  );
});

