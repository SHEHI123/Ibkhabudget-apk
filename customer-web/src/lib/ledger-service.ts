import {
  Firestore,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from "firebase/firestore";
import { computeLineTotalMinor, formatMoney, generateInvoiceNumber, newUuid } from "./finance";
import { Customer, CustomerDebt, Expense, Product, Supplier } from "./types";

export async function createCustomerRecord(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    fullName: string;
    phone: string;
    address: string;
    email: string;
    notes: string;
  }
): Promise<string> {
  if (!params.fullName.trim()) throw new Error("Customer name is required.");
  const id = newUuid();
  await setDoc(doc(db, "customers", id), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    fullName: params.fullName.trim().slice(0, 120),
    phone: params.phone.trim().slice(0, 40),
    address: params.address.trim().slice(0, 300),
    email: params.email.trim().slice(0, 200),
    notes: params.notes.trim().slice(0, 500),
    registeredAt: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return id;
}

export async function updateCustomerRecord(
  db: Firestore,
  customer: Customer,
  updates: { fullName: string; phone: string; address: string; email: string; notes: string }
): Promise<void> {
  await updateDoc(doc(db, "customers", customer.id), {
    fullName: (updates.fullName.trim() || customer.fullName).slice(0, 120),
    phone: updates.phone.trim().slice(0, 40),
    address: updates.address.trim().slice(0, 300),
    email: updates.email.trim().slice(0, 200),
    notes: updates.notes.trim().slice(0, 500),
    updatedAt: serverTimestamp()
  });
}

export async function recordCustomerDebtPayment(
  db: Firestore,
  params: {
    debt: CustomerDebt;
    alreadyPaidMinor: number;
    amountMinor: number;
    paymentMethod: string;
    notes: string;
    recordedBy: string;
    currencyCode: string;
    branchId: string;
  }
): Promise<void> {
  const remaining = Math.max(
    0,
    params.debt.originalAmountMinor - params.debt.adjustmentsMinor - params.alreadyPaidMinor
  );
  if (params.amountMinor <= 0) throw new Error("Payment amount must be greater than zero.");
  if (params.amountMinor > remaining) {
    throw new Error(`Amount exceeds remaining debt balance (${formatMoney(remaining, params.currencyCode)}).`);
  }

  const payId = newUuid();
  const receiptNumber = generateInvoiceNumber("DBT");
  const batch = writeBatch(db);

  batch.set(doc(db, "debt_payments", payId), {
    ownerUserId: params.debt.ownerUserId,
    businessId: params.debt.businessId,
    debtId: params.debt.id,
    customerId: params.debt.customerId,
    amountMinor: Math.round(params.amountMinor),
    paymentMethod: params.paymentMethod.slice(0, 40),
    receiptNumber,
    notes: params.notes.trim().slice(0, 500),
    recordedBy: params.recordedBy.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "cash_transactions", newUuid()), {
    ownerUserId: params.debt.ownerUserId,
    businessId: params.debt.businessId,
    branchId: params.branchId,
    direction: "INFLOW",
    sourceType: "DEBT_PAYMENT",
    referenceId: payId,
    paymentMethod: params.paymentMethod.slice(0, 40),
    amountMinor: Math.round(params.amountMinor),
    description: `Debt payment ${receiptNumber} (${params.debt.customerName})`.slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "notifications", newUuid()), {
    ownerUserId: params.debt.ownerUserId,
    businessId: params.debt.businessId,
    type: "TRANSACTION_DEBT_PAYMENT",
    title: `Debt Payment: ${receiptNumber}`,
    message: `${params.debt.customerName} paid ${formatMoney(params.amountMinor, params.currencyCode)}`,
    referenceId: payId,
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
}

export async function createSupplierRecord(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    name: string;
    contactPerson: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }
): Promise<string> {
  if (!params.name.trim()) throw new Error("Supplier name is required.");
  const id = newUuid();
  await setDoc(doc(db, "suppliers", id), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    name: params.name.trim().slice(0, 120),
    contactPerson: params.contactPerson.trim().slice(0, 120),
    phone: params.phone.trim().slice(0, 40),
    email: params.email.trim().slice(0, 200),
    address: params.address.trim().slice(0, 300),
    notes: params.notes.trim().slice(0, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return id;
}

export async function updateSupplierRecord(
  db: Firestore,
  supplier: Supplier,
  updates: { name: string; contactPerson: string; phone: string; email: string; address: string; notes: string }
): Promise<void> {
  await updateDoc(doc(db, "suppliers", supplier.id), {
    name: (updates.name.trim() || supplier.name).slice(0, 120),
    contactPerson: updates.contactPerson.trim().slice(0, 120),
    phone: updates.phone.trim().slice(0, 40),
    email: updates.email.trim().slice(0, 200),
    address: updates.address.trim().slice(0, 300),
    notes: updates.notes.trim().slice(0, 500),
    updatedAt: serverTimestamp()
  });
}

export async function createPurchaseOrder(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    branchId: string;
    supplier: Supplier | null;
    supplierName: string;
    lines: Array<{ product: Product; quantity: number; unitPurchasePriceMinor: number }>;
    amountPaidMinor: number;
    paymentMethod: string;
    notes: string;
    recordedBy: string;
    currencyCode: string;
  }
): Promise<string> {
  if (params.lines.length === 0) throw new Error("Add at least one item to purchase.");

  let subtotal = 0;
  for (const line of params.lines) {
    subtotal += computeLineTotalMinor(line.unitPurchasePriceMinor, line.quantity);
  }
  const paid = Math.min(subtotal, Math.max(0, Math.round(params.amountPaidMinor)));
  const balanceDue = Math.max(0, subtotal - paid);
  const status = balanceDue === 0 ? "CONFIRMED" : paid === 0 ? "CREDIT" : "PARTIAL";

  const purchaseId = newUuid();
  const invoiceNumber = generateInvoiceNumber("PO");
  const finalSupplierName = (params.supplier?.name || params.supplierName.trim() || "General Supplier").slice(0, 120);
  const batch = writeBatch(db);

  batch.set(doc(db, "purchases", purchaseId), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    branchId: params.branchId,
    ...(params.supplier ? { supplierId: params.supplier.id } : {}),
    supplierName: finalSupplierName,
    invoiceNumber,
    subtotalMinor: subtotal,
    discountMinor: 0,
    taxMinor: 0,
    totalMinor: subtotal,
    amountPaidMinor: paid,
    balanceDueMinor: balanceDue,
    status,
    notes: params.notes.trim().slice(0, 500),
    recordedBy: params.recordedBy.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  for (const line of params.lines) {
    const lineTotal = computeLineTotalMinor(line.unitPurchasePriceMinor, line.quantity);
    batch.set(doc(db, "purchase_items", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.businessId,
      purchaseId,
      productId: line.product.id,
      productName: line.product.name.slice(0, 160),
      quantity: line.quantity,
      unitPurchasePriceMinor: Math.round(line.unitPurchasePriceMinor),
      lineTotalMinor: lineTotal,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const newQty = line.product.quantity + line.quantity;
    batch.update(doc(db, "products", line.product.id), {
      quantity: newQty,
      purchasePriceMinor: Math.round(line.unitPurchasePriceMinor),
      updatedAt: serverTimestamp()
    });

    batch.set(doc(db, "stock_movements", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.businessId,
      branchId: params.branchId,
      productId: line.product.id,
      productName: line.product.name.slice(0, 160),
      movementType: "PURCHASE",
      quantityDelta: line.quantity,
      quantityAfter: newQty,
      unitCostMinor: Math.round(line.unitPurchasePriceMinor),
      reason: `Restock ${invoiceNumber} (${finalSupplierName})`.slice(0, 300),
      referenceId: purchaseId,
      performedBy: params.recordedBy.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  if (paid > 0) {
    if (params.supplier) {
      batch.set(doc(db, "supplier_payments", newUuid()), {
        ownerUserId: params.ownerUserId,
        businessId: params.businessId,
        supplierId: params.supplier.id,
        purchaseId,
        amountMinor: paid,
        paymentMethod: params.paymentMethod.slice(0, 40),
        reference: invoiceNumber,
        notes: params.notes.trim().slice(0, 500),
        recordedBy: params.recordedBy.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }

    batch.set(doc(db, "cash_transactions", newUuid()), {
      ownerUserId: params.ownerUserId,
      businessId: params.businessId,
      branchId: params.branchId,
      direction: "OUTFLOW",
      sourceType: "PURCHASE_PAYMENT",
      referenceId: purchaseId,
      paymentMethod: params.paymentMethod.slice(0, 40),
      amountMinor: paid,
      description: `Purchase ${invoiceNumber} (${finalSupplierName})`.slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  batch.set(doc(db, "notifications", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    type: "TRANSACTION_PURCHASE",
    title: `Purchase Recorded: ${invoiceNumber}`,
    message: `${finalSupplierName} • ${formatMoney(subtotal, params.currencyCode)} (${status})`,
    referenceId: purchaseId,
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
  return purchaseId;
}

export async function recordSupplierPaymentEntry(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    branchId: string;
    supplier: Supplier;
    amountMinor: number;
    paymentMethod: string;
    notes: string;
    recordedBy: string;
    currencyCode: string;
  }
): Promise<void> {
  if (params.amountMinor <= 0) throw new Error("Payment amount must be greater than zero.");
  const id = newUuid();
  const ref = generateInvoiceNumber("SUP");
  const batch = writeBatch(db);

  batch.set(doc(db, "supplier_payments", id), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    supplierId: params.supplier.id,
    amountMinor: Math.round(params.amountMinor),
    paymentMethod: params.paymentMethod.slice(0, 40),
    reference: ref,
    notes: params.notes.trim().slice(0, 500),
    recordedBy: params.recordedBy.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "cash_transactions", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    branchId: params.branchId,
    direction: "OUTFLOW",
    sourceType: "SUPPLIER_PAYMENT",
    referenceId: id,
    paymentMethod: params.paymentMethod.slice(0, 40),
    amountMinor: Math.round(params.amountMinor),
    description: `Supplier payment ${ref} (${params.supplier.name})`.slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "notifications", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    type: "TRANSACTION_SUPPLIER_PAYMENT",
    title: `Supplier Paid: ${ref}`,
    message: `${params.supplier.name} • ${formatMoney(params.amountMinor, params.currencyCode)}`,
    referenceId: id,
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
}

export async function createExpenseRecord(
  db: Firestore,
  params: {
    ownerUserId: string;
    businessId: string;
    branchId: string;
    title: string;
    categoryName: string;
    amountMinor: number;
    description: string;
    paymentMethod: string;
    transactionDate: number;
    recordedBy: string;
    currencyCode: string;
  }
): Promise<void> {
  if (!params.title.trim()) throw new Error("Expense title is required.");
  if (params.amountMinor <= 0) throw new Error("Amount must be greater than zero.");
  const expId = newUuid();
  const batch = writeBatch(db);

  batch.set(doc(db, "expenses", expId), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    branchId: params.branchId,
    title: params.title.trim().slice(0, 160),
    categoryName: (params.categoryName.trim() || "Other").slice(0, 120),
    amountMinor: Math.round(params.amountMinor),
    description: params.description.trim().slice(0, 500),
    paymentMethod: params.paymentMethod.slice(0, 40),
    transactionDate: Math.max(0, Math.round(params.transactionDate)),
    recordedBy: params.recordedBy.slice(0, 120),
    editHistoryJson: "[]",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "cash_transactions", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    branchId: params.branchId,
    direction: "OUTFLOW",
    sourceType: "EXPENSE",
    referenceId: expId,
    paymentMethod: params.paymentMethod.slice(0, 40),
    amountMinor: Math.round(params.amountMinor),
    description: `Expense: ${params.title.trim()}`.slice(0, 300),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  batch.set(doc(db, "notifications", newUuid()), {
    ownerUserId: params.ownerUserId,
    businessId: params.businessId,
    type: "TRANSACTION_EXPENSE",
    title: `Expense Logged: ${params.title.trim()}`,
    message: `${params.categoryName} • ${formatMoney(params.amountMinor, params.currencyCode)}`,
    referenceId: expId,
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await batch.commit();
}

export async function updateExpenseRecord(
  db: Firestore,
  expense: Expense,
  updates: {
    title: string;
    categoryName: string;
    amountMinor: number;
    description: string;
    paymentMethod: string;
    transactionDate: number;
  }
): Promise<void> {
  const prevHistory = (() => {
    try {
      return JSON.parse(expense.editHistoryJson || "[]") as Array<Record<string, unknown>>;
    } catch {
      return [];
    }
  })();
  const nextHistory: Array<Record<string, unknown>> = [
    ...prevHistory,
    { at: Date.now(), previousAmountMinor: expense.amountMinor, previousTitle: expense.title }
  ];
  let editHistoryJson = JSON.stringify(nextHistory);
  while (editHistoryJson.length > 4000 && nextHistory.length > 0) {
    nextHistory.shift();
    editHistoryJson = JSON.stringify(nextHistory);
  }
  if (editHistoryJson.length > 4000) editHistoryJson = "[]";
  await updateDoc(doc(db, "expenses", expense.id), {
    title: (updates.title.trim() || expense.title).slice(0, 160),
    categoryName: (updates.categoryName.trim() || expense.categoryName).slice(0, 120),
    amountMinor: Math.max(0, Math.round(updates.amountMinor)),
    description: updates.description.trim().slice(0, 500),
    paymentMethod: updates.paymentMethod.slice(0, 40),
    transactionDate: Math.max(0, Math.round(updates.transactionDate)),
    editHistoryJson,
    updatedAt: serverTimestamp()
  });
}

export async function deleteExpenseRecord(db: Firestore, expenseId: string): Promise<void> {
  await deleteDoc(doc(db, "expenses", expenseId));
}
