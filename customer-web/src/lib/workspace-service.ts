import { User } from "firebase/auth";
import {
  Firestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from "firebase/firestore";
import {
  computeLineTotalMinor,
  computeTaxMinor,
  formatMoney,
  generateInvoiceNumber,
  generateSku,
  newUuid
} from "./finance";
import {
  BillingCycle,
  Business,
  BusinessSettings,
  PaymentMethod,
  Product,
  Sale,
  StaffRoleCode
} from "./types";

function cleanOptUri(uri?: string | null): string | undefined {
  const trimmed = uri?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 160_000) {
    throw new Error("Selected image is too large to save. Please choose a smaller photo.");
  }
  const isHttp = trimmed.startsWith("https://") || trimmed.startsWith("http://");
  const isDataImg = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  if (!isHttp && !isDataImg) {
    throw new Error("Image must be an uploaded photo or valid http(s) URL.");
  }
  return trimmed;
}

export async function upsertUserAndEnsureFreeSubscription(
  db: Firestore,
  firebaseUser: User,
  overrideName?: string
): Promise<{ suspended: boolean }> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email ?? "").trim().toLowerCase();
  if (!email) throw new Error("Account has no email address.");

  const displayName = (
    overrideName?.trim() ||
    firebaseUser.displayName?.trim() ||
    email.split("@")[0] ||
    "Owner"
  ).slice(0, 120);
  const phone = (firebaseUser.phoneNumber ?? "").trim().slice(0, 40);
  const photoUrl = firebaseUser.photoUrlSafe ?? firebaseUser.photoURL ?? "";

  const userRef = doc(db, "users", uid);
  const userSnap = await getDoc(userRef);
  let suspended = false;

  if (!userSnap.exists()) {
    await setDoc(userRef, {
      userId: uid,
      fullName: displayName,
      email: email.slice(0, 200),
      phone,
      ...(photoUrl ? { avatarUri: photoUrl.slice(0, 500) } : {}),
      emailVerified: firebaseUser.emailVerified,
      suspended: false,
      lastLoginAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } else {
    const data = userSnap.data();
    suspended = Boolean(data.suspended);
    await updateDoc(userRef, {
      fullName: String(data.fullName || displayName).slice(0, 120),
      phone: String(data.phone || phone).slice(0, 40),
      ...(data.avatarUri || photoUrl
        ? { avatarUri: String(data.avatarUri || photoUrl).slice(0, 500) }
        : {}),
      emailVerified: Boolean(firebaseUser.emailVerified || data.emailVerified),
      lastLoginAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  const subQ = query(collection(db, "subscriptions"), where("userId", "==", uid), limit(1));
  const subSnap = await getDocs(subQ);
  if (subSnap.empty) {
    const now = Date.now();
    await setDoc(doc(db, "subscriptions", uid), {
      userId: uid,
      planCode: "FREE",
      billingCycle: "MONTHLY",
      status: "ACTIVE",
      startedAt: now,
      renewsAt: now + 365 * 86_400_000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  return { suspended };
}

export async function claimStaffInvitesForUser(
  db: Firestore,
  firebaseUser: User
): Promise<number> {
  const emailLower = (firebaseUser.email ?? "").trim().toLowerCase();
  if (!emailLower || !firebaseUser.emailVerified) return 0;

  const snap = await getDocs(
    query(collection(db, "business_members"), where("staffEmail", "==", emailLower))
  );

  let claimedCount = 0;
  for (const inviteDoc of snap.docs) {
    const d = inviteDoc.data();
    const businessId = String(d.businessId ?? "");
    const ownerUserId = String(d.ownerUserId ?? "");
    const active = Boolean(d.active);
    if (!businessId || !ownerUserId || !active) continue;

    const grantId = `${businessId}_${firebaseUser.uid}`;
    const grantRef = doc(db, "staff_access", grantId);
    const existingGrant = await getDoc(grantRef);

    const roleCode = String(d.roleCode ?? "CASHIER");
    const staffName = String(
      d.staffName || firebaseUser.displayName || emailLower.split("@")[0] || "Staff"
    ).slice(0, 120);
    const branchId = typeof d.branchId === "string" ? d.branchId : "";

    if (!existingGrant.exists()) {
      await setDoc(grantRef, {
        businessId,
        ownerUserId,
        staffUid: firebaseUser.uid,
        staffEmail: emailLower,
        staffName,
        memberId: inviteDoc.id,
        roleCode,
        ...(branchId ? { branchId } : {}),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      claimedCount += 1;
    } else {
      const g = existingGrant.data();
      if (g.roleCode !== roleCode || g.active !== true || g.branchId !== branchId) {
        await updateDoc(grantRef, {
          roleCode,
          ...(branchId ? { branchId } : {}),
          active: true,
          updatedAt: serverTimestamp()
        });
      }
    }

    if (d.userId !== firebaseUser.uid) {
      await updateDoc(doc(db, "business_members", inviteDoc.id), {
        userId: firebaseUser.uid,
        updatedAt: serverTimestamp()
      }).catch(() => {});
    }
  }
  return claimedCount;
}

declare module "firebase/auth" {
  interface User {
    photoUrlSafe?: string;
  }
}

export async function updateUserProfileRecord(
  db: Firestore,
  uid: string,
  params: { fullName: string; phone: string; avatarUri?: string | null }
): Promise<void> {
  const payload: Record<string, unknown> = {
    fullName: (params.fullName.trim() || "Owner").slice(0, 120),
    phone: params.phone.trim().slice(0, 40),
    updatedAt: serverTimestamp()
  };
  if (params.avatarUri !== undefined) {
    payload.avatarUri = cleanOptUri(params.avatarUri) ?? "";
  }
  await updateDoc(doc(db, "users", uid), payload);
}

export async function registerBusinessWithDefaults(
  db: Firestore,
  params: {
    ownerUserId: string;
    ownerName: string;
    ownerEmail: string;
    name: string;
    category: string;
    phone: string;
    email: string;
    address: string;
    country: string;
    currencyCode: string;
    taxEnabled: boolean;
    taxRatePercent: number;
    logoUri?: string | null;
    maxBusinessesAllowed: number;
    currentBusinessCount: number;
  }
): Promise<{ businessId: string; branchId: string }> {
  if (!params.name.trim()) throw new Error("Business name is required.");
  if (params.currentBusinessCount >= params.maxBusinessesAllowed) {
    throw new Error(
      `Your current plan allows up to ${params.maxBusinessesAllowed} business(es). Upgrade your plan to add another shop.`
    );
  }

  const businessId = newUuid();
  const branchId = newUuid();
  const settingsId = newUuid();
  const memberId = newUuid();
  const batch = writeBatch(db);

  const logo = cleanOptUri(params.logoUri);
  batch.set(doc(db, "businesses", businessId), {
    ownerUserId: params.ownerUserId,
    name: params.name.trim().slice(0, 120),
    category: (params.category.trim() || "General").slice(0, 80),
    ...(logo ? { logoUri: logo } : {}),
    ownerName: (params.ownerName.trim() || "Owner").slice(0, 120),
    phone: params.phone.trim().slice(0, 40),
    email: (params.email.trim() || params.ownerEmail).slice(0, 200),
    address: params.address.trim().slice(0, 300),
    country: (params.country.trim() || "Nigeria").slice(0, 80),
    currencyCode: (params.currencyCode.trim() || "NGN").slice(0, 10),
    openingDate: Date.now(),
    taxRatePercent: params.taxEnabled ? Math.min(100, Math.max(0, params.taxRatePercent)) : 0,
    taxEnabled: params.taxEnabled,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "branches", branchId), {
    ownerUserId: params.ownerUserId,
    businessId,
    name: "Main Branch",
    address: params.address.trim().slice(0, 300),
    phone: params.phone.trim().slice(0, 40),
    defaultBranch: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "business_settings", settingsId), {
    ownerUserId: params.ownerUserId,
    businessId,
    lowStockAlertEnabled: true,
    expiryAlertDays: 30,
    overdueDebtAlertEnabled: true,
    receiptFooter: "Thank you for your patronage!",
    enableWholesalePricing: true,
    allowNegativeStock: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "business_members", memberId), {
    ownerUserId: params.ownerUserId,
    businessId,
    userId: params.ownerUserId,
    staffName: (params.ownerName.trim() || "Owner").slice(0, 120),
    staffEmail: params.ownerEmail.slice(0, 200),
    staffPhone: params.phone.trim().slice(0, 40),
    roleCode: "OWNER",
    branchId,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  for (const catName of ["General", "Beverages", "Groceries", "Electronics"]) {
    const cid = newUuid();
    batch.set(doc(db, "categories", cid), {
      ownerUserId: params.ownerUserId,
      businessId,
      name: catName,
      description: `${catName} products`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  for (const expCat of ["Rent", "Utilities", "Salaries", "Transport", "Supplies"]) {
    const eid = newUuid();
    batch.set(doc(db, "expense_categories", eid), {
      ownerUserId: params.ownerUserId,
      businessId,
      name: expCat,
      iconKey: "receipt",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  const auditId = newUuid();
  batch.set(doc(db, "audit_logs", auditId), {
    ownerUserId: params.ownerUserId,
    businessId,
    actorName: (params.ownerName.trim() || "Owner").slice(0, 120),
    actorRole: "OWNER",
    action: "BUSINESS_CREATED",
    entityType: "businesses",
    entityId: businessId,
    details: `Registered ${params.name.trim()} (${params.currencyCode})`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
  return { businessId, branchId };
}

export async function updateBusinessProfileAndSettings(
  db: Firestore,
  business: Business,
  settings: BusinessSettings | null,
  updates: {
    name: string;
    category: string;
    phone: string;
    email: string;
    address: string;
    country: string;
    currencyCode: string;
    taxEnabled: boolean;
    taxRatePercent: number;
    logoUri?: string | null;
    receiptFooter: string;
    lowStockAlertEnabled: boolean;
    allowNegativeStock: boolean;
    enableWholesalePricing: boolean;
  }
): Promise<void> {
  const batch = writeBatch(db);
  const logo = cleanOptUri(updates.logoUri);
  batch.update(doc(db, "businesses", business.id), {
    name: (updates.name.trim() || business.name).slice(0, 120),
    category: (updates.category.trim() || "General").slice(0, 80),
    logoUri: logo ?? "",
    ownerName: business.ownerName.slice(0, 120),
    phone: updates.phone.trim().slice(0, 40),
    email: updates.email.trim().slice(0, 200),
    address: updates.address.trim().slice(0, 300),
    country: (updates.country.trim() || business.country).slice(0, 80),
    currencyCode: (updates.currencyCode.trim() || business.currencyCode).slice(0, 10),
    taxEnabled: updates.taxEnabled,
    taxRatePercent: updates.taxEnabled
      ? Math.min(100, Math.max(0, updates.taxRatePercent))
      : 0,
    updatedAt: serverTimestamp()
  });

  if (settings) {
    batch.update(doc(db, "business_settings", settings.id), {
      lowStockAlertEnabled: updates.lowStockAlertEnabled,
      expiryAlertDays: settings.expiryAlertDays,
      overdueDebtAlertEnabled: settings.overdueDebtAlertEnabled,
      receiptFooter: updates.receiptFooter.trim().slice(0, 300),
      enableWholesalePricing: updates.enableWholesalePricing,
      allowNegativeStock: updates.allowNegativeStock,
      updatedAt: serverTimestamp()
    });
  }

  await batch.commit();
}

export async function createBranchRecord(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    name: string;
    address: string;
    phone: string;
    maxBranchesAllowed?: number;
    currentBranchCount?: number;
    planCode?: string;
  }
): Promise<void> {
  if (!params.name.trim()) throw new Error("Branch name is required.");
  const cap = params.maxBranchesAllowed;
  const count = params.currentBranchCount ?? 0;
  if (typeof cap === "number" && cap > 0 && count >= cap) {
    throw new Error(
      `Branch limit (${cap} branch${cap === 1 ? "" : "es"}) reached on ${params.planCode ?? "FREE"} plan. Upgrade in Plans & Billing to add another branch.`
    );
  }
  await setDoc(doc(db, "branches", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    name: params.name.trim().slice(0, 120),
    address: params.address.trim().slice(0, 300),
    phone: params.phone.trim().slice(0, 40),
    defaultBranch: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function createCategoryRecord(
  db: Firestore,
  params: { ownerUserId: string; businessId: string; name: string; description: string }
): Promise<void> {
  if (!params.name.trim()) throw new Error("Category name is required.");
  await setDoc(doc(db, "categories", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    name: params.name.trim().slice(0, 120),
    description: params.description.trim().slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function deleteCategoryRecord(db: Firestore, categoryId: string): Promise<void> {
  await deleteDoc(doc(db, "categories", categoryId));
}

export async function createProductRecord(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    branchId: string;
    name: string;
    categoryName: string;
    sku: string;
    barcode: string;
    imageUri?: string | null;
    purchasePriceMinor: number;
    sellingPriceMinor: number;
    wholesalePriceMinor: number;
    quantity: number;
    minStockLevel: number;
    unit: string;
    expiryDate?: number | null;
    performedBy: string;
    maxProductsAllowed: number;
    activeProductCount: number;
    planCode: string;
  }
): Promise<string> {
  if (!params.name.trim()) throw new Error("Product name is required.");
  if (params.maxProductsAllowed > 0 && params.activeProductCount >= params.maxProductsAllowed) {
    throw new Error(
      `Plan limit (${params.maxProductsAllowed} products) reached for ${params.planCode}. Upgrade your plan to add more products.`
    );
  }

  const productId = newUuid();
  const batch = writeBatch(db);
  const img = cleanOptUri(params.imageUri);
  const qty = Math.max(0, params.quantity);

  batch.set(doc(db, "products", productId), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    branchId: params.branchId,
    categoryName: (params.categoryName.trim() || "General").slice(0, 120),
    name: params.name.trim().slice(0, 160),
    sku: (params.sku.trim() || generateSku()).slice(0, 80),
    barcode: params.barcode.trim().slice(0, 120),
    ...(img ? { imageUri: img } : {}),
    purchasePriceMinor: Math.max(0, Math.round(params.purchasePriceMinor)),
    sellingPriceMinor: Math.max(0, Math.round(params.sellingPriceMinor)),
    wholesalePriceMinor: Math.max(0, Math.round(params.wholesalePriceMinor)),
    quantity: qty,
    minStockLevel: Math.max(0, params.minStockLevel),
    unit: (params.unit.trim() || "pcs").slice(0, 40),
    ...(params.expiryDate ? { expiryDate: params.expiryDate } : {}),
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  if (qty > 0) {
    batch.set(doc(db, "stock_movements", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.businessId,
      branchId: params.branchId,
      productId,
      productName: params.name.trim().slice(0, 160),
      movementType: "OPENING_STOCK",
      quantityDelta: qty,
      quantityAfter: qty,
      unitCostMinor: Math.max(0, Math.round(params.purchasePriceMinor)),
      reason: "Initial opening stock",
      performedBy: params.performedBy.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  await batch.commit();
  return productId;
}

export async function updateProductRecord(
  db: Firestore,
  product: Product,
  updates: {
    name: string;
    categoryName: string;
    barcode: string;
    imageUri?: string | null;
    clearImage?: boolean;
    purchasePriceMinor: number;
    sellingPriceMinor: number;
    wholesalePriceMinor: number;
    minStockLevel: number;
    unit: string;
    expiryDate?: number | null;
    archived?: boolean;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    branchId: product.branchId,
    categoryName: (updates.categoryName.trim() || product.categoryName).slice(0, 120),
    name: (updates.name.trim() || product.name).slice(0, 160),
    sku: product.sku,
    barcode: updates.barcode.trim().slice(0, 120),
    purchasePriceMinor: Math.max(0, Math.round(updates.purchasePriceMinor)),
    sellingPriceMinor: Math.max(0, Math.round(updates.sellingPriceMinor)),
    wholesalePriceMinor: Math.max(0, Math.round(updates.wholesalePriceMinor)),
    quantity: product.quantity,
    minStockLevel: Math.max(0, updates.minStockLevel),
    unit: (updates.unit.trim() || product.unit).slice(0, 40),
    archived: updates.archived ?? product.archived,
    updatedAt: serverTimestamp()
  };
  if (updates.clearImage) {
    payload.imageUri = "";
  } else if (updates.imageUri !== undefined && updates.imageUri !== null) {
    payload.imageUri = cleanOptUri(updates.imageUri) ?? "";
  } else if (product.imageUri) {
    payload.imageUri = product.imageUri;
  }
  if (updates.expiryDate) {
    payload.expiryDate = updates.expiryDate;
  }
  await updateDoc(doc(db, "products", product.id), payload);
}

export async function adjustProductStock(
  db: Firestore,
  params: {
    product: Product;
    movementType: string;
    quantityDelta: number;
    reason: string;
    performedBy: string;
    allowNegativeStock: boolean;
    destinationBranchName?: string;
  }
): Promise<void> {
  if (!params.reason.trim()) throw new Error("Adjustment reason is required.");
  const newQty = params.product.quantity + params.quantityDelta;
  if (!params.allowNegativeStock && newQty < 0) {
    throw new Error(`Insufficient stock (${params.product.quantity} ${params.product.unit} available).`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, "products", params.product.id), {
    quantity: newQty,
    updatedAt: serverTimestamp()
  });

  const movId = newUuid();
  const fullReason = params.destinationBranchName?.trim()
    ? `${params.reason.trim()} (Branch: ${params.destinationBranchName.trim()})`
    : params.reason.trim();

  batch.set(doc(db, "stock_movements", movId), {
    ownerUserId: params.product.ownerUserId,
    businessId: params.product.businessId,
    branchId: params.product.branchId,
    productId: params.product.id,
    productName: params.product.name.slice(0, 160),
    movementType: params.movementType.slice(0, 50),
    quantityDelta: params.quantityDelta,
    quantityAfter: newQty,
    unitCostMinor: params.product.purchasePriceMinor,
    reason: fullReason.slice(0, 300),
    performedBy: params.performedBy.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  if (newQty <= params.product.minStockLevel) {
    batch.set(doc(db, "notifications", newUuid()), {
      ownerUserId: params.product.ownerUserId,
      businessId: params.product.businessId,
      type: newQty <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
      title: newQty <= 0 ? `Out of Stock: ${params.product.name}` : `Low Stock: ${params.product.name}`,
      message: `${params.product.name} remaining quantity is ${newQty} ${params.product.unit}.`,
      referenceId: params.product.id,
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  batch.set(doc(db, "audit_logs", newUuid()), {
    ownerUserId: params.product.ownerUserId,
    businessId: params.product.businessId,
    actorName: params.performedBy.slice(0, 120),
    actorRole: "STAFF",
    action: `STOCK_${params.movementType}`.slice(0, 80),
    entityType: "stock_movements",
    entityId: movId,
    details: `${params.product.name}: ${params.quantityDelta >= 0 ? "+" : ""}${params.quantityDelta} (${fullReason})`.slice(0, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
}

export async function completePosSale(
  db: Firestore,
  params: {
    ownerUserId: string;
    business: Business;
    branchId: string;
    lines: Array<{ product: Product; quantity: number; unitPriceMinor: number }>;
    discountMinor: number;
    customerId: string | null;
    customerName: string;
    paymentMethod: PaymentMethod;
    amountPaidMinor: number;
    dueDateMillis?: number | null;
    notes: string;
    cashierName: string;
    allowNegativeStock: boolean;
  }
): Promise<Sale> {
  if (params.lines.length === 0) throw new Error("Cart is empty.");

  let subtotal = 0;
  let totalCost = 0;
  for (const line of params.lines) {
    if (!params.allowNegativeStock && line.product.quantity < line.quantity) {
      throw new Error(
        `Insufficient stock for ${line.product.name} (${line.product.quantity} available).`
      );
    }
    subtotal += computeLineTotalMinor(line.unitPriceMinor, line.quantity);
    totalCost += computeLineTotalMinor(line.product.purchasePriceMinor, line.quantity);
  }

  const safeDiscount = Math.min(subtotal, Math.max(0, Math.round(params.discountMinor)));
  const taxable = Math.max(0, subtotal - safeDiscount);
  const taxRate = params.business.taxEnabled ? params.business.taxRatePercent : 0;
  const taxMinor = computeTaxMinor(taxable, taxRate);
  const totalMinor = taxable + taxMinor;

  const effectivePaid =
    params.paymentMethod === "CREDIT"
      ? 0
      : Math.min(totalMinor, Math.max(0, Math.round(params.amountPaidMinor)));
  const balanceDue = Math.max(0, totalMinor - effectivePaid);
  const status = balanceDue === 0 ? "COMPLETED" : effectivePaid === 0 ? "CREDIT" : "PARTIAL";

  if (balanceDue > 0 && !params.customerId) {
    throw new Error("Select a customer for credit or partial-payment sales.");
  }

  const saleId = newUuid();
  const invoiceNumber = generateInvoiceNumber("INV");
  const finalCustomerName = (params.customerName.trim() || "Walk-in Customer").slice(0, 120);
  const batch = writeBatch(db);

  batch.set(doc(db, "sales", saleId), {
    ownerUserId: params.ownerUserId,
    businessId: params.business.id,
    branchId: params.branchId,
    invoiceNumber,
    ...(params.customerId ? { customerId: params.customerId } : {}),
    customerName: finalCustomerName,
    subtotalMinor: subtotal,
    discountMinor: safeDiscount,
    taxMinor,
    totalMinor,
    totalCostMinor: totalCost,
    amountPaidMinor: effectivePaid,
    balanceDueMinor: balanceDue,
    paymentMethod: params.paymentMethod,
    status,
    notes: params.notes.trim().slice(0, 500),
    cashierName: params.cashierName.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  for (const line of params.lines) {
    const lineTotal = computeLineTotalMinor(line.unitPriceMinor, line.quantity);
    const lineCost = computeLineTotalMinor(line.product.purchasePriceMinor, line.quantity);
    batch.set(doc(db, "sale_items", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.business.id,
      saleId,
      productId: line.product.id,
      productName: line.product.name.slice(0, 160),
      quantity: line.quantity,
      unitSellingPriceMinor: Math.round(line.unitPriceMinor),
      unitPurchaseCostMinor: line.product.purchasePriceMinor,
      lineTotalMinor: lineTotal,
      lineCostMinor: lineCost,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const newQty = line.product.quantity - line.quantity;
    batch.update(doc(db, "products", line.product.id), {
      quantity: newQty,
      updatedAt: serverTimestamp()
    });

    batch.set(doc(db, "stock_movements", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.business.id,
      branchId: params.branchId,
      productId: line.product.id,
      productName: line.product.name.slice(0, 160),
      movementType: "SALE",
      quantityDelta: -line.quantity,
      quantityAfter: newQty,
      unitCostMinor: line.product.purchasePriceMinor,
      reason: `Sale ${invoiceNumber}`,
      referenceId: saleId,
      performedBy: params.cashierName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    if (newQty <= line.product.minStockLevel) {
      batch.set(doc(db, "notifications", newUuid()), {
        ownerUserId: params.ownerUserId,
        businessId: params.business.id,
        type: newQty <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
        title: newQty <= 0 ? `Out of Stock: ${line.product.name}` : `Low Stock: ${line.product.name}`,
        message: `${line.product.name} remaining quantity is ${newQty} ${line.product.unit}.`,
        referenceId: line.product.id,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  }

  if (effectivePaid > 0) {
    const payMethod = params.paymentMethod === "CREDIT" ? "CASH" : params.paymentMethod;
    batch.set(doc(db, "sale_payments", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.business.id,
      saleId,
      paymentMethod: payMethod,
      amountMinor: effectivePaid,
      reference: invoiceNumber,
      receivedBy: params.cashierName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    batch.set(doc(db, "cash_transactions", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.business.id,
      branchId: params.branchId,
      direction: "INFLOW",
      sourceType: "SALE_PAYMENT",
      referenceId: saleId,
      paymentMethod: payMethod,
      amountMinor: effectivePaid,
      description: `Sale ${invoiceNumber} (${finalCustomerName})`.slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  if (balanceDue > 0 && params.customerId) {
    batch.set(doc(db, "customer_debts", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.business.id,
      customerId: params.customerId,
      customerName: finalCustomerName,
      saleId,
      invoiceNumber,
      originalAmountMinor: balanceDue,
      adjustmentsMinor: 0,
      dueDate: params.dueDateMillis ?? Date.now() + 14 * 86_400_000,
      notes: `Credit balance from ${invoiceNumber}`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  batch.set(doc(db, "audit_logs", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.business.id,
    actorName: params.cashierName.slice(0, 120),
    actorRole: "STAFF",
    action: "SALE_COMPLETED",
    entityType: "sales",
    entityId: saleId,
    details: `Invoice ${invoiceNumber} • ${formatMoney(totalMinor, params.business.currencyCode)} • ${params.paymentMethod}`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "notifications", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.business.id,
    type: "TRANSACTION_SALE",
    title: `Sale Completed: ${invoiceNumber}`,
    message: `${finalCustomerName} • ${formatMoney(totalMinor, params.business.currencyCode)} via ${params.paymentMethod} (${status})`,
    referenceId: saleId,
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();

  const now = Date.now();
  return {
    id: saleId,
    ownerUserId: params.ownerUserId,
    businessId: params.business.id,
    branchId: params.branchId,
    invoiceNumber,
    customerId: params.customerId,
    customerName: finalCustomerName,
    subtotalMinor: subtotal,
    discountMinor: safeDiscount,
    taxMinor,
    totalMinor,
    totalCostMinor: totalCost,
    amountPaidMinor: effectivePaid,
    balanceDueMinor: balanceDue,
    paymentMethod: params.paymentMethod,
    status,
    notes: params.notes.trim(),
    cashierName: params.cashierName,
    createdAt: now,
    updatedAt: now
  };
}

export async function reverseSaleRecord(
  db: Firestore,
  params: {
    sale: Sale;
    items: Array<{ productId: string; productName: string; quantity: number; unitPurchaseCostMinor: number }>;
    productsById: Map<string, Product>;
    reason: string;
    authorizedBy: string;
  }
): Promise<void> {
  if (params.sale.status === "REVERSED") throw new Error("Sale is already reversed.");
  if (!params.reason.trim()) throw new Error("Reversal reason is required.");

  const batch = writeBatch(db);
  batch.update(doc(db, "sales", params.sale.id), {
    status: "REVERSED",
    updatedAt: serverTimestamp()
  });

  for (const it of params.items) {
    const prod = params.productsById.get(it.productId);
    if (prod) {
      const nextQty = prod.quantity + it.quantity;
      batch.update(doc(db, "products", prod.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp()
      });
      batch.set(doc(db, "stock_movements", newUuid()), {
        ownerUserId: params.sale.ownerUserId,
        businessId: params.sale.businessId,
        branchId: params.sale.branchId,
        productId: prod.id,
        productName: prod.name.slice(0, 160),
        movementType: "SALE_REVERSAL",
        quantityDelta: it.quantity,
        quantityAfter: nextQty,
        unitCostMinor: it.unitPurchaseCostMinor,
        reason: `Reversal ${params.sale.invoiceNumber}: ${params.reason.trim()}`.slice(0, 300),
        referenceId: params.sale.id,
        performedBy: params.authorizedBy.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  }

  batch.set(doc(db, "returns", newUuid()), {
    ownerUserId: params.sale.ownerUserId,
    businessId: params.sale.businessId,
    saleId: params.sale.id,
    returnType: "SALE_REVERSAL",
    totalAmountMinor: params.sale.totalMinor,
    reason: params.reason.trim().slice(0, 500),
    authorizedBy: params.authorizedBy.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  if (params.sale.amountPaidMinor > 0) {
    batch.set(doc(db, "cash_transactions", newUuid()), {
      ownerUserId: params.sale.ownerUserId,
      businessId: params.sale.businessId,
      branchId: params.sale.branchId,
      direction: "OUTFLOW",
      sourceType: "REFUND",
      referenceId: params.sale.id,
      paymentMethod: "CASH",
      amountMinor: params.sale.amountPaidMinor,
      description: `Refund for reversed ${params.sale.invoiceNumber}`.slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  batch.set(doc(db, "audit_logs", newUuid()), {
    ownerUserId: params.sale.ownerUserId,
    businessId: params.sale.businessId,
    actorName: params.authorizedBy.slice(0, 120),
    actorRole: "MANAGER",
    action: "SALE_REVERSED",
    entityType: "sales",
    entityId: params.sale.id,
    details: `Reversed ${params.sale.invoiceNumber}: ${params.reason.trim()}`.slice(0, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
}

export async function addStaffMemberRecord(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    branchId: string;
    staffName: string;
    staffEmail: string;
    staffPhone: string;
    roleCode: StaffRoleCode;
    operatorPinHash?: string;
    planCode: string;
    activeStaffCount: number;
    maxStaffAllowed?: number;
  }
): Promise<void> {
  if (!params.staffName.trim()) throw new Error("Staff name is required.");
  const fallbackMax =
    params.planCode === "FREE"
      ? 2
      : params.planCode === "STARTER"
        ? 5
        : planLimit(params.planCode);
  const maxStaff =
    typeof params.maxStaffAllowed === "number" ? params.maxStaffAllowed : fallbackMax;
  if (maxStaff > 0 && params.activeStaffCount >= maxStaff) {
    throw new Error(
      `Staff limit (${maxStaff} active members) reached on ${params.planCode} plan. Upgrade to add more staff.`
    );
  }
  await setDoc(doc(db, "business_members", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    staffName: params.staffName.trim().slice(0, 120),
    staffEmail: params.staffEmail.trim().toLowerCase().slice(0, 200),
    staffPhone: params.staffPhone.trim().slice(0, 40),
    roleCode: params.roleCode,
    branchId: params.branchId,
    ...(params.operatorPinHash ? { operatorPinHash: params.operatorPinHash.slice(0, 128) } : {}),
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

function planLimit(planCode: string): number {
  return planCode === "PROFESSIONAL" ? 20 : -1;
}

export async function updateStaffMemberRecord(
  db: Firestore,
  member: { id: string; businessId: string; userId?: string | null },
  updates: {
    staffName: string;
    staffEmail: string;
    staffPhone: string;
    roleCode: StaffRoleCode;
    branchId: string;
    operatorPinHash?: string;
    clearPin?: boolean;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    staffName: updates.staffName.trim().slice(0, 120),
    staffEmail: updates.staffEmail.trim().toLowerCase().slice(0, 200),
    staffPhone: updates.staffPhone.trim().slice(0, 40),
    roleCode: updates.roleCode,
    branchId: updates.branchId,
    updatedAt: serverTimestamp()
  };
  if (updates.clearPin) {
    payload.operatorPinHash = "";
  } else if (updates.operatorPinHash) {
    payload.operatorPinHash = updates.operatorPinHash.slice(0, 128);
  }
  await updateDoc(doc(db, "business_members", member.id), payload);

  if (member.userId) {
    const grantRef = doc(db, "staff_access", `${member.businessId}_${member.userId}`);
    await updateDoc(grantRef, {
      staffName: updates.staffName.trim().slice(0, 120),
      roleCode: updates.roleCode,
      branchId: updates.branchId,
      updatedAt: serverTimestamp()
    }).catch(() => {});
  }
}

export async function toggleStaffActiveRecord(
  db: Firestore,
  member: { id: string; businessId: string; userId?: string | null },
  active: boolean
): Promise<void> {
  await updateDoc(doc(db, "business_members", member.id), {
    active,
    updatedAt: serverTimestamp()
  });
  if (member.userId) {
    const grantRef = doc(db, "staff_access", `${member.businessId}_${member.userId}`);
    await updateDoc(grantRef, {
      active,
      updatedAt: serverTimestamp()
    }).catch(() => {});
  }
}

export async function deleteStaffMemberRecord(
  db: Firestore,
  member: { id: string; businessId: string; userId?: string | null }
): Promise<void> {
  await deleteDoc(doc(db, "business_members", member.id));
  if (member.userId) {
    const grantRef = doc(db, "staff_access", `${member.businessId}_${member.userId}`);
    await deleteDoc(grantRef).catch(() => {});
  }
}

export async function markNotificationReadRecord(
  db: Firestore,
  notificationId: string
): Promise<void> {
  await updateDoc(doc(db, "notifications", notificationId), {
    read: true,
    updatedAt: serverTimestamp()
  });
}

export async function submitSupportTicketRecord(
  db: Firestore,
  params: {
    userId: string;
    businessId?: string | null;
    userEmail: string;
    subject: string;
    message: string;
    priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  }
): Promise<void> {
  if (params.subject.trim().length < 2) throw new Error("Subject must be at least 2 characters.");
  if (params.message.trim().length < 2) throw new Error("Message must be at least 2 characters.");
  await setDoc(doc(db, "support_tickets", newUuid()), {
    userId: params.userId,
    ...(params.businessId ? { businessId: params.businessId } : {}),
    userEmail: params.userEmail.trim().slice(0, 200),
    subject: params.subject.trim().slice(0, 160),
    message: params.message.trim().slice(0, 2000),
    priority: params.priority,
    status: "OPEN",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function initiateSubscriptionPaymentRecord(
  db: Firestore,
  params: {
    userId: string;
    planCode: string;
    billingCycle: BillingCycle;
    amountMinor: number;
    provider: "PAYVESSEL" | "MANUAL";
    reference: string;
    trackingReference?: string;
    virtualAccountNumber?: string;
    virtualBankName?: string;
    virtualAccountName?: string;
    accountExpiresAt?: string;
  }
): Promise<void> {
  await setDoc(doc(db, "subscription_payments", newUuid()), {
    userId: params.userId,
    subscriptionId: params.userId,
    planCode: params.planCode,
    billingCycle: params.billingCycle,
    amountMinor: Math.max(0, Math.round(params.amountMinor)),
    provider: params.provider,
    reference: params.reference.slice(0, 120),
    ...(params.trackingReference ? { trackingReference: params.trackingReference.slice(0, 140) } : {}),
    ...(params.virtualAccountNumber ? { virtualAccountNumber: params.virtualAccountNumber.slice(0, 40) } : {}),
    ...(params.virtualBankName ? { virtualBankName: params.virtualBankName.slice(0, 120) } : {}),
    ...(params.virtualAccountName ? { virtualAccountName: params.virtualAccountName.slice(0, 140) } : {}),
    ...(params.accountExpiresAt ? { accountExpiresAt: params.accountExpiresAt.slice(0, 60) } : {}),
    verificationStatus: "PENDING_WEBHOOK",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}
