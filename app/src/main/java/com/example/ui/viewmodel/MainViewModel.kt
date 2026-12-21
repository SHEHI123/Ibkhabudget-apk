package com.example.ui.viewmodel

import android.app.Application
import android.content.Context
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.IbKhaBudgetApp
import com.example.core.auth.GoogleAuthHelper
import com.example.core.export.QuotePdfLine
import com.example.core.finance.FinanceEngine
import com.example.core.finance.FinancialSummary
import com.example.core.firebase.FirebaseErrorHandler
import com.example.core.firebase.OperationType
import com.example.core.notifications.PushNotificationManager
import com.example.core.security.AppPermission
import com.example.core.security.EffectiveEntitlements
import com.example.core.security.RolePermissionHelper
import com.example.core.security.SecurityUtils
import com.example.core.security.SubscriptionEntitlements
import com.example.data.local.AppPreferences
import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BranchTransferEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.CashShiftEntity
import com.example.data.local.entity.CashTransactionEntity
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.CustomerDebtEntity
import com.example.data.local.entity.CustomerEntity
import com.example.data.local.entity.DebtPaymentEntity
import com.example.data.local.entity.ExpenseCategoryEntity
import com.example.data.local.entity.ExpenseEntity
import com.example.data.local.entity.NotificationEntity
import com.example.data.local.entity.ProductEntity
import com.example.data.local.entity.PurchaseEntity
import com.example.data.local.entity.QuoteEntity
import com.example.data.local.entity.SaleEntity
import com.example.data.local.entity.SaleItemEntity
import com.example.data.local.entity.SalePaymentEntity
import com.example.data.local.entity.StockMovementEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import com.example.data.local.entity.UserEntity
import com.example.data.repository.BulkCsvProductRow
import com.example.data.repository.CartLineRequest
import com.example.data.repository.OperationsRepository
import com.example.data.repository.PurchaseLineRequest
import com.example.worker.SyncWorker
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Calendar

enum class DateRangeFilter(val label: String) {
    TODAY("Today"),
    YESTERDAY("Yesterday"),
    THIS_WEEK("This Week"),
    THIS_MONTH("This Month"),
    LAST_MONTH("Last Month"),
    CUSTOM("Custom Range")
}

data class CartItemUi(
    val product: ProductEntity,
    val quantity: Double,
    val useWholesalePrice: Boolean = false
) {
    val unitPriceMinor: Long
        get() = if (useWholesalePrice && product.wholesalePriceMinor > 0L) product.wholesalePriceMinor else product.sellingPriceMinor
    val lineTotalMinor: Long
        get() = FinanceEngine.computeLineTotalMinor(unitPriceMinor, quantity)
}

data class DebtWithBalance(
    val debt: CustomerDebtEntity,
    val paidMinor: Long,
    val outstandingMinor: Long,
    val isOverdue: Boolean
)

data class DashboardMetrics(
    val periodSummary: FinancialSummary = FinancialSummary(),
    val todaySummary: FinancialSummary = FinancialSummary(),
    val monthlySummary: FinancialSummary = FinancialSummary(),
    val totalProducts: Int = 0,
    val totalStockUnits: Double = 0.0,
    val lowStockCount: Int = 0,
    val outOfStockCount: Int = 0,
    val chartPoints: List<Pair<String, Long>> = emptyList()
)

sealed interface LaunchState {
    data object Loading : LaunchState
    data class Ready(
        val pinLockRequired: Boolean,
        val hasBusiness: Boolean
    ) : LaunchState
}

data class PayVesselAccountUi(
    val reference: String,
    val trackingReference: String,
    val bankName: String,
    val accountNumber: String,
    val accountName: String,
    val expireDate: String,
    val amountMinor: Long,
    val planCode: String,
    val billingCycle: String,
    val checkoutUrl: String = ""
)

data class PayVesselReturnPayload(
    val reference: String,
    val status: String,
    val planCode: String? = null,
    val billingCycle: String? = null
)

data class MultiShopBusinessRow(
    val businessId: String,
    val businessName: String,
    val currencyCode: String,
    val salesCount: Int,
    val revenueMinor: Long,
    val cogsMinor: Long,
    val expensesMinor: Long,
    val netProfitMinor: Long,
    val stockValueMinor: Long
)

@OptIn(ExperimentalCoroutinesApi::class)
class MainViewModel(
    application: Application,
    val userId: String
) : AndroidViewModel(application) {
    private val app = application as IbKhaBudgetApp
    private val prefsStore = app.container.preferencesStore
    val authRepo = app.container.authBusinessRepository
    val opsRepo = app.container.operationsRepository

    val preferences: StateFlow<AppPreferences> = prefsStore.preferencesFlow
        .stateIn(viewModelScope, SharingStarted.Eagerly, AppPreferences())

    private val _launchState = MutableStateFlow<LaunchState>(LaunchState.Loading)
    val launchState: StateFlow<LaunchState> = _launchState

    private val _isLoggingOut = MutableStateFlow(false)
    val isLoggingOut: StateFlow<Boolean> = _isLoggingOut

    private val _pinUnlocked = MutableStateFlow(false)
    val pinUnlocked: StateFlow<Boolean> = _pinUnlocked

    private val _selectedFilter = MutableStateFlow(DateRangeFilter.TODAY)
    val selectedFilter: StateFlow<DateRangeFilter> = _selectedFilter

    private val _customRange = MutableStateFlow(Pair(0L, Long.MAX_VALUE))
    val customRange: StateFlow<Pair<Long, Long>> = _customRange

    private val _cart = MutableStateFlow<List<CartItemUi>>(emptyList())
    val cart: StateFlow<List<CartItemUi>> = _cart

    private val _scannedBarcode = MutableStateFlow<String?>(null)
    val scannedBarcode: StateFlow<String?> = _scannedBarcode

    private val _uiMessage = MutableStateFlow<String?>(null)
    val uiMessage: StateFlow<String?> = _uiMessage

    private val _activeOperator = MutableStateFlow<com.example.data.local.entity.BusinessMemberEntity?>(null)
    val activeOperator: StateFlow<com.example.data.local.entity.BusinessMemberEntity?> = _activeOperator

    private val _payVesselAccount = MutableStateFlow<PayVesselAccountUi?>(null)
    val payVesselAccount: StateFlow<PayVesselAccountUi?> = _payVesselAccount

    private val _publicPaymentBaseUrl = MutableStateFlow<String?>(null)
    val publicPaymentBaseUrl: StateFlow<String?> = _publicPaymentBaseUrl

    private val _pendingPayVesselReturn = MutableStateFlow<PayVesselReturnPayload?>(null)
    val pendingPayVesselReturn: StateFlow<PayVesselReturnPayload?> = _pendingPayVesselReturn

    private val _rawBranchFilterAll = MutableStateFlow(false)
    private val activeBranchIdFlow: Flow<String?> = preferences.map { it.activeBranchId }.distinctUntilChanged()

    val currentUser: StateFlow<UserEntity?> = authRepo.observeUser(userId)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val userBusinesses: StateFlow<List<BusinessEntity>> = authRepo.observeBusinesses(userId)
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val ownedBusinessesCount: StateFlow<Int> = userBusinesses
        .map { list -> list.count { it.ownerUserId == userId } }
        .stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    val activeBusiness: StateFlow<BusinessEntity?> = preferences
        .flatMapLatest { pref ->
            val bid = pref.activeBusinessId
            if (bid == null) flowOf(null) else authRepo.observeBusiness(bid)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val activeBusinessSettings: StateFlow<BusinessSettingsEntity?> = preferences
        .flatMapLatest { pref ->
            val bid = pref.activeBusinessId
            if (bid == null) flowOf(null) else authRepo.observeSettings(bid)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val branches: StateFlow<List<BranchEntity>> = forActiveBusiness { authRepo.observeBranches(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessProducts: StateFlow<List<ProductEntity>> = forActiveBusiness { opsRepo.observeActiveProducts(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allProductsIncludingArchived: StateFlow<List<ProductEntity>> = forActiveBusiness { opsRepo.observeAllProducts(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val categories: StateFlow<List<CategoryEntity>> = forActiveBusiness { opsRepo.observeCategories(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessStockMovements: StateFlow<List<StockMovementEntity>> = forActiveBusiness { opsRepo.observeStockMovements(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessSales: StateFlow<List<SaleEntity>> = forActiveBusiness { opsRepo.observeSales(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allSaleItems: StateFlow<List<SaleItemEntity>> = forActiveBusiness { opsRepo.observeAllSaleItems(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val salePayments: StateFlow<List<SalePaymentEntity>> = forActiveBusiness { opsRepo.observeAllSalePayments(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessPurchases: StateFlow<List<PurchaseEntity>> = forActiveBusiness { opsRepo.observePurchases(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val customers: StateFlow<List<CustomerEntity>> = forActiveBusiness { opsRepo.observeCustomers(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val customerDebts: StateFlow<List<CustomerDebtEntity>> = forActiveBusiness { opsRepo.observeCustomerDebts(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val debtPayments: StateFlow<List<DebtPaymentEntity>> = forActiveBusiness { opsRepo.observeDebtPayments(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val suppliers: StateFlow<List<SupplierEntity>> = forActiveBusiness { opsRepo.observeSuppliers(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val supplierPayments: StateFlow<List<SupplierPaymentEntity>> = forActiveBusiness { opsRepo.observeSupplierPayments(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessExpenses: StateFlow<List<ExpenseEntity>> = forActiveBusiness { opsRepo.observeExpenses(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val expenseCategories: StateFlow<List<ExpenseCategoryEntity>> = forActiveBusiness { opsRepo.observeExpenseCategories(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessCashTransactions: StateFlow<List<CashTransactionEntity>> = forActiveBusiness { opsRepo.observeCashTransactions(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val branchTransfers: StateFlow<List<BranchTransferEntity>> = forActiveBusiness { opsRepo.observeBranchTransfers(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessCashShifts: StateFlow<List<CashShiftEntity>> = forActiveBusiness { opsRepo.observeCashShifts(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allBusinessQuotes: StateFlow<List<QuoteEntity>> = forActiveBusiness { opsRepo.observeQuotes(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val staffMembers: StateFlow<List<BusinessMemberEntity>> = forActiveBusiness { authRepo.observeMembers(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val currentRoleCode: StateFlow<String> = combine(
        activeBusiness,
        staffMembers,
        _activeOperator,
        currentUser
    ) { biz, members, op, user ->
        if (op != null && op.businessId == biz?.id && op.isActive) {
            op.roleCode
        } else if (biz == null || biz.ownerUserId == userId) {
            "OWNER"
        } else {
            val email = user?.email?.trim().orEmpty()
            val matched = members.firstOrNull { m ->
                m.isActive && (
                    m.userId == userId ||
                        (email.isNotBlank() && m.staffEmail.equals(email, ignoreCase = true))
                    )
            }
            matched?.roleCode ?: "CASHIER"
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, "OWNER")

    val isBusinessOwner: StateFlow<Boolean> = combine(activeBusiness, _activeOperator) { biz, op ->
        op == null && (biz == null || biz.ownerUserId == userId)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, true)

    val activeOperatorName: StateFlow<String> = combine(
        _activeOperator,
        currentUser,
        activeBusiness
    ) { op, user, biz ->
        when {
            op != null && op.businessId == biz?.id -> op.staffName
            !user?.fullName.isNullOrBlank() -> user!!.fullName
            !biz?.ownerName.isNullOrBlank() -> biz!!.ownerName
            else -> "Owner"
        }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, "Owner")

    fun hasPermission(permission: AppPermission): Boolean {
        return RolePermissionHelper.hasPermission(currentRoleCode.value, permission)
    }

    fun switchOperator(member: BusinessMemberEntity?, pin: String): Result<Unit> {
        if (member == null) {
            _activeOperator.value = null
            _uiMessage.value = "Switched back to ${currentUser.value?.fullName ?: "Primary Account"}"
            return Result.success(Unit)
        }
        if (!member.isActive) {
            return Result.failure(IllegalStateException("This staff member is currently disabled"))
        }
        if (!member.pinCodeHash.isNullOrBlank()) {
            if (!SecurityUtils.verifyOperatorPin(pin.trim(), member.pinCodeHash)) {
                return Result.failure(IllegalArgumentException("Incorrect operator PIN"))
            }
        }
        _activeOperator.value = member
        _uiMessage.value = "Shift active: ${member.staffName} (${RolePermissionHelper.roleLabel(member.roleCode)})"
        return Result.success(Unit)
    }

    fun setPayVesselAccount(account: PayVesselAccountUi?) {
        _payVesselAccount.value = account
    }

    fun handlePayVesselCallbackUri(uri: Uri?) {
        if (uri == null) return
        if (!uri.scheme.equals("ibkhabudget", ignoreCase = true) ||
            !uri.host.equals("payment-callback", ignoreCase = true)
        ) {
            return
        }
        val ref = (uri.getQueryParameter("payvessel_ref") ?: uri.getQueryParameter("reference"))?.trim()
        if (ref.isNullOrBlank()) return
        val status = uri.getQueryParameter("payvessel_status")?.trim()?.lowercase() ?: "paid"
        val planCode = uri.getQueryParameter("planCode")?.trim()?.uppercase()
        val billingCycle = uri.getQueryParameter("billingCycle")?.trim()?.uppercase()
        _pendingPayVesselReturn.value = PayVesselReturnPayload(
            reference = ref,
            status = status,
            planCode = planCode,
            billingCycle = billingCycle
        )
    }

    fun consumePayVesselReturn() {
        _pendingPayVesselReturn.value = null
    }

    fun refreshStaffClaims() {
        viewModelScope.launch {
            val firebaseUser = runCatching { Firebase.auth.currentUser }.getOrNull()
            val email = firebaseUser?.email ?: currentUser.value?.email.orEmpty()
            val res = authRepo.refreshStaffClaims(firebaseUser)
            res.onSuccess { claimed ->
                _uiMessage.value = if (claimed > 0) {
                    "Joined $claimed team workspace(s) for $email"
                } else {
                    "Checked invites for $email"
                }
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not check team invites"
            }
        }
    }

    val notifications: StateFlow<List<NotificationEntity>> = forActiveBusiness { authRepo.observeNotifications(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val unreadNotificationCount: StateFlow<Int> = preferences
        .flatMapLatest { pref ->
            val bid = pref.activeBusinessId
            if (bid == null) flowOf(0) else authRepo.observeUnreadCount(bid)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), 0)

    val auditLogs: StateFlow<List<AuditLogEntity>> = forActiveBusiness { authRepo.observeAuditLogs(it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val pendingSyncCount: StateFlow<Int> = preferences
        .flatMapLatest { pref ->
            val bid = pref.activeBusinessId
            if (bid == null) flowOf(0) else authRepo.observePendingSyncCount(bid)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), 0)

    val subscriptionPlans: StateFlow<List<SubscriptionPlanEntity>> = authRepo.observePlans()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val activeSubscription: StateFlow<SubscriptionEntity?> = authRepo.observeSubscription(userId)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val effectiveEntitlements: StateFlow<EffectiveEntitlements> = combine(
        activeSubscription,
        subscriptionPlans
    ) { sub, plans ->
        SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
    }.stateIn(
        viewModelScope,
        SharingStarted.Eagerly,
        SubscriptionEntitlements.resolveEffectiveEntitlements(null, emptyList())
    )

    val branchFilterAll: StateFlow<Boolean> = combine(
        _rawBranchFilterAll,
        effectiveEntitlements
    ) { rawAll, ent ->
        rawAll && ent.capabilities.featureBranchTransfers
    }.stateIn(viewModelScope, SharingStarted.Eagerly, false)

    private fun <T> branchScoped(
        source: StateFlow<List<T>>,
        branchIdSelector: (T) -> String?
    ): StateFlow<List<T>> = combine(
        source,
        branches,
        activeBranchIdFlow,
        branchFilterAll
    ) { list, branchList, activeBranchId, showAll ->
        val filterSingle = !showAll && branchList.size > 1 && !activeBranchId.isNullOrBlank()
        if (!filterSingle) list
        else list.filter { item ->
            val bid = branchIdSelector(item)
            bid.isNullOrBlank() || bid == activeBranchId
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val products: StateFlow<List<ProductEntity>> = branchScoped(allBusinessProducts) { it.branchId }
    val stockMovements: StateFlow<List<StockMovementEntity>> = branchScoped(allBusinessStockMovements) { it.branchId }
    val sales: StateFlow<List<SaleEntity>> = branchScoped(allBusinessSales) { it.branchId }
    val purchases: StateFlow<List<PurchaseEntity>> = branchScoped(allBusinessPurchases) { it.branchId }
    val expenses: StateFlow<List<ExpenseEntity>> = branchScoped(allBusinessExpenses) { it.branchId }
    val cashTransactions: StateFlow<List<CashTransactionEntity>> = branchScoped(allBusinessCashTransactions) { it.branchId }
    val cashShifts: StateFlow<List<CashShiftEntity>> = branchScoped(allBusinessCashShifts) { it.branchId }
    val quotes: StateFlow<List<QuoteEntity>> = branchScoped(allBusinessQuotes) { it.branchId }

    val subscriptionPayments: StateFlow<List<SubscriptionPaymentEntity>> = authRepo.observeSubscriptionPayments(userId)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val debtsWithBalances: StateFlow<List<DebtWithBalance>> = combine(customerDebts, debtPayments) { debts, payments ->
        val now = System.currentTimeMillis()
        val payByDebt = payments.groupBy { it.debtId }
        debts.map { debt ->
            val paid = payByDebt[debt.id]?.sumOf { it.amountMinor } ?: 0L
            val outstanding = (debt.originalAmountMinor - paid - debt.adjustmentsMinor).coerceAtLeast(0L)
            val overdue = outstanding > 0L && debt.dueDate != null && debt.dueDate < now
            DebtWithBalance(debt, paid, outstanding, overdue)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val dashboardMetrics: StateFlow<DashboardMetrics> = combine(
        products,
        sales,
        expenses,
        cashTransactions,
        customerDebts,
        debtPayments,
        purchases,
        supplierPayments,
        selectedFilter,
        customRange
    ) { values ->
        @Suppress("UNCHECKED_CAST")
        val prods = values[0] as List<ProductEntity>
        @Suppress("UNCHECKED_CAST")
        val allSales = values[1] as List<SaleEntity>
        @Suppress("UNCHECKED_CAST")
        val allExpenses = values[2] as List<ExpenseEntity>
        @Suppress("UNCHECKED_CAST")
        val allCash = values[3] as List<CashTransactionEntity>
        @Suppress("UNCHECKED_CAST")
        val debts = values[4] as List<CustomerDebtEntity>
        @Suppress("UNCHECKED_CAST")
        val debtPays = values[5] as List<DebtPaymentEntity>
        @Suppress("UNCHECKED_CAST")
        val allPurchases = values[6] as List<PurchaseEntity>
        @Suppress("UNCHECKED_CAST")
        val supPays = values[7] as List<SupplierPaymentEntity>
        val filter = values[8] as DateRangeFilter
        @Suppress("UNCHECKED_CAST")
        val custom = values[9] as Pair<Long, Long>

        val (startMs, endMs) = resolveBounds(filter, custom)
        val (todayStart, todayEnd) = resolveBounds(DateRangeFilter.TODAY, custom)
        val (monthStart, monthEnd) = resolveBounds(DateRangeFilter.THIS_MONTH, custom)

        val activeProds = prods.filter { !it.isArchived }
        val stockValuation = activeProds.sumOf { FinanceEngine.computeLineTotalMinor(it.purchasePriceMinor, it.quantity.coerceAtLeast(0.0)) }
        val totalStockUnits = activeProds.sumOf { it.quantity.coerceAtLeast(0.0) }
        val lowStockCount = activeProds.count { it.quantity > 0.0 && it.quantity <= it.minStockLevel }
        val outOfStockCount = activeProds.count { it.quantity <= 0.0 }

        val periodSummary = buildSummaryForRange(
            startMs, endMs, allSales, allExpenses, allCash,
            stockValuation, debts, debtPays, allPurchases, supPays
        )
        val todaySummary = buildSummaryForRange(
            todayStart, todayEnd, allSales, allExpenses, allCash,
            stockValuation, debts, debtPays, allPurchases, supPays
        )
        val monthlySummary = buildSummaryForRange(
            monthStart, monthEnd, allSales, allExpenses, allCash,
            stockValuation, debts, debtPays, allPurchases, supPays
        )

        val chart = buildLast7DaysSalesSeries(allSales)

        DashboardMetrics(
            periodSummary = periodSummary,
            todaySummary = todaySummary,
            monthlySummary = monthlySummary,
            totalProducts = prods.size,
            totalStockUnits = totalStockUnits,
            lowStockCount = lowStockCount,
            outOfStockCount = outOfStockCount,
            chartPoints = chart
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), DashboardMetrics())

    init {
        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                app.container.firestore.collection("public_site_config").document("homepage").get().let { task ->
                    com.google.android.gms.tasks.Tasks.await(task)
                }
            }.onSuccess { snap ->
                val url = snap.getString("publicPaymentBaseUrl")?.trim()?.trimEnd('/')
                if (!url.isNullOrBlank()) {
                    _publicPaymentBaseUrl.value = url
                }
            }
        }
        viewModelScope.launch {
            authRepo.seedReferenceDataIfNeeded()
            val firebaseUser = runCatching { Firebase.auth.currentUser }.getOrNull()
            val activeBizIdLocal = authRepo.ensureActiveBusinessSelected(userId)
            val hasLocalBiz = authRepo.hasBusinessesForUser(userId)
            val currentPrefs = prefsStore.preferencesFlow.first()
            val pinRequired = currentPrefs.pinLockEnabled &&
                authRepo.hasPinConfigured(userId) &&
                !_pinUnlocked.value

            if (hasLocalBiz) {
                if (activeBizIdLocal != null) {
                    withTimeoutOrNull(600L) {
                        preferences.first { it.activeBusinessId == activeBizIdLocal }
                    }
                }
                _launchState.value = LaunchState.Ready(
                    pinLockRequired = pinRequired,
                    hasBusiness = true
                )
                launch(Dispatchers.IO) {
                    if (firebaseUser != null && firebaseUser.uid == userId) {
                        var cloudWarning: String? = null
                        runCatching {
                            authRepo.syncFirebaseGoogleUser(firebaseUser) { msg ->
                                if (cloudWarning == null) cloudWarning = msg
                            }
                        }.onFailure { err ->
                            cloudWarning = err.message ?: "Firebase sync failed"
                        }
                        runCatching {
                            PushNotificationManager.registerCurrentDevice(
                                app.container.firestore,
                                userId,
                                authRepo.observeSubscription(userId).first()?.planCode
                            )
                        }
                        when (val syncOutcome = SyncWorker.runSyncPass(app)) {
                            is com.example.data.remote.SyncOutcome.Failure -> {
                                if (cloudWarning == null) cloudWarning = syncOutcome.reason
                            }
                            else -> Unit
                        }
                        if (!cloudWarning.isNullOrBlank()) {
                            _uiMessage.value = "Firebase sync notice: $cloudWarning"
                        }
                    }
                }
            } else {
                var hasBizAfterSync = false
                var newlyClaimedInvites = 0
                if (firebaseUser != null && firebaseUser.uid == userId) {
                    val fastOutcome = withTimeoutOrNull(4_000L) {
                        authRepo.resolveCloudBusinessesFast(firebaseUser)
                    }
                    fastOutcome?.onSuccess { (_, claimed) ->
                        newlyClaimedInvites = claimed
                    }
                    val activeAfter = authRepo.ensureActiveBusinessSelected(userId)
                    hasBizAfterSync = authRepo.hasBusinessesForUser(userId)
                    if (hasBizAfterSync && activeAfter != null) {
                        withTimeoutOrNull(1_500L) {
                            preferences.first { it.activeBusinessId == activeAfter }
                            userBusinesses.first { it.isNotEmpty() }
                        }
                    }
                    if (newlyClaimedInvites > 0) {
                        _uiMessage.value = "Invitation accepted! Opening your team dashboard..."
                    }
                }
                _launchState.value = LaunchState.Ready(
                    pinLockRequired = pinRequired,
                    hasBusiness = hasBizAfterSync
                )
                // Always run full cloud pull + push registration in the background
                launch(Dispatchers.IO) {
                    if (firebaseUser != null && firebaseUser.uid == userId) {
                        var cloudWarning: String? = null
                        runCatching {
                            authRepo.syncFirebaseGoogleUser(firebaseUser) { msg ->
                                if (cloudWarning == null) cloudWarning = msg
                            }
                        }.onFailure { err ->
                            cloudWarning = err.message ?: "Firebase sync failed"
                        }
                        runCatching {
                            PushNotificationManager.registerCurrentDevice(
                                app.container.firestore,
                                userId,
                                authRepo.observeSubscription(userId).first()?.planCode
                            )
                        }
                        when (val syncOutcome = SyncWorker.runSyncPass(app)) {
                            is com.example.data.remote.SyncOutcome.Failure -> {
                                if (cloudWarning == null) cloudWarning = syncOutcome.reason
                            }
                            else -> Unit
                        }
                        if (!cloudWarning.isNullOrBlank()) {
                            _uiMessage.value = "Firebase sync notice: $cloudWarning"
                        }
                    }
                }
            }
        }
        viewModelScope.launch(Dispatchers.IO) {
            authRepo.observeSubscription(userId)
                .map { it?.planCode }
                .distinctUntilChanged()
                .catch { err ->
                    if (err is CancellationException) throw err
                }
                .collect { planCode ->
                    runCatching {
                        PushNotificationManager.registerCurrentDevice(
                            firestore = app.container.firestore,
                            userId = userId,
                            planCode = planCode
                        )
                    }
                }
        }
        viewModelScope.launch {
            authRepo.observeCloudAccountState(
                userId = userId,
                activeBusinessIdProvider = { preferences.value.activeBusinessId }
            ).catch { err ->
                if (err is CancellationException) throw err
                FirebaseErrorHandler.handleFirestoreError(err, OperationType.LIST, "users/$userId")
            }.collect { state ->
                authRepo.setAccountSuspended(state.suspended)
            }
        }
        viewModelScope.launch {
            preferences.map { it.activeBusinessId }.distinctUntilChanged().collect {
                _activeOperator.value = null
                _rawBranchFilterAll.value = false
            }
        }
    }

    private fun buildSummaryForRange(
        startMs: Long,
        endMs: Long,
        allSales: List<SaleEntity>,
        allExpenses: List<ExpenseEntity>,
        allCash: List<CashTransactionEntity>,
        stockValuation: Long,
        debts: List<CustomerDebtEntity>,
        debtPays: List<DebtPaymentEntity>,
        allPurchases: List<PurchaseEntity>,
        supPays: List<SupplierPaymentEntity>
    ): FinancialSummary {
        val periodSales = allSales.filter { it.createdAt in startMs..endMs }
        val activeSales = periodSales.filter { it.status != "REVERSED" }
        val reversedSales = periodSales.filter { it.status == "REVERSED" }

        val grossSales = periodSales.sumOf { it.subtotalMinor + it.taxMinor }
        val discounts = periodSales.sumOf { it.discountMinor }
        val refunds = reversedSales.sumOf { it.totalMinor }
        val cogs = activeSales.sumOf { it.totalCostMinor }

        val opExpenses = allExpenses
            .filter { it.transactionDate in startMs..endMs }
            .sumOf { it.amountMinor }

        val periodCash = allCash.filter { it.createdAt in startMs..endMs }
        val transferIn = periodCash.filter { it.direction == "INFLOW" && it.paymentMethod == "TRANSFER" }.sumOf { it.amountMinor }
        val cardIn = periodCash.filter { it.direction == "INFLOW" && it.paymentMethod == "CARD" }.sumOf { it.amountMinor }
        val cashIn = periodCash.filter {
            it.direction == "INFLOW" && it.paymentMethod != "TRANSFER" && it.paymentMethod != "CARD"
        }.sumOf { it.amountMinor }
        val cashOut = periodCash.filter { it.direction == "OUTFLOW" }.sumOf { it.amountMinor }

        val custCharges = debts.sumOf { it.originalAmountMinor }
        val custPaid = debtPays.sumOf { it.amountMinor }
        val custAdj = debts.sumOf { it.adjustmentsMinor }

        val registeredPurchases = allPurchases.filter { it.status != "RETURNED" && !it.supplierId.isNullOrBlank() }
        val walkInSupplierUnpaid = allPurchases.filter { it.status != "RETURNED" && it.supplierId.isNullOrBlank() }.sumOf { it.balanceDueMinor }
        val supTotal = registeredPurchases.sumOf { it.totalMinor } + walkInSupplierUnpaid
        val supPaid = supPays.sumOf { it.amountMinor }

        return FinanceEngine.computeSummary(
            grossSalesMinor = grossSales,
            discountsMinor = discounts,
            refundsMinor = refunds,
            cogsMinor = cogs,
            operatingExpensesMinor = opExpenses,
            cashReceivedMinor = cashIn,
            transferReceivedMinor = transferIn,
            cardReceivedMinor = cardIn,
            cashOutflowMinor = cashOut,
            stockValuationMinor = stockValuation,
            customerCreditChargesMinor = custCharges,
            customerDebtPaymentsMinor = custPaid,
            customerAdjustmentsMinor = custAdj,
            supplierCreditPurchasesMinor = supTotal,
            supplierPaymentsMinor = supPaid,
            supplierAdjustmentsMinor = 0L
        )
    }

    private fun buildLast7DaysSalesSeries(sales: List<SaleEntity>): List<Pair<String, Long>> {
        val cal = Calendar.getInstance()
        val labels = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
        val result = mutableListOf<Pair<String, Long>>()
        for (offset in 6 downTo 0) {
            val dayCal = Calendar.getInstance().apply {
                timeInMillis = cal.timeInMillis
                add(Calendar.DAY_OF_YEAR, -offset)
            }
            val start = startOfDay(dayCal.timeInMillis)
            val end = endOfDay(dayCal.timeInMillis)
            val total = sales
                .filter { it.status != "REVERSED" && it.createdAt in start..end }
                .sumOf { it.totalMinor }
            val dayLabel = labels[(dayCal.get(Calendar.DAY_OF_WEEK) - 1).coerceIn(0, 6)]
            result.add(dayLabel to total)
        }
        return result
    }

    fun resolveBounds(filter: DateRangeFilter, custom: Pair<Long, Long>): Pair<Long, Long> {
        val now = System.currentTimeMillis()
        return when (filter) {
            DateRangeFilter.TODAY -> startOfDay(now) to endOfDay(now)
            DateRangeFilter.YESTERDAY -> {
                val y = now - 86_400_000L
                startOfDay(y) to endOfDay(y)
            }
            DateRangeFilter.THIS_WEEK -> {
                val cal = Calendar.getInstance().apply {
                    set(Calendar.DAY_OF_WEEK, firstDayOfWeek)
                }
                startOfDay(cal.timeInMillis) to endOfDay(now)
            }
            DateRangeFilter.THIS_MONTH -> {
                val cal = Calendar.getInstance().apply { set(Calendar.DAY_OF_MONTH, 1) }
                startOfDay(cal.timeInMillis) to endOfDay(now)
            }
            DateRangeFilter.LAST_MONTH -> {
                val startCal = Calendar.getInstance().apply {
                    add(Calendar.MONTH, -1)
                    set(Calendar.DAY_OF_MONTH, 1)
                }
                val endCal = Calendar.getInstance().apply {
                    set(Calendar.DAY_OF_MONTH, 1)
                    add(Calendar.DAY_OF_YEAR, -1)
                }
                startOfDay(startCal.timeInMillis) to endOfDay(endCal.timeInMillis)
            }
            DateRangeFilter.CUSTOM -> minOf(custom.first, custom.second) to maxOf(custom.first, custom.second)
        }
    }

    private fun startOfDay(ms: Long): Long {
        val c = Calendar.getInstance().apply {
            timeInMillis = ms
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return c.timeInMillis
    }

    private fun endOfDay(ms: Long): Long {
        val c = Calendar.getInstance().apply {
            timeInMillis = ms
            set(Calendar.HOUR_OF_DAY, 23)
            set(Calendar.MINUTE, 59)
            set(Calendar.SECOND, 59)
            set(Calendar.MILLISECOND, 999)
        }
        return c.timeInMillis
    }

    private fun <T> forActiveBusiness(block: (String) -> Flow<List<T>>): Flow<List<T>> =
        preferences.flatMapLatest { pref ->
            val bid = pref.activeBusinessId
            if (bid == null) flowOf(emptyList()) else block(bid)
        }

    // --- UI ACTIONS ---

    fun setDateFilter(filter: DateRangeFilter) {
        _selectedFilter.value = filter
    }

    fun setCustomDateRange(startMs: Long, endMs: Long) {
        _customRange.value = minOf(startMs, endMs) to maxOf(startMs, endMs)
        _selectedFilter.value = DateRangeFilter.CUSTOM
    }

    fun setBranchFilterAll(all: Boolean) {
        if (all && !effectiveEntitlements.value.capabilities.featureBranchTransfers) {
            _uiMessage.value = "All Branches consolidated filter requires Business Plus plan."
            return
        }
        _rawBranchFilterAll.value = all
    }

    fun switchBranch(branchId: String) {
        val bizId = activeBusiness.value?.id ?: return
        viewModelScope.launch {
            authRepo.switchBranch(bizId, branchId)
            _rawBranchFilterAll.value = false
            val branchName = branches.value.firstOrNull { it.id == branchId }?.name ?: "Branch"
            _uiMessage.value = "Switched to $branchName"
        }
    }

    fun markPinUnlocked() {
        _pinUnlocked.value = true
    }

    fun clearMessage() {
        _uiMessage.value = null
    }

    fun showMessage(msg: String) {
        _uiMessage.value = msg
    }

    fun setScannedBarcode(code: String?) {
        _scannedBarcode.value = code
    }

    fun addToCart(product: ProductEntity, useWholesale: Boolean = false) {
        val current = _cart.value.toMutableList()
        val idx = current.indexOfFirst { it.product.id == product.id }
        if (idx >= 0) {
            val existing = current[idx]
            current[idx] = existing.copy(quantity = existing.quantity + 1.0, useWholesalePrice = useWholesale)
        } else {
            current.add(CartItemUi(product = product, quantity = 1.0, useWholesalePrice = useWholesale))
        }
        _cart.value = current
    }

    fun updateCartQuantity(productId: String, newQty: Double) {
        if (newQty <= 0.0) {
            removeFromCart(productId)
            return
        }
        _cart.value = _cart.value.map {
            if (it.product.id == productId) it.copy(quantity = newQty) else it
        }
    }

    fun toggleCartWholesale(productId: String) {
        _cart.value = _cart.value.map {
            if (it.product.id == productId) it.copy(useWholesalePrice = !it.useWholesalePrice) else it
        }
    }

    fun removeFromCart(productId: String) {
        _cart.value = _cart.value.filterNot { it.product.id == productId }
    }

    fun clearCart() {
        _cart.value = emptyList()
    }

    fun addBarcodeProductToCart(barcode: String): Boolean {
        val match = products.value.firstOrNull {
            it.barcode.equals(barcode.trim(), ignoreCase = true) ||
                it.sku.equals(barcode.trim(), ignoreCase = true)
        } ?: return false
        addToCart(match)
        return true
    }

    fun completeCartSale(
        discountMinor: Long,
        customerId: String?,
        customerName: String,
        paymentMethod: String,
        amountPaidMinor: Long,
        dueDateMillis: Long?,
        notes: String,
        onSuccess: (SaleEntity) -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val branchId = preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: ""
        val cashier = activeOperatorName.value
        val lines = _cart.value.map {
            CartLineRequest(it.product.id, it.quantity, it.unitPriceMinor)
        }
        viewModelScope.launch {
            val res = opsRepo.completeSale(
                businessId = biz.id,
                branchId = branchId,
                lines = lines,
                discountMinor = discountMinor,
                taxRatePercent = if (biz.taxEnabled) biz.taxRatePercent else 0.0,
                customerId = customerId,
                customerName = customerName,
                paymentMethod = paymentMethod,
                amountPaidMinor = amountPaidMinor,
                dueDateMillis = dueDateMillis,
                notes = notes,
                cashierName = cashier
            )
            res.onSuccess { sale ->
                clearCart()
                SyncWorker.enqueueImmediateSync(app)
                onSuccess(sale)
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not complete sale"
            }
        }
    }

    fun recordPurchase(
        supplierId: String?,
        supplierName: String,
        lines: List<PurchaseLineRequest>,
        discountMinor: Long,
        taxMinor: Long,
        amountPaidMinor: Long,
        paymentMethod: String,
        notes: String,
        onDone: () -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val branchId = preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: ""
        val actor = activeOperatorName.value
        viewModelScope.launch {
            val res = opsRepo.completePurchase(
                businessId = biz.id,
                branchId = branchId,
                supplierId = supplierId,
                supplierName = supplierName,
                lines = lines,
                discountMinor = discountMinor,
                taxMinor = taxMinor,
                amountPaidMinor = amountPaidMinor,
                paymentMethod = paymentMethod,
                notes = notes,
                recordedBy = actor
            )
            res.onSuccess {
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Purchase ${it.invoiceNumber} confirmed & stock updated"
                onDone()
            }.onFailure {
                _uiMessage.value = it.message ?: "Purchase failed"
            }
        }
    }

    fun parseQuoteLines(itemsSummaryJson: String): List<QuotePdfLine> {
        return runCatching {
            Json.parseToJsonElement(itemsSummaryJson).jsonArray.mapNotNull { el ->
                val obj = el.jsonObject
                val name = obj["productName"]?.jsonPrimitive?.content ?: return@mapNotNull null
                val qty = obj["quantity"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 1.0
                val unitPrice = obj["unitSellingPriceMinor"]?.jsonPrimitive?.content?.toLongOrNull()
                    ?: obj["unitPriceMinor"]?.jsonPrimitive?.content?.toLongOrNull()
                    ?: 0L
                val lineTotal = obj["lineTotalMinor"]?.jsonPrimitive?.content?.toLongOrNull()
                    ?: FinanceEngine.computeLineTotalMinor(unitPrice, qty)
                QuotePdfLine(
                    productName = name,
                    quantity = qty,
                    unitSellingPriceMinor = unitPrice,
                    lineTotalMinor = lineTotal
                )
            }
        }.getOrElse { emptyList() }
    }

    fun bulkImportCsv(csvText: String, onDone: (Int) -> Unit) {
        val biz = activeBusiness.value ?: return
        val branchId = preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: ""
        val parsed = FinanceEngine.parseProductCsv(csvText)
        if (parsed.rows.isEmpty()) {
            _uiMessage.value = parsed.errors.firstOrNull() ?: "No valid CSV product rows found."
            return
        }
        val repoRows = parsed.rows.map { r ->
            BulkCsvProductRow(
                name = r.name,
                categoryName = r.categoryName,
                sku = r.sku,
                barcode = r.barcode,
                purchasePriceMinor = r.purchasePriceMinor,
                sellingPriceMinor = r.sellingPriceMinor,
                wholesalePriceMinor = r.wholesalePriceMinor,
                quantity = r.quantity,
                minStockLevel = r.minStockLevel,
                unit = r.unit
            )
        }
        viewModelScope.launch {
            opsRepo.bulkImportProducts(
                userId = userId,
                businessId = biz.id,
                branchId = branchId,
                rows = repoRows,
                performedBy = activeOperatorName.value
            ).onSuccess { imported ->
                SyncWorker.enqueueImmediateSync(app)
                val warn = if (parsed.errors.isNotEmpty()) " (${parsed.errors.size} skipped)" else ""
                _uiMessage.value = "Imported $imported product(s) from CSV$warn"
                onDone(imported)
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "CSV import failed"
            }
        }
    }

    fun transferStockBetweenBranches(
        fromBranchId: String,
        toBranchId: String,
        productId: String,
        quantity: Double,
        notes: String,
        onDone: () -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val fromName = branches.value.firstOrNull { it.id == fromBranchId }?.name ?: "Source Branch"
        val toName = branches.value.firstOrNull { it.id == toBranchId }?.name ?: "Destination Branch"
        viewModelScope.launch {
            opsRepo.transferStockBetweenBranches(
                userId = userId,
                businessId = biz.id,
                fromBranchId = fromBranchId,
                fromBranchName = fromName,
                toBranchId = toBranchId,
                toBranchName = toName,
                productId = productId,
                quantity = quantity,
                notes = notes,
                performedBy = activeOperatorName.value
            ).onSuccess { transfer ->
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Transferred ${transfer.quantity} x ${transfer.productName} to $toName"
                onDone()
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Transfer failed"
            }
        }
    }

    fun submitBatchStockCount(
        countsByProductId: Map<String, Double>,
        reason: String,
        onDone: (Int) -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val branchId = preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: ""
        val adjustments = countsByProductId.map { (id, qty) ->
            OperationsRepository.StockCountAdjustment(productId = id, countedQuantity = qty)
        }
        if (adjustments.isEmpty()) {
            _uiMessage.value = "Update at least one product count first."
            return
        }
        viewModelScope.launch {
            opsRepo.applyBatchStockCount(
                businessId = biz.id,
                branchId = branchId,
                adjustments = adjustments,
                reason = reason,
                performedBy = activeOperatorName.value
            ).onSuccess { updatedCount ->
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Audit count saved for $updatedCount product(s)"
                onDone(updatedCount)
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not save stock count"
            }
        }
    }

    fun openCashShift(
        openingFloatMinor: Long,
        notes: String,
        onDone: () -> Unit = {}
    ) {
        val biz = activeBusiness.value ?: return
        val branchId = preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: ""
        viewModelScope.launch {
            opsRepo.openCashShift(
                userId = userId,
                businessId = biz.id,
                branchId = branchId,
                operatorName = activeOperatorName.value,
                openingFloatMinor = openingFloatMinor,
                notes = notes
            ).onSuccess {
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Cash shift opened with float ${FinanceEngine.formatMoney(openingFloatMinor, biz.currencyCode)}"
                onDone()
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not open cash shift"
            }
        }
    }

    fun closeCashShift(
        shift: CashShiftEntity,
        countedCashMinor: Long,
        notes: String,
        onClosed: (CashShiftEntity) -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val shiftSales = allBusinessSales.value.filter {
            it.status != "REVERSED" &&
                it.createdAt >= shift.openedAt &&
                (shift.branchId.isBlank() || it.branchId.isBlank() || it.branchId == shift.branchId)
        }
        val cashSalesMinor = shiftSales.filter {
            it.paymentMethod != "TRANSFER" && it.paymentMethod != "CARD" && it.paymentMethod != "CREDIT"
        }.sumOf { it.amountPaidMinor }
        val transferTotalMinor = shiftSales.filter { it.paymentMethod == "TRANSFER" }.sumOf { it.amountPaidMinor }
        val cardTotalMinor = shiftSales.filter { it.paymentMethod == "CARD" || it.paymentMethod == "SPLIT" }.sumOf { it.amountPaidMinor }
        val cashExpensesMinor = allBusinessExpenses.value.filter {
            it.transactionDate >= shift.openedAt &&
                (shift.branchId.isBlank() || it.branchId.isBlank() || it.branchId == shift.branchId) &&
                it.paymentMethod != "TRANSFER" && it.paymentMethod != "CARD"
        }.sumOf { it.amountMinor }

        viewModelScope.launch {
            opsRepo.closeCashShift(
                businessId = biz.id,
                shiftId = shift.id,
                countedCashMinor = countedCashMinor,
                cashSalesMinor = cashSalesMinor,
                cashExpensesMinor = cashExpensesMinor,
                transferTotalMinor = transferTotalMinor,
                cardTotalMinor = cardTotalMinor,
                notes = notes,
                closedBy = activeOperatorName.value
            ).onSuccess { closed ->
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Cash shift closed & Z-Report saved"
                onClosed(closed)
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not close cash shift"
            }
        }
    }

    fun saveQuoteFromCart(
        discountMinor: Long,
        customerId: String?,
        customerName: String,
        customerPhone: String,
        validDays: Int,
        notes: String,
        onSuccess: (QuoteEntity) -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val cartSnapshot = _cart.value
        if (cartSnapshot.isEmpty()) {
            _uiMessage.value = "Add items to cart before saving a quote."
            return
        }
        val branchId = preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: ""
        val subtotalMinor = cartSnapshot.sumOf { it.lineTotalMinor }
        val safeDiscount = discountMinor.coerceIn(0L, subtotalMinor)
        val taxable = (subtotalMinor - safeDiscount).coerceAtLeast(0L)
        val taxMinor = if (biz.taxEnabled) FinanceEngine.computeTaxMinor(taxable, biz.taxRatePercent) else 0L
        val totalMinor = taxable + taxMinor
        val itemsJson = buildJsonArray {
            cartSnapshot.forEach { item ->
                add(buildJsonObject {
                    put("productId", item.product.id)
                    put("productName", item.product.name)
                    put("quantity", item.quantity)
                    put("unitSellingPriceMinor", item.unitPriceMinor)
                    put("lineTotalMinor", item.lineTotalMinor)
                })
            }
        }.toString()

        viewModelScope.launch {
            opsRepo.saveQuote(
                userId = userId,
                businessId = biz.id,
                branchId = branchId,
                customerId = customerId,
                customerName = customerName,
                customerPhone = customerPhone,
                itemsSummaryJson = itemsJson,
                subtotalMinor = subtotalMinor,
                discountMinor = safeDiscount,
                taxMinor = taxMinor,
                totalMinor = totalMinor,
                validDays = validDays,
                notes = notes,
                createdBy = activeOperatorName.value
            ).onSuccess { quote ->
                clearCart()
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Saved proforma quote #${quote.quoteNumber}"
                onSuccess(quote)
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not save quote"
            }
        }
    }

    fun convertQuoteToSale(
        quote: QuoteEntity,
        paymentMethod: String = "CASH",
        amountPaidMinor: Long = quote.totalMinor,
        onSuccess: (SaleEntity) -> Unit
    ) {
        val biz = activeBusiness.value ?: return
        val items = runCatching {
            Json.parseToJsonElement(quote.itemsSummaryJson).jsonArray.mapNotNull { el ->
                val obj = el.jsonObject
                val pid = obj["productId"]?.jsonPrimitive?.content ?: return@mapNotNull null
                val qty = obj["quantity"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: return@mapNotNull null
                val price = obj["unitSellingPriceMinor"]?.jsonPrimitive?.content?.toLongOrNull()
                    ?: obj["unitPriceMinor"]?.jsonPrimitive?.content?.toLongOrNull()
                    ?: return@mapNotNull null
                CartLineRequest(pid, qty, price)
            }
        }.getOrElse { emptyList() }
        if (items.isEmpty()) {
            _uiMessage.value = "Quote items could not be resolved for checkout."
            return
        }
        val branchId = quote.branchId.ifBlank { preferences.value.activeBranchId ?: branches.value.firstOrNull()?.id ?: "" }
        viewModelScope.launch {
            opsRepo.completeSale(
                businessId = biz.id,
                branchId = branchId,
                lines = items,
                discountMinor = quote.discountMinor,
                taxRatePercent = if (biz.taxEnabled) biz.taxRatePercent else 0.0,
                customerId = quote.customerId,
                customerName = quote.customerName,
                paymentMethod = paymentMethod,
                amountPaidMinor = amountPaidMinor,
                dueDateMillis = if (amountPaidMinor < quote.totalMinor) System.currentTimeMillis() + 7L * 86_400_000L else null,
                notes = "Converted from Quote #${quote.quoteNumber}",
                cashierName = activeOperatorName.value
            ).onSuccess { sale ->
                opsRepo.markQuoteConverted(biz.id, quote.id, sale.id)
                SyncWorker.enqueueImmediateSync(app)
                _uiMessage.value = "Quote #${quote.quoteNumber} converted to Sale #${sale.invoiceNumber}"
                onSuccess(sale)
            }.onFailure { err ->
                _uiMessage.value = err.message ?: "Could not convert quote"
            }
        }
    }

    suspend fun loadMultiShopSummary(startMs: Long, endMs: Long): List<MultiShopBusinessRow> =
        withContext(Dispatchers.IO) {
            val invDao = app.container.database.inventorySalesDao()
            val debtDao = app.container.database.debtFinanceDao()
            val owned = userBusinesses.value.filter { it.ownerUserId == userId }
            owned.map { biz ->
                val bizSales = invDao.getSalesOnce(biz.id).filter {
                    it.status != "REVERSED" && it.createdAt in startMs..endMs
                }
                val bizExpenses = debtDao.getExpensesOnce(biz.id)
                    .filter { it.transactionDate in startMs..endMs }
                    .sumOf { it.amountMinor }
                val bizProducts = invDao.getActiveProductsOnce(biz.id)
                val revenue = bizSales.sumOf { it.totalMinor }
                val cogs = bizSales.sumOf { it.totalCostMinor }
                val stockVal = bizProducts.sumOf {
                    FinanceEngine.computeLineTotalMinor(it.purchasePriceMinor, it.quantity.coerceAtLeast(0.0))
                }
                MultiShopBusinessRow(
                    businessId = biz.id,
                    businessName = biz.name,
                    currencyCode = biz.currencyCode,
                    salesCount = bizSales.size,
                    revenueMinor = revenue,
                    cogsMinor = cogs,
                    expensesMinor = bizExpenses,
                    netProfitMinor = revenue - cogs - bizExpenses,
                    stockValueMinor = stockVal
                )
            }
        }

    fun triggerManualSync() {
        viewModelScope.launch {
            when (val outcome = SyncWorker.runSyncPass(app)) {
                is com.example.data.remote.SyncOutcome.Success -> {
                    _uiMessage.value = if (outcome.syncedCount > 0) {
                        "Synced ${outcome.syncedCount} record(s) to Firebase"
                    } else {
                        "All records synced with Firebase"
                    }
                }
                is com.example.data.remote.SyncOutcome.Failure -> {
                    SyncWorker.enqueueImmediateSync(app)
                    _uiMessage.value = "Cloud sync pending: ${outcome.reason}"
                }
                com.example.data.remote.SyncOutcome.NotAuthenticatedOfflineMode -> {
                    _uiMessage.value = "Sign in to sync to Firebase"
                }
            }
        }
    }

    fun syncPushRegistration() {
        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                PushNotificationManager.registerCurrentDevice(
                    firestore = app.container.firestore,
                    userId = userId,
                    planCode = activeSubscription.value?.planCode
                )
            }
        }
    }

    fun refreshCloudBillingStatus() {
        viewModelScope.launch {
            val firebaseUser = runCatching { Firebase.auth.currentUser }.getOrNull()
            val res = authRepo.refreshCloudBillingStatus(userId, firebaseUser)
            res.onSuccess {
                _uiMessage.value = "Refreshed subscription status from Firebase"
            }.onFailure {
                _uiMessage.value = it.message ?: "Could not refresh cloud billing"
            }
        }
    }

    fun submitSupportTicket(
        subject: String,
        message: String,
        priority: String,
        onSuccess: () -> Unit
    ) {
        viewModelScope.launch {
            val email = currentUser.value?.email ?: Firebase.auth.currentUser?.email.orEmpty()
            val res = authRepo.submitSupportTicket(
                userId = userId,
                businessId = preferences.value.activeBusinessId,
                userEmail = email,
                subject = subject,
                message = message,
                priority = priority
            )
            res.onSuccess {
                _uiMessage.value = "Support ticket sent to Super Admin"
                onSuccess()
            }.onFailure {
                _uiMessage.value = it.message ?: "Could not submit ticket"
            }
        }
    }

    fun maxProductsForPlan(planCode: String? = null): Int {
        val rawLimit = if (planCode == null) {
            effectiveEntitlements.value.limits.maxProducts
        } else {
            SubscriptionEntitlements.resolvePlanQuotas(planCode, subscriptionPlans.value).second.maxProducts
        }
        return SubscriptionEntitlements.toMaxLimitOrUnlimited(rawLimit)
    }

    fun maxBusinessesForPlan(planCode: String? = null): Int {
        val rawLimit = if (planCode == null) {
            effectiveEntitlements.value.limits.maxBusinesses
        } else {
            SubscriptionEntitlements.resolvePlanQuotas(planCode, subscriptionPlans.value).second.maxBusinesses
        }
        return SubscriptionEntitlements.toMaxLimitOrUnlimited(rawLimit)
    }

    fun maxBranchesForPlan(planCode: String? = null): Int {
        val rawLimit = if (planCode == null) {
            effectiveEntitlements.value.limits.maxBranches
        } else {
            SubscriptionEntitlements.resolvePlanQuotas(planCode, subscriptionPlans.value).second.maxBranches
        }
        return SubscriptionEntitlements.toMaxLimitOrUnlimited(rawLimit)
    }

    fun maxStaffForPlan(planCode: String? = null): Int {
        val rawLimit = if (planCode == null) {
            effectiveEntitlements.value.limits.maxStaff
        } else {
            SubscriptionEntitlements.resolvePlanQuotas(planCode, subscriptionPlans.value).second.maxStaff
        }
        return SubscriptionEntitlements.toMaxLimitOrUnlimited(rawLimit)
    }

    fun monthlyExportLimitForPlan(planCode: String? = null): Int {
        val rawLimit = if (planCode == null) {
            effectiveEntitlements.value.limits.monthlyExportLimit
        } else {
            SubscriptionEntitlements.resolvePlanQuotas(planCode, subscriptionPlans.value).second.monthlyExportLimit
        }
        return SubscriptionEntitlements.toMaxLimitOrUnlimited(rawLimit)
    }

    suspend fun tryConsumeExportQuota(): Boolean {
        val ent = effectiveEntitlements.value
        val limit = SubscriptionEntitlements.toMaxLimitOrUnlimited(ent.limits.monthlyExportLimit)
        if (limit == Int.MAX_VALUE) return true
        val used = preferences.value.currentMonthExportCount()
        if (used >= limit) {
            _uiMessage.value = if (ent.downgradedToFree) {
                "Your ${ent.rawPlanCode} plan expired and reverted to Free limits ($limit monthly exports). Renew to unlock more exports."
            } else {
                "${ent.effectivePlan.name} limit ($limit monthly PDF/Excel exports) reached. Upgrade your plan for more exports."
            }
            return false
        }
        prefsStore.incrementMonthlyExportCount()
        return true
    }

    fun runWithExportQuota(block: () -> Unit) {
        viewModelScope.launch {
            if (tryConsumeExportQuota()) {
                withContext(Dispatchers.Main) { block() }
            }
        }
    }

    fun setOnboardingDone() = viewModelScope.launch { prefsStore.setOnboardingCompleted(true) }
    fun setDarkMode(mode: String) = viewModelScope.launch { prefsStore.setDarkMode(mode) }
    fun setLanguage(code: String) = viewModelScope.launch { prefsStore.setLanguage(code) }
    fun setPaymentApiBaseUrl(url: String) = viewModelScope.launch { prefsStore.setPaymentApiBaseUrl(url) }
    fun setNotificationPrefs(
        low: Boolean,
        debt: Boolean,
        sync: Boolean,
        transactions: Boolean = preferences.value.notifyTransactions
    ) = viewModelScope.launch {
        prefsStore.setNotificationPrefs(low, debt, sync, transactions)
    }

    fun logout(context: Context) {
        if (_isLoggingOut.value) return
        _isLoggingOut.value = true
        viewModelScope.launch {
            try {
                withTimeoutOrNull(8_000L) {
                    SyncWorker.runSyncPass(app)
                }
                GoogleAuthHelper.signOutWithCredentialClear(context) {
                    authRepo.logout()
                    _pinUnlocked.value = false
                    _activeOperator.value = null
                    _payVesselAccount.value = null
                    clearCart()
                }
            } finally {
                _isLoggingOut.value = false
            }
        }
    }

    class Factory(
        private val application: Application,
        private val userId: String
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return MainViewModel(application, userId) as T
        }
    }
}
