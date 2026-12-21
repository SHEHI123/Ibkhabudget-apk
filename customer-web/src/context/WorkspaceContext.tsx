"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { User, onAuthStateChanged, signOut } from "firebase/auth";
import {
  DocumentData,
  Firestore,
  QueryDocumentSnapshot,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  where
} from "firebase/firestore";
import {
  consumeGoogleRedirectResult,
  friendlyFirebaseError,
  getFirebaseClient,
  hashPinSha256
} from "@/lib/firebase";
import {
  EffectiveEntitlements,
  isUnlimitedQuota,
  resolveEffectiveEntitlements
} from "@/lib/entitlements";
import {
  DEFAULT_PLANS,
  mapAnnouncement,
  mapAuditLog,
  mapBranch,
  mapBranchTransfer,
  mapBusiness,
  mapBusinessMember,
  mapBusinessSettings,
  mapCashShift,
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
  mapQuote,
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
import { AppPermission, hasRolePermission } from "@/lib/rbac";
import {
  AdminAnnouncement,
  AuditLog,
  Branch,
  BranchTransfer,
  Business,
  BusinessMember,
  BusinessSettings,
  CashShift,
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
  QuoteRecord,
  ReturnRecord,
  Sale,
  SaleItem,
  SalePayment,
  StaffAccessGrant,
  StaffRoleCode,
  StockMovement,
  Subscription,
  SubscriptionPayment,
  SubscriptionPlan,
  Supplier,
  SupplierPayment,
  SupportTicket,
  UserProfile
} from "@/lib/types";
import {
  claimStaffInvitesAndLoadGrants,
  upsertUserAndEnsureFreeSubscription
} from "@/lib/workspace-service";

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
  businessesLoaded: boolean;
  syncing: boolean;
  isOnline: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  businesses: Business[];
  staffGrants: StaffAccessGrant[];
  activeBusiness: Business | null;
  tenantOwnerId: string;
  isBusinessOwner: boolean;
  currentRoleCode: StaffRoleCode;
  activeOperator: BusinessMember | null;
  activeOperatorName: string;
  hasPermission: (permission: AppPermission) => boolean;
  switchOperator: (member: BusinessMember | null, pin?: string) => Promise<boolean>;
  refreshStaffClaims: () => Promise<number>;
  activeBranchId: string;
  branchFilterMode: "ACTIVE" | "ALL";
  setBranchFilterMode: (mode: "ACTIVE" | "ALL") => void;
  setActiveBusinessId: (businessId: string) => void;
  addOwnedBusiness: (business: Business) => void;
  setActiveBranchId: (branchId: string) => void;
  branches: Branch[];
  businessSettings: BusinessSettings | null;
  members: BusinessMember[];
  categories: Category[];
  expenseCategories: ExpenseCategory[];
  products: Product[];
  stockMovements: StockMovement[];
  branchTransfers: BranchTransfer[];
  sales: Sale[];
  saleItems: SaleItem[];
  salePayments: SalePayment[];
  quotes: QuoteRecord[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  suppliers: Supplier[];
  supplierPayments: SupplierPayment[];
  customers: Customer[];
  customerDebts: CustomerDebt[];
  debtPayments: DebtPayment[];
  expenses: Expense[];
  cashTransactions: CashTransaction[];
  cashShifts: CashShift[];
  returns: ReturnRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLog[];
  subscriptionPlans: SubscriptionPlan[];
  activeSubscription: Subscription | null;
  entitlements: EffectiveEntitlements;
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
const PREF_BIZ_CACHE_PREFIX = "ibkha_web_biz_cache_";
const PREF_BRANCH_KEY = "ibkha_web_active_branch";
const PREF_OPERATOR_KEY = "ibkha_web_active_operator";
const PREF_LANG_KEY = "ibkha_web_lang";
const PREF_THEME_KEY = "ibkha_web_theme";
const PREF_EXPORT_KEY = "ibkha_web_export_quota";

function readCachedBusinesses(uid: string): { owned: Business[]; staff: Business[] } | null {
  if (typeof window === "undefined" || !uid) return null;
  try {
    const raw = window.localStorage.getItem(`${PREF_BIZ_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { owned?: Business[]; staff?: Business[] };
    const owned = Array.isArray(parsed.owned) ? parsed.owned : [];
    const staff = Array.isArray(parsed.staff) ? parsed.staff : [];
    if (owned.length === 0 && staff.length === 0) return null;
    return { owned, staff };
  } catch {
    return null;
  }
}

function writeCachedBusinesses(uid: string, owned: Business[], staff: Business[]): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    const sanitize = (list: Business[]) =>
      list.slice(0, 10).map((b) => ({
        ...b,
        logoUri: b.logoUri && b.logoUri.length > 40_000 ? null : b.logoUri
      }));
    if (owned.length === 0 && staff.length === 0) {
      window.localStorage.removeItem(`${PREF_BIZ_CACHE_PREFIX}${uid}`);
      return;
    }
    window.localStorage.setItem(
      `${PREF_BIZ_CACHE_PREFIX}${uid}`,
      JSON.stringify({ owned: sanitize(owned), staff: sanitize(staff) })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearCachedBusinesses(uid?: string): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    window.localStorage.removeItem(`${PREF_BIZ_CACHE_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function mapBusinessDocData(id: string, d: DocumentData): Business {
  return {
    id,
    ownerUserId: String(d.ownerUserId ?? ""),
    name: String(d.name ?? "Business"),
    category: String(d.category ?? "General"),
    logoUri: typeof d.logoUri === "string" && d.logoUri.trim() ? d.logoUri : null,
    ownerName: String(d.ownerName ?? "Owner"),
    phone: String(d.phone ?? ""),
    email: String(d.email ?? ""),
    address: String(d.address ?? ""),
    country: String(d.country ?? "Nigeria"),
    currencyCode: String(d.currencyCode ?? "NGN"),
    openingDate: typeof d.openingDate === "number" ? d.openingDate : Date.now(),
    taxRatePercent: typeof d.taxRatePercent === "number" ? d.taxRatePercent : 0,
    taxEnabled: Boolean(d.taxEnabled ?? false),
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [configured, setConfigured] = useState(true);
  const [db, setDb] = useState<Firestore | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [ownedLoaded, setOwnedLoaded] = useState(false);
  const [grantsLoaded, setGrantsLoaded] = useState(false);
  const [staffClaimsDone, setStaffClaimsDone] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const authEpochRef = React.useRef(0);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [ownedBusinesses, setOwnedBusinesses] = useState<Business[]>([]);
  const [staffGrants, setStaffGrants] = useState<StaffAccessGrant[]>([]);
  const [staffBusinesses, setStaffBusinesses] = useState<Business[]>([]);
  const [activeBusinessId, setActiveBusinessIdState] = useState<string>("");
  const [activeBranchId, setActiveBranchIdState] = useState<string>("");
  const [branchFilterModeState, setBranchFilterModeState] = useState<"ACTIVE" | "ALL">("ACTIVE");
  const [activeOperatorId, setActiveOperatorIdState] = useState<string>("");

  const [branches, setBranches] = useState<Branch[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [branchTransfers, setBranchTransfers] = useState<BranchTransfer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [salePayments, setSalePayments] = useState<SalePayment[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerDebts, setCustomerDebts] = useState<CustomerDebt[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [cashShifts, setCashShifts] = useState<CashShift[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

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
    const savedOp = localStorage.getItem(PREF_OPERATOR_KEY) ?? "";
    const savedLang = (localStorage.getItem(PREF_LANG_KEY) as LangCode) || "en";
    const savedTheme = (localStorage.getItem(PREF_THEME_KEY) as ThemeMode) || "system";
    if (savedBiz) setActiveBusinessIdState(savedBiz);
    if (savedBranch) setActiveBranchIdState(savedBranch);
    if (savedOp) setActiveOperatorIdState(savedOp);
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
    setActiveOperatorIdState("");
    if (typeof window !== "undefined") {
      localStorage.setItem(PREF_BIZ_KEY, businessId);
      localStorage.removeItem(PREF_OPERATOR_KEY);
    }
  }, []);

  const addOwnedBusiness = useCallback((business: Business) => {
    setOwnedBusinesses((prev) => {
      if (prev.some((b) => b.id === business.id)) return prev;
      return [business, ...prev];
    });
    setOwnedLoaded(true);
    setActiveBusinessIdState(business.id);
    setActiveOperatorIdState("");
    if (typeof window !== "undefined") {
      localStorage.setItem(PREF_BIZ_KEY, business.id);
      localStorage.removeItem(PREF_OPERATOR_KEY);
    }
  }, []);

  const setActiveBranchId = useCallback((branchId: string) => {
    setActiveBranchIdState(branchId);
    if (typeof window !== "undefined") localStorage.setItem(PREF_BRANCH_KEY, branchId);
  }, []);

  // Initialize Firebase Auth listener (non-blocking so slow networks never stall UI)
  useEffect(() => {
    const client = getFirebaseClient();
    setConfigured(client.configured);
    setDb(client.db);

    if (!client.configured || !client.auth || !client.db) {
      setAuthLoading(false);
      setOwnedLoaded(true);
      setGrantsLoaded(true);
      setStaffClaimsDone(true);
      return;
    }

    const activeDb = client.db;
    void consumeGoogleRedirectResult(client.auth).then((redirectError) => {
      if (redirectError) {
        notify(redirectError, "error");
      }
    });
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    const clearSafetyTimer = () => {
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    const unsub = onAuthStateChanged(client.auth, (user) => {
      clearSafetyTimer();
      const epoch = ++authEpochRef.current;
      setFirebaseUser(user);
      setAuthLoading(false);

      if (user) {
        const cached = readCachedBusinesses(user.uid);
        setOwnedBusinesses(cached?.owned ?? []);
        setStaffGrants([]);
        setStaffBusinesses(cached?.staff ?? []);
        setUserProfile(null);
        setActiveSubscription(null);
        setOwnedLoaded(Boolean(cached && cached.owned.length > 0));
        setGrantsLoaded(Boolean(cached && cached.staff.length > 0));
        // Unverified email accounts cannot claim staff invites yet — don't stall redirect on them
        setStaffClaimsDone(!user.emailVerified);
        setSyncing(true);

        // Safety timeout so slow networks never trap users on a loading screen
        safetyTimer = setTimeout(() => {
          if (authEpochRef.current !== epoch) return;
          setOwnedLoaded(true);
          setGrantsLoaded(true);
          setStaffClaimsDone(true);
        }, 2500);

        Promise.all([
          upsertUserAndEnsureFreeSubscription(activeDb, user).catch((err) => {
            if (authEpochRef.current === epoch) {
              notify(friendlyFirebaseError(err), "error");
            }
          }),
          user.emailVerified
            ? claimStaffInvitesAndLoadGrants(activeDb, user)
                .then(({ claimedCount, grants, businesses: claimedBiz }) => {
                  if (authEpochRef.current !== epoch) return;
                  if (grants.length > 0) {
                    setStaffGrants((prev) => {
                      const byId = new Map<string, StaffAccessGrant>();
                      for (const g of prev) byId.set(g.id, g);
                      for (const g of grants) byId.set(g.id, g);
                      return Array.from(byId.values());
                    });
                  }
                  if (claimedBiz.length > 0) {
                    setStaffBusinesses((prev) => {
                      const byId = new Map<string, Business>();
                      for (const b of prev) byId.set(b.id, b);
                      for (const b of claimedBiz) byId.set(b.id, b);
                      return Array.from(byId.values());
                    });
                  }
                  if (claimedCount > 0) {
                    notify(
                      `Invitation accepted! Joined ${claimedCount} team workspace(s).`,
                      "success"
                    );
                  }
                })
                .catch(() => {})
                .finally(() => {
                  if (authEpochRef.current === epoch) {
                    setStaffClaimsDone(true);
                  }
                })
            : Promise.resolve()
        ]).finally(() => {
          if (authEpochRef.current === epoch) {
            clearSafetyTimer();
            setSyncing(false);
          }
        });
      } else {
        setUserProfile(null);
        setOwnedBusinesses([]);
        setStaffGrants([]);
        setStaffBusinesses([]);
        setActiveSubscription(null);
        setOwnedLoaded(true);
        setGrantsLoaded(true);
        setStaffClaimsDone(true);
      }
    });

    return () => {
      clearSafetyTimer();
      unsub();
    };
  }, [notify]);

  // Listen for user's profile, owned businesses, staff_access grants, plans, billing & support
  useEffect(() => {
    if (!db || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, "users", uid),
        (snap) => {
          if (snap.exists()) {
            setUserProfile(mapUserProfile(snap.id, snap.data()));
          }
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "businesses"), where("ownerUserId", "==", uid)),
        (snap) => {
          const list = snap.docs.map(mapBusiness);
          list.sort((a, b) => b.createdAt - a.createdAt);
          setOwnedBusinesses(list);
          setOwnedLoaded(true);
        },
        () => {
          setOwnedLoaded(true);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, "staff_access"),
          where("staffUid", "==", uid),
          where("active", "==", true)
        ),
        async (snap) => {
          const grants: StaffAccessGrant[] = snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              businessId: String(x.businessId ?? ""),
              ownerUserId: String(x.ownerUserId ?? ""),
              staffUid: String(x.staffUid ?? uid),
              staffEmail: String(x.staffEmail ?? ""),
              staffName: String(x.staffName ?? ""),
              memberId: String(x.memberId ?? ""),
              roleCode: (String(x.roleCode ?? "CASHIER") as StaffRoleCode),
              branchId: typeof x.branchId === "string" && x.branchId ? x.branchId : null,
              active: Boolean(x.active),
              createdAt: Date.now(),
              updatedAt: Date.now()
            };
          });
          setStaffGrants(grants);

          const bizDocs = await Promise.all(
            grants.map(async (g) => {
              if (!g.businessId) return null;
              try {
                const bSnap = await getDoc(doc(db, "businesses", g.businessId));
                return bSnap.exists() ? mapBusinessDocData(bSnap.id, bSnap.data()) : null;
              } catch {
                return null;
              }
            })
          );
          setStaffBusinesses(bizDocs.filter((b): b is Business => Boolean(b)));
          setGrantsLoaded(true);
        },
        () => {
          setGrantsLoaded(true);
        }
      )
    );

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

    // Defer secondary account collections slightly so initial bandwidth prioritizes Dashboard
    const deferredAccountTimer = window.setTimeout(() => {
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
    }, 400);

    return () => {
      window.clearTimeout(deferredAccountTimer);
      unsubs.forEach((u) => u());
    };
  }, [db, firebaseUser]);

  // Keep per-UID business cache in sync once live Firestore snapshots arrive
  useEffect(() => {
    if (!firebaseUser) return;
    if (!ownedLoaded && !grantsLoaded) return;
    writeCachedBusinesses(firebaseUser.uid, ownedBusinesses, staffBusinesses);
  }, [firebaseUser, ownedLoaded, grantsLoaded, ownedBusinesses, staffBusinesses]);

  // Combine owned businesses + granted staff businesses (owned wins on overlap)
  const businesses = useMemo(() => {
    const byId = new Map<string, Business>();
    for (const b of staffBusinesses) {
      byId.set(b.id, b);
    }
    for (const b of ownedBusinesses) {
      byId.set(b.id, b);
    }
    return Array.from(byId.values());
  }, [ownedBusinesses, staffBusinesses]);

  const activeBusiness = useMemo(() => {
    if (businesses.length === 0) return null;
    return businesses.find((b) => b.id === activeBusinessId) ?? businesses[0];
  }, [businesses, activeBusinessId]);

  useEffect(() => {
    if (activeBusiness && activeBusiness.id !== activeBusinessId) {
      setActiveBusinessIdState(activeBusiness.id);
      if (typeof window !== "undefined") {
        localStorage.setItem(PREF_BIZ_KEY, activeBusiness.id);
      }
    }
  }, [activeBusiness, activeBusinessId]);

  // Subscribe to business-scoped collections for the activeBusiness (works for BOTH owners and active staff!)
  useEffect(() => {
    if (!db || !firebaseUser || !activeBusiness?.id) {
      setBranches([]);
      setBusinessSettings(null);
      setMembers([]);
      setCategories([]);
      setExpenseCategories([]);
      setProducts([]);
      setStockMovements([]);
      setBranchTransfers([]);
      setSales([]);
      setSaleItems([]);
      setSalePayments([]);
      setQuotes([]);
      setPurchases([]);
      setPurchaseItems([]);
      setSuppliers([]);
      setSupplierPayments([]);
      setCustomers([]);
      setCustomerDebts([]);
      setDebtPayments([]);
      setExpenses([]);
      setCashTransactions([]);
      setCashShifts([]);
      setReturns([]);
      setNotifications([]);
      setAuditLogs([]);
      return;
    }

    const bid = activeBusiness.id;
    const ownerUid = activeBusiness.ownerUserId;
    const unsubs: Array<() => void> = [];

    const buildScopedQuery = (colName: string) =>
      ownerUid
        ? query(
            collection(db, colName),
            where("businessId", "==", bid),
            where("ownerUserId", "==", ownerUid)
          )
        : query(collection(db, colName), where("businessId", "==", bid));

    const watchBiz = <T,>(
      colName: string,
      mapper: (snap: QueryDocumentSnapshot) => T,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortDescField?: keyof T
    ) => {
      const q = buildScopedQuery(colName);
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
          (err) => {
            console.warn(`[IBKHABUDGET] Snapshot error for ${colName}:`, err?.message || err);
          }
        )
      );
    };

    // Stage 1 (Immediate): collections needed by the Dashboard & AppShell
    watchBiz("branches", mapBranch, setBranches);
    unsubs.push(
      onSnapshot(
        buildScopedQuery("business_settings"),
        (snap) => {
          setBusinessSettings(snap.docs[0] ? mapBusinessSettings(snap.docs[0]) : null);
        },
        (err) => {
          console.warn(
            "[IBKHABUDGET] Snapshot error for business_settings:",
            err?.message || err
          );
        }
      )
    );
    watchBiz("products", mapProduct, setProducts, "updatedAt");
    watchBiz("sales", mapSale, setSales, "createdAt");
    watchBiz("expenses", mapExpense, setExpenses, "transactionDate");
    watchBiz("cash_transactions", mapCashTransaction, setCashTransactions, "createdAt");
    watchBiz("cash_shifts", mapCashShift, setCashShifts, "openedAt");
    watchBiz("customer_debts", mapCustomerDebt, setCustomerDebts, "createdAt");
    watchBiz("debt_payments", mapDebtPayment, setDebtPayments, "createdAt");
    watchBiz("purchases", mapPurchase, setPurchases, "createdAt");
    watchBiz("supplier_payments", mapSupplierPayment, setSupplierPayments, "createdAt");
    watchBiz("notifications", mapNotification, setNotifications, "createdAt");

    // Stage 2 (Deferred 300ms): secondary collections so 24 streams don't choke mobile Dashboard load
    const deferredTimer = window.setTimeout(() => {
      watchBiz("business_members", mapBusinessMember, setMembers);
      watchBiz("categories", mapCategory, setCategories);
      watchBiz("expense_categories", mapExpenseCategory, setExpenseCategories);
      watchBiz("stock_movements", mapStockMovement, setStockMovements, "createdAt");
      watchBiz("branch_transfers", mapBranchTransfer, setBranchTransfers, "createdAt");
      watchBiz("sale_items", mapSaleItem, setSaleItems);
      watchBiz("sale_payments", mapSalePayment, setSalePayments);
      watchBiz("quotes", mapQuote, setQuotes, "createdAt");
      watchBiz("purchase_items", mapPurchaseItem, setPurchaseItems);
      watchBiz("suppliers", mapSupplier, setSuppliers);
      watchBiz("customers", mapCustomer, setCustomers);
      watchBiz("returns", mapReturn, setReturns, "createdAt");
      watchBiz("audit_logs", mapAuditLog, setAuditLogs, "createdAt");
    }, 300);

    return () => {
      window.clearTimeout(deferredTimer);
      unsubs.forEach((u) => u());
    };
  }, [db, firebaseUser, activeBusiness?.id, activeBusiness?.ownerUserId]);

  // Keep activeBranch valid for the active business & staff branch assignment
  const activeGrant = useMemo(
    () =>
      activeBusiness
        ? staffGrants.find((g) => g.businessId === activeBusiness.id && g.active) ?? null
        : null,
    [activeBusiness, staffGrants]
  );

  const isBusinessOwner = Boolean(
    activeBusiness && firebaseUser && activeBusiness.ownerUserId === firebaseUser.uid
  );

  const activeOperator = useMemo(() => {
    if (!isBusinessOwner || !activeOperatorId) return null;
    return members.find((m) => m.id === activeOperatorId && m.active) ?? null;
  }, [isBusinessOwner, activeOperatorId, members]);

  const currentRoleCode: StaffRoleCode = useMemo(() => {
    if (!activeBusiness) return "OWNER";
    if (isBusinessOwner) {
      return activeOperator?.roleCode ?? "OWNER";
    }
    return activeGrant?.roleCode ?? "CASHIER";
  }, [activeBusiness, isBusinessOwner, activeOperator, activeGrant]);

  const activeOperatorName = useMemo(() => {
    if (isBusinessOwner && activeOperator) return activeOperator.staffName;
    if (!isBusinessOwner && activeGrant) {
      return (
        activeGrant.staffName ||
        userProfile?.fullName ||
        firebaseUser?.displayName ||
        "Staff"
      );
    }
    return userProfile?.fullName || firebaseUser?.displayName || activeBusiness?.ownerName || "Owner";
  }, [isBusinessOwner, activeOperator, activeGrant, userProfile, firebaseUser, activeBusiness]);

  const hasPermission = useCallback(
    (permission: AppPermission) => hasRolePermission(currentRoleCode, permission),
    [currentRoleCode]
  );

  const switchOperator = useCallback(
    async (member: BusinessMember | null, pin?: string): Promise<boolean> => {
      if (!member) {
        setActiveOperatorIdState("");
        if (typeof window !== "undefined") localStorage.removeItem(PREF_OPERATOR_KEY);
        notify("Returned to Business Owner mode.", "info");
        return true;
      }
      if (!member.active) {
        notify("This staff member is inactive.", "error");
        return false;
      }
      if (member.operatorPinHash) {
        const enteredHash = await hashPinSha256(pin ?? "");
        if (!enteredHash || enteredHash !== member.operatorPinHash) {
          notify("Invalid Operator PIN.", "error");
          return false;
        }
      }
      setActiveOperatorIdState(member.id);
      if (typeof window !== "undefined") localStorage.setItem(PREF_OPERATOR_KEY, member.id);
      if (member.branchId) setActiveBranchId(member.branchId);
      notify(`Switched shift to ${member.staffName} (${member.roleCode}).`, "success");
      return true;
    },
    [notify, setActiveBranchId]
  );

  const refreshStaffClaims = useCallback(async (): Promise<number> => {
    if (!db || !firebaseUser) return 0;
    const { claimedCount, grants, businesses: claimedBiz } =
      await claimStaffInvitesAndLoadGrants(db, firebaseUser);
    if (grants.length > 0) {
      setStaffGrants((prev) => {
        const byId = new Map<string, StaffAccessGrant>();
        for (const g of prev) byId.set(g.id, g);
        for (const g of grants) byId.set(g.id, g);
        return Array.from(byId.values());
      });
    }
    if (claimedBiz.length > 0) {
      setStaffBusinesses((prev) => {
        const byId = new Map<string, Business>();
        for (const b of prev) byId.set(b.id, b);
        for (const b of claimedBiz) byId.set(b.id, b);
        return Array.from(byId.values());
      });
    }
    if (claimedCount > 0) {
      notify(`Invitation accepted! Joined ${claimedCount} business workspace(s).`, "success");
    }
    return claimedCount > 0 ? claimedCount : claimedBiz.length;
  }, [db, firebaseUser, notify]);

  useEffect(() => {
    if (branches.length === 0) return;
    if (!branches.some((b) => b.id === activeBranchId)) {
      const def = (activeGrant?.branchId && branches.find((b) => b.id === activeGrant.branchId)) || (branches.find((b) => b.defaultBranch) ?? branches[0]);
      if (def) setActiveBranchId(def.id);
    }
  }, [branches, activeBranchId, activeGrant, setActiveBranchId]);

  const entitlements = useMemo(
    () => resolveEffectiveEntitlements(activeSubscription, subscriptionPlans),
    [activeSubscription, subscriptionPlans]
  );

  const branchFilterMode: "ACTIVE" | "ALL" =
    entitlements.capabilities.featureBranchTransfers && branches.length > 1
      ? branchFilterModeState
      : "ACTIVE";

  const setBranchFilterMode = useCallback(
    (mode: "ACTIVE" | "ALL") => {
      if (mode === "ALL" && !entitlements.capabilities.featureBranchTransfers) {
        notify("All-Branches consolidated filter requires Business Plus plan.", "info");
        return;
      }
      setBranchFilterModeState(mode);
    },
    [entitlements.capabilities.featureBranchTransfers, notify]
  );

  const rawExportLimit = entitlements.limits.monthlyExportLimit;
  const monthlyExportLimit = isUnlimitedQuota(rawExportLimit)
    ? Number.MAX_SAFE_INTEGER
    : rawExportLimit;

  const consumeExportQuota = useCallback(() => {
    if (!isUnlimitedQuota(rawExportLimit) && monthlyExportCount >= rawExportLimit) {
      const reason = entitlements.downgradedToFree
        ? `Your paid subscription has expired so your workspace is limited to ${rawExportLimit} PDF/Excel exports/month. Renew in Plans & Billing for unlimited exports.`
        : `Your ${entitlements.effectivePlanCode} plan allows up to ${rawExportLimit} PDF/Excel exports per month. Upgrade your plan in Plans & Billing for more exports.`;
      notify(reason, "error");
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
  }, [rawExportLimit, monthlyExportCount, entitlements, notify]);

  const logout = useCallback(async () => {
    const client = getFirebaseClient();
    clearCachedBusinesses(client.auth?.currentUser?.uid);
    if (typeof window !== "undefined") localStorage.removeItem(PREF_OPERATOR_KEY);
    setActiveOperatorIdState("");
    if (client.auth) {
      await signOut(client.auth);
    }
  }, []);

  const tenantOwnerId = activeBusiness?.ownerUserId || firebaseUser?.uid || "";

  const businessesLoaded =
    businesses.length > 0 || (ownedLoaded && grantsLoaded && staffClaimsDone);
  const resolvedBranchId = activeBranchId || branches[0]?.id || "";

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      configured,
      db,
      authLoading,
      businessesLoaded,
      syncing,
      isOnline,
      firebaseUser,
      userProfile,
      businesses,
      staffGrants,
      activeBusiness,
      tenantOwnerId,
      isBusinessOwner,
      currentRoleCode,
      activeOperator,
      activeOperatorName,
      hasPermission,
      switchOperator,
      refreshStaffClaims,
      activeBranchId: resolvedBranchId,
      branchFilterMode,
      setBranchFilterMode,
      setActiveBusinessId,
      addOwnedBusiness,
      setActiveBranchId,
      branches,
      businessSettings,
      members,
      categories,
      expenseCategories,
      products,
      stockMovements,
      branchTransfers,
      sales,
      saleItems,
      salePayments,
      quotes,
      purchases,
      purchaseItems,
      suppliers,
      supplierPayments,
      customers,
      customerDebts,
      debtPayments,
      expenses,
      cashTransactions,
      cashShifts,
      returns,
      notifications,
      auditLogs,
      subscriptionPlans,
      activeSubscription,
      entitlements,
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
    }),
    [
      configured,
      db,
      authLoading,
      businessesLoaded,
      syncing,
      isOnline,
      firebaseUser,
      userProfile,
      businesses,
      staffGrants,
      activeBusiness,
      tenantOwnerId,
      isBusinessOwner,
      currentRoleCode,
      activeOperator,
      activeOperatorName,
      hasPermission,
      switchOperator,
      refreshStaffClaims,
      resolvedBranchId,
      branchFilterMode,
      setBranchFilterMode,
      setActiveBusinessId,
      addOwnedBusiness,
      setActiveBranchId,
      branches,
      businessSettings,
      members,
      categories,
      expenseCategories,
      products,
      stockMovements,
      branchTransfers,
      sales,
      saleItems,
      salePayments,
      quotes,
      purchases,
      purchaseItems,
      suppliers,
      supplierPayments,
      customers,
      customerDebts,
      debtPayments,
      expenses,
      cashTransactions,
      cashShifts,
      returns,
      notifications,
      auditLogs,
      subscriptionPlans,
      activeSubscription,
      entitlements,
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
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return ctx;
}
