package com.example

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import kotlinx.coroutines.flow.MutableStateFlow
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.example.core.auth.GoogleAuthHelper
import com.example.core.notifications.LocalNotificationHelper
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.data.local.AppPreferences
import com.example.ui.components.IbkhaBottomNavBar
import com.example.ui.components.IbkhaNavigationRail
import com.example.ui.navigation.AppRoute
import com.example.ui.screens.AddCustomerScreen
import com.example.ui.screens.AddEditProductScreen
import com.example.ui.screens.AddExpenseScreen
import com.example.ui.screens.BarcodeScannerScreen
import com.example.ui.screens.BusinessRegisterScreen
import com.example.ui.screens.BusinessSelectScreen
import com.example.ui.screens.BusinessSettingsScreen
import com.example.ui.screens.CartCheckoutScreen
import com.example.ui.screens.CashFlowScreen
import com.example.ui.screens.CategoriesScreen
import com.example.ui.screens.CustomerDebtsScreen
import com.example.ui.screens.CustomerDetailScreen
import com.example.ui.screens.CustomerListScreen
import com.example.ui.screens.CustomerStatementScreen
import com.example.ui.screens.DashboardScreen
import com.example.ui.screens.DebtPaymentScreen
import com.example.ui.screens.DigitalReceiptScreen
import com.example.ui.screens.ExpenseDetailScreen
import com.example.ui.screens.ExpenseListScreen
import com.example.ui.screens.GoogleAuthGateScreen
import com.example.ui.screens.HelpSupportScreen
import com.example.ui.screens.LanguageSettingsScreen
import com.example.ui.screens.NotificationsScreen
import com.example.ui.screens.OnboardingScreen
import com.example.ui.screens.PaymentHistoryScreen
import com.example.ui.screens.PinLockScreen
import com.example.ui.screens.PosScreen
import com.example.ui.screens.ProductDetailScreen
import com.example.ui.screens.ProductListScreen
import com.example.ui.screens.ProfileScreen
import com.example.ui.screens.ProfitLossScreen
import com.example.ui.screens.PurchaseDetailScreen
import com.example.ui.screens.PurchasesScreen
import com.example.ui.screens.ReportsHubScreen
import com.example.ui.screens.SaleDetailScreen
import com.example.ui.screens.SalesHistoryScreen
import com.example.ui.screens.SplashScreen
import com.example.ui.screens.StaffManagementScreen
import com.example.ui.screens.StockAdjustScreen
import com.example.ui.screens.StockHistoryScreen
import com.example.ui.screens.StockValuationScreen
import com.example.ui.screens.SubscriptionCheckoutScreen
import com.example.ui.screens.SubscriptionsScreen
import com.example.ui.screens.SupplierDetailScreen
import com.example.ui.screens.SupplierListScreen
import com.example.ui.screens.SuspendedAccountScreen
import com.example.ui.screens.UserProfileEditScreen
import com.example.ui.theme.IbkhabudgetTheme
import com.example.ui.viewmodel.LaunchState
import com.example.ui.viewmodel.MainViewModel
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.auth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity() {

    private val callbackUriFlow = MutableStateFlow<Uri?>(null)

    private fun extractPayVesselCallbackUri(intent: Intent?): Uri? {
        val data = intent?.data ?: return null
        return if (data.scheme.equals("ibkhabudget", ignoreCase = true) &&
            data.host.equals("payment-callback", ignoreCase = true)
        ) {
            data
        } else {
            null
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractPayVesselCallbackUri(intent)?.let { callbackUriFlow.value = it }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        extractPayVesselCallbackUri(intent)?.let { callbackUriFlow.value = it }
        runCatching { com.example.worker.SyncWorker.schedulePeriodicSync(applicationContext) }
        val app = application as IbKhaBudgetApp
        setContent {
            val prefs by app.container.preferencesStore.preferencesFlow
                .collectAsStateWithLifecycle(initialValue = AppPreferences())
            val darkTheme = when (prefs.darkMode) {
                "DARK" -> true
                "LIGHT" -> false
                else -> isSystemInDarkTheme()
            }
            val context = LocalContext.current
            val rootScope = rememberCoroutineScope()

            var firebaseUser by remember { mutableStateOf<FirebaseUser?>(null) }
            var authReady by remember { mutableStateOf(false) }
            var isAutoSigningIn by remember { mutableStateOf(false) }
            var skipNextAutoSignIn by remember { mutableStateOf(false) }
            var hadSignedInUser by remember { mutableStateOf(false) }

            DisposableEffect(Unit) {
                runCatching {
                    if (FirebaseApp.getApps(context).isEmpty()) {
                        FirebaseApp.initializeApp(context)
                    }
                }
                val auth = runCatching { Firebase.auth }.getOrNull()
                if (auth == null) {
                    authReady = true
                    onDispose {}
                } else {
                    val listener = FirebaseAuth.AuthStateListener { fa ->
                        val nextUser = fa.currentUser
                        if (nextUser != null) {
                            hadSignedInUser = true
                        } else if (hadSignedInUser) {
                            skipNextAutoSignIn = true
                            hadSignedInUser = false
                        }
                        firebaseUser = nextUser
                        authReady = true
                    }
                    auth.addAuthStateListener(listener)
                    onDispose { auth.removeAuthStateListener(listener) }
                }
            }

            LaunchedEffect(authReady, prefs.onboardingCompleted, firebaseUser?.uid) {
                if (authReady && prefs.onboardingCompleted && firebaseUser == null) {
                    if (skipNextAutoSignIn) {
                        skipNextAutoSignIn = false
                    } else {
                        isAutoSigningIn = true
                        GoogleAuthHelper.attemptAutoSignIn(context)
                        isAutoSigningIn = false
                    }
                }
            }

            IbkhabudgetTheme(darkTheme = darkTheme) {
                when {
                    !authReady -> SplashScreen(onFinished = {})
                    firebaseUser == null -> {
                        if (!prefs.onboardingCompleted) {
                            OnboardingScreen(
                                onComplete = {
                                    rootScope.launch {
                                        app.container.preferencesStore.setOnboardingCompleted(true)
                                    }
                                }
                            )
                        } else {
                            GoogleAuthGateScreen(
                                isAutoSigningIn = isAutoSigningIn,
                                onSignedIn = { user ->
                                    skipNextAutoSignIn = false
                                    hadSignedInUser = true
                                    firebaseUser = user
                                }
                            )
                        }
                    }
                    else -> {
                        val activeUser = firebaseUser!!
                        key(activeUser.uid) {
                            val viewModel: MainViewModel = viewModel(
                                key = activeUser.uid,
                                factory = MainViewModel.Factory(application, activeUser.uid)
                            )
                            val userPrefs by viewModel.preferences.collectAsStateWithLifecycle()
                            val launchState by viewModel.launchState.collectAsStateWithLifecycle()

                            when {
                                userPrefs.accountSuspended -> {
                                    SuspendedAccountScreen(
                                        email = activeUser.email.orEmpty(),
                                        onSignOut = {
                                            skipNextAutoSignIn = true
                                            viewModel.logout(context)
                                        }
                                    )
                                }
                                launchState is LaunchState.Loading -> {
                                    SplashScreen(onFinished = {})
                                }
                                else -> {
                                    val ready = launchState as LaunchState.Ready
                                    val startDest: AppRoute = when {
                                        ready.pinLockRequired -> AppRoute.PinLock
                                        !ready.hasBusiness -> AppRoute.BusinessRegister
                                        else -> AppRoute.Dashboard
                                    }
                                    val latestCallbackUri by callbackUriFlow.collectAsStateWithLifecycle()
                                    LaunchedEffect(latestCallbackUri) {
                                        val uri = latestCallbackUri ?: return@LaunchedEffect
                                        viewModel.handlePayVesselCallbackUri(uri)
                                        callbackUriFlow.value = null
                                    }
                                    IbKhaBudgetRoot(
                                        viewModel = viewModel,
                                        startDestination = startDest
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun IbKhaBudgetRoot(
    viewModel: MainViewModel,
    startDestination: AppRoute
) {
    val context = LocalContext.current
    val navController = rememberNavController()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val currentUser by viewModel.currentUser.collectAsStateWithLifecycle()
    val businesses by viewModel.userBusinesses.collectAsStateWithLifecycle()
    val activeBusiness by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val activeBusinessSettings by viewModel.activeBusinessSettings.collectAsStateWithLifecycle()
    val metrics by viewModel.dashboardMetrics.collectAsStateWithLifecycle()
    val filter by viewModel.selectedFilter.collectAsStateWithLifecycle()
    val unreadNotifications by viewModel.unreadNotificationCount.collectAsStateWithLifecycle()
    val pendingSyncCount by viewModel.pendingSyncCount.collectAsStateWithLifecycle()
    val sales by viewModel.sales.collectAsStateWithLifecycle()
    val expenses by viewModel.expenses.collectAsStateWithLifecycle()
    val uiMessage by viewModel.uiMessage.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val activeOperator by viewModel.activeOperator.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val branchFilterAll by viewModel.branchFilterAll.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val cashShifts by viewModel.cashShifts.collectAsStateWithLifecycle()

    val notifPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            viewModel.syncPushRegistration()
        }
    }
    var promptedNotifPermission by rememberSaveable(viewModel.userId) { mutableStateOf(false) }

    LaunchedEffect(viewModel.userId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !promptedNotifPermission &&
            !LocalNotificationHelper.hasNotificationPermission(context)
        ) {
            promptedNotifPermission = true
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    LaunchedEffect(businesses, prefs.activeBusinessId) {
        if (prefs.activeBusinessId == null && businesses.isNotEmpty()) {
            viewModel.authRepo.switchBusiness(businesses.first().id)
        }
    }

    LaunchedEffect(uiMessage) {
        val msg = uiMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearMessage()
        }
    }

    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentDest = backStackEntry?.destination
    val pendingPayVesselReturn by viewModel.pendingPayVesselReturn.collectAsStateWithLifecycle()

    LaunchedEffect(pendingPayVesselReturn, currentDest) {
        val ret = pendingPayVesselReturn ?: return@LaunchedEffect
        if (currentDest?.hasRoute<AppRoute.SubscriptionCheckout>() != true) {
            navController.navigate(
                AppRoute.SubscriptionCheckout(
                    planCode = ret.planCode ?: "STARTER",
                    billingCycle = ret.billingCycle ?: "MONTHLY"
                )
            )
        }
    }

    LaunchedEffect(businesses, startDestination, currentDest) {
        if (startDestination == AppRoute.BusinessRegister &&
            businesses.isNotEmpty() &&
            currentDest?.hasRoute<AppRoute.BusinessRegister>() == true
        ) {
            viewModel.authRepo.ensureActiveBusinessSelected(viewModel.userId)
            navController.navigate(AppRoute.Dashboard) {
                popUpTo<AppRoute.BusinessRegister> { inclusive = true }
            }
        }
    }

    val activeBottomTab: AppRoute? = when {
        currentDest?.hasRoute<AppRoute.Dashboard>() == true -> AppRoute.Dashboard
        currentDest?.hasRoute<AppRoute.ProductList>() == true -> AppRoute.ProductList
        currentDest?.hasRoute<AppRoute.Pos>() == true -> AppRoute.Pos
        currentDest?.hasRoute<AppRoute.Reports>() == true -> AppRoute.Reports
        currentDest?.hasRoute<AppRoute.Profile>() == true -> AppRoute.Profile
        else -> null
    }

    val visibleNavRoutes = remember(currentRoleCode) {
        buildSet {
            add(AppRoute.Dashboard)
            if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.INVENTORY)) {
                add(AppRoute.ProductList)
            }
            if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.POS)) {
                add(AppRoute.Pos)
            }
            if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.REPORTS)) {
                add(AppRoute.Reports)
            }
            add(AppRoute.Profile)
        }
    }

    val navigateTab: (AppRoute) -> Unit = { route ->
        navController.navigate(route) {
            popUpTo<AppRoute.Dashboard> { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    LaunchedEffect(currentRoleCode, activeBottomTab) {
        if (activeBottomTab != null && activeBottomTab !in visibleNavRoutes) {
            navigateTab(AppRoute.Dashboard)
        }
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 600.dp

        Scaffold(
            snackbarHost = { SnackbarHost(snackbarHostState) },
            contentWindowInsets = WindowInsets.safeDrawing,
            bottomBar = {
                if (activeBottomTab != null && !useRail) {
                    IbkhaBottomNavBar(
                        currentRoute = activeBottomTab,
                        onNavigate = navigateTab,
                        visibleRoutes = visibleNavRoutes
                    )
                }
            }
        ) { innerPadding ->
            Row(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                if (activeBottomTab != null && useRail) {
                    IbkhaNavigationRail(
                        currentRoute = activeBottomTab,
                        onNavigate = navigateTab,
                        visibleRoutes = visibleNavRoutes
                    )
                }

                NavHost(
                    navController = navController,
                    startDestination = startDestination,
                    modifier = Modifier.weight(1f).fillMaxSize()
                ) {
                    composable<AppRoute.PinLock> {
                        PinLockScreen(
                            viewModel = viewModel,
                            userId = viewModel.userId,
                            biometricEnabled = prefs.biometricLockEnabled,
                            onUnlocked = {
                                val dest = if (prefs.activeBusinessId != null || businesses.isNotEmpty()) {
                                    AppRoute.Dashboard
                                } else {
                                    AppRoute.BusinessRegister
                                }
                                navController.navigate(dest) {
                                    popUpTo<AppRoute.PinLock> { inclusive = true }
                                }
                            }
                        )
                    }

                    composable<AppRoute.BusinessRegister> {
                        BusinessRegisterScreen(
                            viewModel = viewModel,
                            userId = viewModel.userId,
                            defaultOwnerName = currentUser?.fullName ?: "",
                            defaultEmail = currentUser?.email ?: "",
                            defaultPhone = currentUser?.phone ?: "",
                            onRegistered = {
                                navController.navigate(AppRoute.Dashboard) {
                                    popUpTo<AppRoute.BusinessRegister> { inclusive = true }
                                }
                            },
                            onBack = if (businesses.isNotEmpty()) { { navController.popBackStack() } } else null
                        )
                    }

                    composable<AppRoute.BusinessSelect> {
                        BusinessSelectScreen(
                            businesses = businesses,
                            activeBusinessId = prefs.activeBusinessId,
                            currentUserId = viewModel.userId,
                            onSelect = { bizId ->
                                scope.launch {
                                    viewModel.authRepo.switchBusiness(bizId)
                                    withContext(Dispatchers.Main) {
                                        navController.popBackStack()
                                    }
                                }
                            },
                            onAddBusiness = { navController.navigate(AppRoute.BusinessRegister) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    // 5 Main Tabs
                    composable<AppRoute.Dashboard> {
                        val openShift = cashShifts.firstOrNull { it.status == "OPEN" }
                        DashboardScreen(
                            business = activeBusiness,
                            businessSettings = activeBusinessSettings,
                            metrics = metrics,
                            selectedFilter = filter,
                            unreadNotifications = unreadNotifications,
                            pendingSyncCount = pendingSyncCount,
                            recentSales = sales,
                            recentExpenses = expenses,
                            currentRoleCode = currentRoleCode,
                            activeOperatorName = if (activeOperator != null) activeOperatorName else null,
                            branches = branches,
                            activeBranchId = prefs.activeBusinessId?.let { prefs.activeBranchId },
                            branchFilterAll = branchFilterAll,
                            canViewAllBranches = entitlements.capabilities.featureBranchTransfers,
                            activeCashShiftOperator = openShift?.operatorName,
                            onSwitchBranch = viewModel::switchBranch,
                            onToggleAllBranches = viewModel::setBranchFilterAll,
                            onEndOperatorShift = { viewModel.switchOperator(null, "") },
                            onSelectFilter = viewModel::setDateFilter,
                            onSelectCustomRange = viewModel::setCustomDateRange,
                            onSyncNow = viewModel::triggerManualSync,
                            onNavigate = { route ->
                                if (route in listOf(AppRoute.Dashboard, AppRoute.ProductList, AppRoute.Pos, AppRoute.Reports, AppRoute.Profile)) {
                                    navigateTab(route)
                                } else {
                                    navController.navigate(route)
                                }
                            }
                        )
                    }

                    composable<AppRoute.ProductList> {
                        ProductListScreen(viewModel = viewModel, onNavigate = { navController.navigate(it) })
                    }

                    composable<AppRoute.Pos> {
                        PosScreen(viewModel = viewModel, onNavigate = { navController.navigate(it) })
                    }

                    composable<AppRoute.Reports> {
                        ReportsHubScreen(viewModel = viewModel, onNavigate = { navController.navigate(it) })
                    }

                    composable<AppRoute.Profile> {
                        ProfileScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) }
                        )
                    }

                    // Inventory & Stock
                    composable<AppRoute.AddEditProduct> { entry ->
                        val args = entry.toRoute<AppRoute.AddEditProduct>()
                        AddEditProductScreen(
                            viewModel = viewModel,
                            productId = args.productId,
                            onScanBarcode = { navController.navigate(AppRoute.BarcodeScanner("PRODUCT")) },
                            onSaved = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.ProductDetail> { entry ->
                        val args = entry.toRoute<AppRoute.ProductDetail>()
                        ProductDetailScreen(
                            viewModel = viewModel,
                            productId = args.productId,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.Categories> {
                        CategoriesScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.StockHistory> {
                        StockHistoryScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.StockAdjust> { entry ->
                        val args = entry.toRoute<AppRoute.StockAdjust>()
                        StockAdjustScreen(
                            viewModel = viewModel,
                            initialProductId = args.productId,
                            onDone = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.BarcodeScanner> { entry ->
                        val args = entry.toRoute<AppRoute.BarcodeScanner>()
                        BarcodeScannerScreen(
                            viewModel = viewModel,
                            returnTarget = args.returnTarget,
                            onResult = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    // Sales & Receipts
                    composable<AppRoute.CartCheckout> {
                        CartCheckoutScreen(
                            viewModel = viewModel,
                            onSaleCompleted = { saleId ->
                                navController.navigate(AppRoute.DigitalReceipt(saleId)) {
                                    popUpTo<AppRoute.Pos> { inclusive = false }
                                }
                            },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.SalesHistory> {
                        SalesHistoryScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.SaleDetail> { entry ->
                        val args = entry.toRoute<AppRoute.SaleDetail>()
                        SaleDetailScreen(
                            viewModel = viewModel,
                            saleId = args.saleId,
                            onNavigateReceipt = { navController.navigate(AppRoute.DigitalReceipt(args.saleId)) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.DigitalReceipt> { entry ->
                        val args = entry.toRoute<AppRoute.DigitalReceipt>()
                        DigitalReceiptScreen(
                            viewModel = viewModel,
                            saleId = args.saleId,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    // Purchases & Suppliers
                    composable<AppRoute.Purchases> {
                        PurchasesScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.PurchaseDetail> { entry ->
                        val args = entry.toRoute<AppRoute.PurchaseDetail>()
                        PurchaseDetailScreen(
                            viewModel = viewModel,
                            purchaseId = args.purchaseId,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.SupplierList> {
                        SupplierListScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.SupplierDetail> { entry ->
                        val args = entry.toRoute<AppRoute.SupplierDetail>()
                        SupplierDetailScreen(
                            viewModel = viewModel,
                            supplierId = args.supplierId,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    // Customers & Debts
                    composable<AppRoute.CustomerList> {
                        CustomerListScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.AddCustomer> {
                        AddCustomerScreen(
                            viewModel = viewModel,
                            onSaved = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.CustomerDetail> { entry ->
                        val args = entry.toRoute<AppRoute.CustomerDetail>()
                        CustomerDetailScreen(
                            viewModel = viewModel,
                            customerId = args.customerId,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.CustomerDebts> {
                        CustomerDebtsScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.DebtPayment> { entry ->
                        val args = entry.toRoute<AppRoute.DebtPayment>()
                        DebtPaymentScreen(
                            viewModel = viewModel,
                            debtId = args.debtId,
                            onDone = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.CustomerStatement> { entry ->
                        val args = entry.toRoute<AppRoute.CustomerStatement>()
                        CustomerStatementScreen(
                            viewModel = viewModel,
                            customerId = args.customerId,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    // Expenses & Statements
                    composable<AppRoute.ExpenseList> {
                        ExpenseListScreen(
                            viewModel = viewModel,
                            onNavigate = { navController.navigate(it) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.AddExpense> {
                        AddExpenseScreen(
                            viewModel = viewModel,
                            onSaved = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.ExpenseDetail> { entry ->
                        val args = entry.toRoute<AppRoute.ExpenseDetail>()
                        ExpenseDetailScreen(
                            viewModel = viewModel,
                            expenseId = args.expenseId,
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.ProfitLoss> {
                        ProfitLossScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.StockValuation> {
                        StockValuationScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.CashFlow> {
                        CashFlowScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    // Governance & Settings
                    composable<AppRoute.StaffManagement> {
                        StaffManagementScreen(
                            viewModel = viewModel,
                            onUpgrade = { navController.navigate(AppRoute.Subscriptions) },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.Notifications> {
                        NotificationsScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.Subscriptions> {
                        SubscriptionsScreen(
                            viewModel = viewModel,
                            onSelectPlan = { code, cycle ->
                                navController.navigate(AppRoute.SubscriptionCheckout(code, cycle))
                            },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.SubscriptionCheckout> { entry ->
                        val args = entry.toRoute<AppRoute.SubscriptionCheckout>()
                        SubscriptionCheckoutScreen(
                            viewModel = viewModel,
                            planCode = args.planCode,
                            billingCycle = args.billingCycle,
                            onCompleted = { navController.popBackStack() },
                            onBack = { navController.popBackStack() }
                        )
                    }

                    composable<AppRoute.PaymentHistory> {
                        PaymentHistoryScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.BusinessSettings> {
                        BusinessSettingsScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.UserProfileEdit> {
                        UserProfileEditScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.LanguageSettings> {
                        LanguageSettingsScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }

                    composable<AppRoute.HelpSupport> {
                        HelpSupportScreen(viewModel = viewModel, onBack = { navController.popBackStack() })
                    }
                }
            }
        }
    }
}
