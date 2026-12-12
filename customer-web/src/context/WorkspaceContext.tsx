"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { User, onAuthStateChanged, signOut } from "firebase/auth";
import {
  Firestore,
  collection,
  doc,
  onSnapshot,
  query,
  where
} from "firebase/firestore";
import { friendlyFirebaseError, getFirebaseClient } from "@/lib/firebase";
import {
  DEFAULT_PLANS,
  mapAnnouncement,
  mapAuditLog,
  mapBranch,
  mapBusiness,
  mapBusinessMember,
  mapBusinessSettings,
  mapCashTransaction,
  mapCategory,
  mapCustomer,
  mapCustomerDebt,
  mapDebtPayment,
  mapExpense,
  mapExpenseCategory,
  mapNotification,
  mapProduct,
  mapPurchase,
  mapPurchaseItem,
  mapReturn,
  mapSale,
  mapSaleItem,
  mapSalePayment,
  mapStockMovement,
  mapSubscription,
  mapSubscriptionPayment,
  mapSubscriptionPlan,
  mapSupplier,
  mapSupplierPayment,
  mapSupportTicket,
  mapUserProfile
} from "@/lib/firestore-mappers";
import { LangCode } from "@/lib/i18n";
import {
  AdminAnnouncement,
  AuditLog,
  Branch,
  Business,
  BusinessMember,
  BusinessSettings,
  CashTransaction,
  Category,
  Customer,
  CustomerDebt,
  DebtPayment,
  Expense,
  ExpenseCategory,
  NotificationRecord,
  Product,
  Purchase,
  PurchaseItem,
  ReturnRecord,
  Sale,
  SaleItem,
  SalePayment,
  StockMovement,
  Subscription,
  SubscriptionPayment,
  SubscriptionPlan,
  Supplier,
  SupplierPayment,
  SupportTicket,
  UserProfile
} from "@/lib/types";
import { upsertUserAndEnsureFreeSubscription } from "@/lib/workspace-service";

export type ThemeMode = "system" | "light" | "dark";

export interface ToastNotice {
  id: string;
  tone: "success" | "error" | "info";
  text: string;
}

interface WorkspaceContextValue {
  configured: boolean;
  db: Firestore | null;
  authLoading: boolean;
  syncing: boolean;
  isOnline: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  businesses: Business[];
  activeBusiness: Business | null;
  activeBranchId: string;
  setActiveBusinessId: (businessId: string) => void;
  setActiveBranchId: (branchId: string) => void;
  branches: Branch[];
  businessSettings: BusinessSettings | null;
  members: BusinessMember[];
  categories: Category[];
  expenseCategories: ExpenseCategory[];
  products: Product[];
  stockMovements: StockMovement[];
  sales: Sale[];
  saleItems: SaleItem[];
  salePayments: SalePayment[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  customers: Customer[];
  customerDebts: CustomerDebt[];
  debtPayments: DebtPayment[];
  expenses: Expense[];
  cashTransactions: CashTransaction[];
  returns: ReturnRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLog[];
  subscriptionPlans: SubscriptionPlan[];
  activeSubscription: Subscription | null;
  subscriptionPayments: SubscriptionPayment[];
  supportTickets: SupportTicket[];
  announcements: AdminAnnouncement[];
  lang: LangCode;
  setLang: (lang: LangCode) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  monthlyExportCount: number;
  monthlyExportLimit: number;
  consumeExportQuota: () => boolean;
  notify: (text: string, tone?: ToastNotice["tone"]) => void;
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
  logout: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const PREF_BIZ_KEY = "ibkha_web_active_biz";
const PREF_BRANCH_KEY = "ibkha_web_active_branch";
const PREF_LANG_KEY = "ibkha_web_lang";
const PREF_THEME_KEY = "ibkha_web_theme";
const PREF_EXPORT_KEY = "ibkha_web_export_quota";

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [configured, setConfigured] = useState(true);
  const [db, setDb] = useState<Firestore | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusinessId, setActiveBusinessIdState] = useState<string>("");
  const [activeBranchId, setActiveBranchIdState] = useState<string>("");

  const [allBranches, setAllBranches] = useState<Branch[]>([]);
  const [allSettings, setAllSettings] = useState<BusinessSettings[]>([]);
  const [allMembers, setAllMembers] = useState<BusinessMember[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [allExpenseCategories, setAllExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allMovements, setAllMovements] = useState<StockMovement[]>([]);
  const [allSales, setAllSales] = useState<Sale[]>([]);
  const [allSaleItems, setAllSaleItems] = useState<SaleItem[]>([]);
  const [allSalePayments, setAllSalePayments] = useState<SalePayment[]>([]);
  const [allPurchases, setAllPurchases] = useState<Purchase[]>([]);
  const [allPurchaseItems, setAllPurchaseItems] = useState<PurchaseItem[]>([]);
  const [allSuppliers, setAllSuppliers] = useState<Supplier[]>([]);
  const [allSupplierPayments, setAllSupplierPayments] = useState<SupplierPayment[]>([]);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [allCustomerDebts, setAllCustomerDebts] = useState<CustomerDebt[]>([]);
  const [allDebtPayments, setAllDebtPayments] = useState<DebtPayment[]>([]);
  const [allExpenses, setAllExpenses] = useState<Expense[]>([]);
  const [allCashTransactions, setAllCashTransactions] = useState<CashTransaction[]>([]);
  const [allReturns, setAllReturns] = useState<ReturnRecord[]>([]);
  const [allNotifications, setAllNotifications] = useState<NotificationRecord[]>([]);
  const [allAuditLogs, setAllAuditLogs] = useState<AuditLog[]>([]);

  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [activeSubscription, setActiveSubscription] = useState<Subscription | null>(null);
  const [subscriptionPayments, setSubscriptionPayments] = useState<SubscriptionPayment[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);

  const [lang, setLangState] = useState<LangCode>("en");
  const [theme, setThemeState] = useState<ThemeMode>("system");
  const [monthlyExportCount, setMonthlyExportCount] = useState(0);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, tone: ToastNotice["tone"] = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    []
  );

  // Load saved UI preferences & online listeners
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const savedBiz = localStorage.getItem(PREF_BIZ_KEY) ?? "";
    const savedBranch = localStorage.getItem(PREF_BRANCH_KEY) ?? "";
    const savedLang = (localStorage.getItem(PREF_LANG_KEY) as LangCode) || "en";
    const savedTheme = (localStorage.getItem(PREF_THEME_KEY) as ThemeMode) || "system";
    if (savedBiz) setActiveBusinessIdState(savedBiz);
    if (savedBranch) setActiveBranchIdState(savedBranch);
    if (savedLang === "en" || savedLang === "ha") setLangState(savedLang);
    if (savedTheme === "system" || savedTheme === "light" || savedTheme === "dark") {
      setThemeState(savedTheme);
    }

    try {
      const rawQuota = localStorage.getItem(PREF_EXPORT_KEY);
      if (rawQuota) {
        const parsed = JSON.parse(rawQuota) as { month?: string; count?: number };
        if (parsed.month === currentMonthKey()) {
          setMonthlyExportCount(Number(parsed.count ?? 0));
        }
      }
    } catch {
      // ignore
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Apply theme class to document root
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const prefersDark =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = theme === "dark" || (theme === "system" && prefersDark);
    root.classList.toggle("dark", isDark);
  }, [theme]);

  const setLang = useCallback((next: LangCode) => {
    setLangState(next);
    if (typeof window !== "undefined") localStorage.setItem(PREF_LANG_KEY, next);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    if (typeof window !== "undefined") localStorage.setItem(PREF_THEME_KEY, next);
  }, []);

  const setActiveBusinessId = useCallback((businessId: string) => {
    setActiveBusinessIdState(businessId);
    if (typeof window !== "undefined") localStorage.setItem(PREF_BIZ_KEY, businessId);
  }, []);

  const setActiveBranchId = useCallback((branchId: string) => {
    setActiveBranchIdState(branchId);
    if (typeof window !== "undefined") localStorage.setItem(PREF_BRANCH_KEY, branchId);
  }, []);

  // Initialize Firebase Auth listener
  useEffect(() => {
    const client = getFirebaseClient();
    setConfigured(client.configured);
    setDb(client.db);

    if (!client.configured || !client.auth || !client.db) {
      setAuthLoading(false);
      return;
    }

    const activeDb = client.db;
    const unsub = onAuthStateChanged(client.auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setSyncing(true);
        try {
          await upsertUserAndEnsureFreeSubscription(activeDb, user);
        } catch (err) {
          notify(friendlyFirebaseError(err), "error");
        } finally {
          setSyncing(false);
        }
      } else {
        setUserProfile(null);
        setBusinesses([]);
        setActiveSubscription(null);
      }
      setAuthLoading(false);
    });

    return () => unsub();
  }, [notify]);

  // Real-time Firestore subscriptions for signed-in user
  useEffect(() => {
    if (!db || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(doc(db, "users", uid), (snap) => {
        if (snap.exists()) {
          setUserProfile(mapUserProfile(snap.id, snap.data()));
        }
      })
    );

    const watchOwner = <T,>(
      colName: string,
      mapper: (snap: import("firebase/firestore").QueryDocumentSnapshot) => T,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortDescField?: keyof T
    ) => {
      const q = query(collection(db, colName), where("ownerUserId", "==", uid));
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const list = snap.docs.map(mapper);
            if (sortDescField) {
              list.sort((a, b) => Number(b[sortDescField] ?? 0) - Number(a[sortDescField] ?? 0));
            }
            setter(list);
          },
          () => {}
        )
      );
    };

    watchOwner("businesses", mapBusiness, setBusinesses, "createdAt");
    watchOwner("branches", mapBranch, setAllBranches);
    watchOwner("business_settings", mapBusinessSettings, setAllSettings);
    watchOwner("business_members", mapBusinessMember, setAllMembers);
    watchOwner("categories", mapCategory, setAllCategories);
    watchOwner("expense_categories", mapExpenseCategory, setAllExpenseCategories);
    watchOwner("products", mapProduct, setAllProducts, "updatedAt");
    watchOwner("stock_movements", mapStockMovement, setAllMovements, "createdAt");
    watchOwner("sales", mapSale, setAllSales, "createdAt");
    watchOwner("sale_items", mapSaleItem, setAllSaleItems);
    watchOwner("sale_payments", mapSalePayment, setAllSalePayments);
    watchOwner("purchases", mapPurchase, setAllPurchases, "createdAt");
    watchOwner("purchase_items", mapPurchaseItem, setAllPurchaseItems);
    watchOwner("suppliers", mapSupplier, setAllSuppliers);
    watchOwner("supplier_payments", mapSupplierPayment, setAllSupplierPayments, "createdAt");
    watchOwner("customers", mapCustomer, setAllCustomers);
    watchOwner("customer_debts", mapCustomerDebt, setAllCustomerDebts, "createdAt");
    watchOwner("debt_payments", mapDebtPayment, setAllDebtPayments, "createdAt");
    watchOwner("expenses", mapExpense, setAllExpenses, "transactionDate");
    watchOwner("cash_transactions", mapCashTransaction, setAllCashTransactions, "createdAt");
    watchOwner("returns", mapReturn, setAllReturns, "createdAt");
    watchOwner("notifications", mapNotification, setAllNotifications, "createdAt");
    watchOwner("audit_logs", mapAuditLog, setAllAuditLogs, "createdAt");

    unsubs.push(
      onSnapshot(
        collection(db, "subscription_plans"),
        (snap) => {
          if (!snap.empty) {
            const plans = snap.docs.map(mapSubscriptionPlan);
            plans.sort((a, b) => a.monthlyPriceMinor - b.monthlyPriceMinor);
            setSubscriptionPlans(plans);
          }
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "subscriptions"), where("userId", "==", uid)),
        (snap) => {
          setActiveSubscription(snap.docs[0] ? mapSubscription(snap.docs[0], uid) : null);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "subscription_payments"), where("userId", "==", uid)),
        (snap) => {
          const list = snap.docs.map((d) => mapSubscriptionPayment(d, uid));
          list.sort((a, b) => b.createdAt - a.createdAt);
          setSubscriptionPayments(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "support_tickets"), where("userId", "==", uid)),
        (snap) => {
          const list = snap.docs.map(mapSupportTicket);
          list.sort((a, b) => b.createdAt - a.createdAt);
          setSupportTickets(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, "admin_announcements"),
        (snap) => {
          const list = snap.docs.map(mapAnnouncement);
          list.sort((a, b) => b.createdAt - a.createdAt);
          setAnnouncements(list);
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [db, firebaseUser]);

  // Keep activeBusiness & activeBranch valid
  const activeBusiness = useMemo(() => {
    if (businesses.length === 0) return null;
    return businesses.find((b) => b.id === activeBusinessId) ?? businesses[0];
  }, [businesses, activeBusinessId]);

  useEffect(() => {
    if (activeBusiness && activeBusiness.id !== activeBusinessId) {
      setActiveBusinessId(activeBusiness.id);
    }
  }, [activeBusiness, activeBusinessId, setActiveBusinessId]);

  const branches = useMemo(
    () => allBranches.filter((b) => b.businessId === activeBusiness?.id),
    [allBranches, activeBusiness?.id]
  );

  useEffect(() => {
    if (branches.length === 0) return;
    if (!branches.some((b) => b.id === activeBranchId)) {
      const def = branches.find((b) => b.defaultBranch) ?? branches[0];
      if (def) setActiveBranchId(def.id);
    }
  }, [branches, activeBranchId, setActiveBranchId]);

  const scoped = useMemo(() => {
    const bid = activeBusiness?.id;
    const byBiz = <T extends { businessId: string }>(arr: T[]) =>
      bid ? arr.filter((i) => i.businessId === bid) : [];
    return {
      businessSettings: byBiz(allSettings)[0] ?? null,
      members: byBiz(allMembers),
      categories: byBiz(allCategories),
      expenseCategories: byBiz(allExpenseCategories),
      products: byBiz(allProducts),
      stockMovements: byBiz(allMovements),
      sales: byBiz(allSales),
      saleItems: byBiz(allSaleItems),
      salePayments: byBiz(allSalePayments),
      purchases: byBiz(allPurchases),
      purchaseItems: byBiz(allPurchaseItems),
      suppliers: byBiz(allSuppliers),
      supplierPayments: byBiz(allSupplierPayments),
      customers: byBiz(allCustomers),
      customerDebts: byBiz(allCustomerDebts),
      debtPayments: byBiz(allDebtPayments),
      expenses: byBiz(allExpenses),
      cashTransactions: byBiz(allCashTransactions),
      returns: byBiz(allReturns),
      notifications: byBiz(allNotifications),
      auditLogs: byBiz(allAuditLogs)
    };
  }, [
    activeBusiness?.id,
    allSettings,
    allMembers,
    allCategories,
    allExpenseCategories,
    allProducts,
    allMovements,
    allSales,
    allSaleItems,
    allSalePayments,
    allPurchases,
    allPurchaseItems,
    allSuppliers,
    allSupplierPayments,
    allCustomers,
    allCustomerDebts,
    allDebtPayments,
    allExpenses,
    allCashTransactions,
    allReturns,
    allNotifications,
    allAuditLogs
  ]);

  const planCode = activeSubscription?.planCode ?? "FREE";
  const monthlyExportLimit = planCode === "FREE" ? 5 : Number.MAX_SAFE_INTEGER;

  const consumeExportQuota = useCallback(() => {
    if (planCode === "FREE" && monthlyExportCount >= 5) {
      notify(
        "Free plan allows up to 5 PDF/Excel exports per month. Upgrade your plan in Plans & Billing for unlimited exports.",
        "error"
      );
      return false;
    }
    const nextCount = monthlyExportCount + 1;
    setMonthlyExportCount(nextCount);
    if (typeof window !== "undefined") {
      localStorage.setItem(
        PREF_EXPORT_KEY,
        JSON.stringify({ month: currentMonthKey(), count: nextCount })
      );
    }
    return true;
  }, [planCode, monthlyExportCount, notify]);

  const logout = useCallback(async () => {
    const client = getFirebaseClient();
    if (client.auth) {
      await signOut(client.auth);
    }
  }, []);

  const value: WorkspaceContextValue = {
    configured,
    db,
    authLoading,
    syncing,
    isOnline,
    firebaseUser,
    userProfile,
    businesses,
    activeBusiness,
    activeBranchId: activeBranchId || branches[0]?.id || "",
    setActiveBusinessId,
    setActiveBranchId,
    branches,
    ...scoped,
    subscriptionPlans,
    activeSubscription,
    subscriptionPayments,
    supportTickets,
    announcements,
    lang,
    setLang,
    theme,
    setTheme,
    monthlyExportCount,
    monthlyExportLimit,
    consumeExportQuota,
    notify,
    toasts,
    dismissToast,
    logout
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return ctx;
}
