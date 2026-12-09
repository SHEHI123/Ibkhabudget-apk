package com.example.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Help
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CloudSync
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Receipt
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.example.BuildConfig
import com.example.core.finance.FinanceEngine
import com.example.core.security.SecurityUtils
import com.example.ui.components.EmptyStateView
import com.example.ui.components.HeroBannerCard
import com.example.ui.components.IbkhaTopBar
import com.example.ui.components.StatusPill
import com.example.ui.navigation.AppRoute
import com.example.ui.theme.DangerRed
import com.example.ui.theme.EmeraldContainer
import com.example.ui.theme.EmeraldGreen
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.OnEmeraldContainer
import com.example.ui.theme.WarningAmber
import com.example.ui.theme.WarningAmberContainer
import com.example.ui.viewmodel.MainViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ProfileScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit
) {
    val context = LocalContext.current
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val subscription by viewModel.activeSubscription.collectAsStateWithLifecycle()
    val pendingSync by viewModel.pendingSyncCount.collectAsStateWithLifecycle()
    val isLoggingOut by viewModel.isLoggingOut.collectAsStateWithLifecycle()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            HeroBannerCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(58.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.2f)),
                        contentAlignment = Alignment.Center
                    ) {
                        if (!user?.avatarUri.isNullOrBlank()) {
                            AsyncImage(model = user?.avatarUri, contentDescription = "Profile", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                        } else {
                            Icon(Icons.Default.Person, contentDescription = null, tint = Color.White, modifier = Modifier.size(30.dp))
                        }
                    }
                    Spacer(modifier = Modifier.width(14.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(user?.fullName ?: "Business Owner", style = MaterialTheme.typography.titleLarge, color = Color.White)
                        Text(user?.email ?: "", style = MaterialTheme.typography.bodyMedium, color = Color(0xFFD1FAE5))
                        Spacer(modifier = Modifier.height(4.dp))
                        StatusPill(
                            text = "${subscription?.planCode ?: "FREE"} PLAN",
                            containerColor = EmeraldGreen,
                            contentColor = Color.White
                        )
                    }
                }
            }
        }

        item {
            ProfileMenuItem("Active Business: ${business?.name ?: "None"}", "Switch or register multiple businesses", Icons.Default.Business) {
                onNavigate(AppRoute.BusinessSelect)
            }
            ProfileMenuItem("User Profile & Security PIN", "Profile photo, PIN lock & biometrics", Icons.Default.Person) {
                onNavigate(AppRoute.UserProfileEdit)
            }
            ProfileMenuItem("Business Settings & Branches", "Tax config, branches, receipt footer & audit log", Icons.Default.Settings) {
                onNavigate(AppRoute.BusinessSettings)
            }
            ProfileMenuItem("Staff & Role Permissions", "Owner, Admin, Manager, Cashier, Accountant", Icons.Default.Badge) {
                onNavigate(AppRoute.StaffManagement)
            }
            ProfileMenuItem("Subscription & Billing", "Upgrade plan via Paystack / Flutterwave", Icons.Default.CreditCard) {
                onNavigate(AppRoute.Subscriptions)
            }
            ProfileMenuItem("Payment History", "Verify subscription invoices & status", Icons.Default.Receipt) {
                onNavigate(AppRoute.PaymentHistory)
            }
            ProfileMenuItem("Language & Theme", "English / Hausa • Light / Dark mode", Icons.Default.Language) {
                onNavigate(AppRoute.LanguageSettings)
            }
            ProfileMenuItem("Cloud Sync ($pendingSync pending)", "Tap to synchronize queued offline records", Icons.Default.CloudSync) {
                viewModel.triggerManualSync()
            }
            ProfileMenuItem("Notifications & Alerts", "Stock, expiry, overdue debts & sync alerts", Icons.Default.Notifications) {
                onNavigate(AppRoute.Notifications)
            }
            ProfileMenuItem("Help & Support", "User guide, offline architecture & support", Icons.AutoMirrored.Filled.Help) {
                onNavigate(AppRoute.HelpSupport)
            }
        }

        item {
            OutlinedButton(
                onClick = { viewModel.logout(context) },
                enabled = !isLoggingOut,
                modifier = Modifier.fillMaxWidth().height(50.dp).testTag("sign_out_button"),
                shape = RoundedCornerShape(14.dp)
            ) {
                if (isLoggingOut) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = DangerRed,
                        strokeWidth = 2.dp
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Syncing & Signing Out...", color = DangerRed)
                } else {
                    Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, tint = DangerRed)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Sign Out", color = DangerRed)
                }
            }
        }

        item {
            Text(
                text = "IBKHABUDGET v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 8.dp)
                    .testTag("profile_version_footer")
            )
        }
    }
}

@Composable
private fun ProfileMenuItem(title: String, subtitle: String, icon: ImageVector, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp).clickable(onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
fun StaffManagementScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val members by viewModel.staffMembers.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val user by viewModel.currentUser.collectAsStateWithLifecycle()

    var showAdd by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var roleCode by remember { mutableStateOf("CASHIER") }
    val roles = listOf("OWNER", "ADMIN", "MANAGER", "CASHIER", "INVENTORY_MANAGER", "ACCOUNTANT")
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = { IbkhaTopBar(title = "Staff & Roles", onBack = onBack) },
        floatingActionButton = {
            FloatingActionButton(onClick = { showAdd = true }, containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White) {
                Icon(Icons.Default.Add, contentDescription = "Add Staff")
            }
        }
    ) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(members, key = { it.id }) { m ->
                Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(m.staffName, style = MaterialTheme.typography.titleMedium)
                            Text("${m.staffEmail} • ${m.staffPhone}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        StatusPill(m.roleCode, EmeraldContainer, OnEmeraldContainer)
                    }
                }
            }
        }
    }

    if (showAdd) {
        AlertDialog(
            onDismissRequest = { showAdd = false },
            title = { Text("Add Staff Member") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Full Name *") })
                    OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") })
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone") })
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        roles.forEach { r -> FilterChip(selected = roleCode == r, onClick = { roleCode = r }, label = { Text(r) }) }
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    val bizId = biz?.id ?: return@Button
                    scope.launch {
                        val res = viewModel.authRepo.addStaffMember(bizId, name, email, phone, roleCode, branches.firstOrNull()?.id, user?.fullName ?: "Owner")
                        withContext(Dispatchers.Main) {
                            res.onSuccess {
                                name = ""; email = ""; phone = ""
                                showAdd = false
                                viewModel.showMessage("Staff member added")
                            }.onFailure { err ->
                                viewModel.showMessage(err.message ?: "Staff name is required")
                            }
                        }
                    }
                }) { Text("Add") }
            },
            dismissButton = { TextButton(onClick = { showAdd = false }) { Text("Cancel") } }
        )
    }
}

@Composable
fun NotificationsScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val notifications by viewModel.notifications.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val fmt = SimpleDateFormat("dd MMM, HH:mm", Locale.getDefault())

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Notifications",
                onBack = onBack,
                actions = {
                    TextButton(onClick = {
                        val bizId = biz?.id ?: return@TextButton
                        scope.launch { viewModel.authRepo.markAllNotificationsRead(bizId) }
                    }) { Text("Mark Read") }
                }
            )
        }
    ) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Low & Out-of-Stock Alerts")
                            Switch(checked = prefs.notifyLowStock, onCheckedChange = { viewModel.setNotificationPrefs(it, prefs.notifyOverdueDebt, prefs.notifySyncStatus) })
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Overdue Debt Reminders")
                            Switch(checked = prefs.notifyOverdueDebt, onCheckedChange = { viewModel.setNotificationPrefs(prefs.notifyLowStock, it, prefs.notifySyncStatus) })
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Sync Status Notifications")
                            Switch(checked = prefs.notifySyncStatus, onCheckedChange = { viewModel.setNotificationPrefs(prefs.notifyLowStock, prefs.notifyOverdueDebt, it) })
                        }
                    }
                }
            }
            if (notifications.isEmpty()) {
                item {
                    EmptyStateView(icon = Icons.Default.Notifications, title = "All Caught Up", description = "Low stock, overdue debts, and cloud sync updates appear here.")
                }
            } else {
                items(notifications, key = { it.id }) { n ->
                    Card(
                        modifier = Modifier.fillMaxWidth().clickable {
                            val bizId = biz?.id ?: return@clickable
                            scope.launch { viewModel.authRepo.markNotificationRead(n.id, bizId) }
                        },
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = if (n.isRead) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.secondaryContainer
                        )
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(n.title, style = MaterialTheme.typography.titleMedium)
                            Text(n.message, style = MaterialTheme.typography.bodyMedium)
                            Text(fmt.format(Date(n.createdAt)), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SubscriptionsScreen(
    viewModel: MainViewModel,
    onSelectPlan: (planCode: String, billingCycle: String) -> Unit,
    onBack: () -> Unit
) {
    val plans by viewModel.subscriptionPlans.collectAsStateWithLifecycle()
    val currentSub by viewModel.activeSubscription.collectAsStateWithLifecycle()
    var billingCycle by remember { mutableStateOf("MONTHLY") }

    Scaffold(topBar = { IbkhaTopBar(title = "IBKHABUDGET Plans", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = billingCycle == "MONTHLY", onClick = { billingCycle = "MONTHLY" }, label = { Text("Monthly") })
                    FilterChip(selected = billingCycle == "ANNUAL", onClick = { billingCycle = "ANNUAL" }, label = { Text("Annual (Save 2 Months)") })
                }
            }
            items(plans, key = { it.id }) { plan ->
                val isCurrent = currentSub?.planCode == plan.code && currentSub?.status == "ACTIVE"
                val priceMinor = if (billingCycle == "ANNUAL") plan.annualPriceMinor else plan.monthlyPriceMinor
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = if (isCurrent) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface
                    )
                ) {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text(plan.name, style = MaterialTheme.typography.titleLarge)
                            Text(
                                if (priceMinor == 0L) "FREE" else FinanceEngine.formatMoney(priceMinor, "NGN"),
                                fontFamily = MonoFontFamily,
                                fontWeight = FontWeight.Bold,
                                color = EmeraldGreen
                            )
                        }
                        Text(plan.featuresSummary, style = MaterialTheme.typography.bodyMedium)
                        Text(
                            "Products: ${if (plan.maxProducts < 0) "Unlimited" else plan.maxProducts} • Businesses: ${plan.maxBusinesses}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        if (isCurrent) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Verified, contentDescription = null, tint = EmeraldGreen, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Active Plan", color = EmeraldGreen, fontWeight = FontWeight.Bold)
                            }
                        } else if (priceMinor > 0L) {
                            Button(onClick = { onSelectPlan(plan.code, billingCycle) }, modifier = Modifier.fillMaxWidth()) {
                                Text("Subscribe to ${plan.name}")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SubscriptionCheckoutScreen(
    viewModel: MainViewModel,
    planCode: String,
    billingCycle: String,
    onCompleted: () -> Unit,
    onBack: () -> Unit
) {
    val plans by viewModel.subscriptionPlans.collectAsStateWithLifecycle()
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val activeSub by viewModel.activeSubscription.collectAsStateWithLifecycle()
    val plan = plans.firstOrNull { it.code == planCode }
    val amountMinor = if (billingCycle == "ANNUAL") plan?.annualPriceMinor ?: 0L else plan?.monthlyPriceMinor ?: 0L
    var provider by remember { mutableStateOf("PAYSTACK") }
    var reference by remember { mutableStateOf(SecurityUtils.generateInvoiceNumber("SUB")) }
    var awaitingWebhook by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    val isVerifiedActive = awaitingWebhook && activeSub?.planCode == planCode && activeSub?.status == "ACTIVE"

    Scaffold(topBar = { IbkhaTopBar(title = "Subscription Checkout", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("${plan?.name ?: planCode} ($billingCycle)", style = MaterialTheme.typography.titleLarge)
                    Text(FinanceEngine.formatMoney(amountMinor, "NGN"), fontFamily = MonoFontFamily, style = MaterialTheme.typography.headlineSmall, color = EmeraldGreen)
                    Text("Reference: $reference", style = MaterialTheme.typography.labelSmall)
                    Text(
                        "Payments are verified in Firebase by webhook or Super Admin before activating plan entitlements.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = provider == "PAYSTACK", onClick = { provider = "PAYSTACK" }, label = { Text("Paystack") })
                FilterChip(selected = provider == "FLUTTERWAVE", onClick = { provider = "FLUTTERWAVE" }, label = { Text("Flutterwave") })
            }
            Button(
                onClick = {
                    val uid = user?.id ?: return@Button
                    scope.launch {
                        viewModel.authRepo.initiateSubscriptionCheckout(uid, biz?.id, planCode, billingCycle, amountMinor, provider, reference)
                        viewModel.triggerManualSync()
                        awaitingWebhook = true
                    }
                },
                modifier = Modifier.fillMaxWidth().height(50.dp)
            ) { Text("Proceed with $provider") }

            if (isVerifiedActive) {
                StatusPill("Subscription Verified & Active ($reference)", EmeraldContainer, OnEmeraldContainer)
                Button(
                    onClick = onCompleted,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Return to Plans")
                }
            } else if (awaitingWebhook) {
                StatusPill("Pending Verification ($reference)", WarningAmberContainer, WarningAmber)
                OutlinedButton(
                    onClick = { viewModel.refreshCloudBillingStatus() },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Check Verification Status")
                }
            }
        }
    }
}

@Composable
fun PaymentHistoryScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val payments by viewModel.subscriptionPayments.collectAsStateWithLifecycle()
    val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())
    Scaffold(topBar = { IbkhaTopBar(title = "Subscription Payments", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(payments, key = { it.id }) { p ->
                Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column {
                            Text("${p.planCode} • ${p.provider}", style = MaterialTheme.typography.titleMedium)
                            Text("${p.reference} • ${fmt.format(Date(p.createdAt))}", style = MaterialTheme.typography.labelSmall)
                            Spacer(modifier = Modifier.height(4.dp))
                            StatusPill(p.verificationStatus, if (p.verificationStatus == "VERIFIED") EmeraldContainer else WarningAmberContainer, if (p.verificationStatus == "VERIFIED") OnEmeraldContainer else WarningAmber)
                        }
                        Text(FinanceEngine.formatMoney(p.amountMinor, "NGN"), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
fun BusinessSettingsScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val settings by viewModel.activeBusinessSettings.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val logs by viewModel.auditLogs.collectAsStateWithLifecycle()

    val biz = business ?: return
    val set = settings ?: return

    var bizName by remember(biz) { mutableStateOf(biz.name) }
    var receiptFooter by remember(set) { mutableStateOf(set.receiptFooter) }
    var lowStockAlert by remember(set) { mutableStateOf(set.lowStockAlertEnabled) }
    var allowNegativeStock by remember(set) { mutableStateOf(set.allowNegativeStock) }
    var newBranchName by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = "Business Settings", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                OutlinedTextField(value = bizName, onValueChange = { bizName = it }, label = { Text("Business Name") }, modifier = Modifier.fillMaxWidth())
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(value = receiptFooter, onValueChange = { receiptFooter = it }, label = { Text("Digital Receipt Footer") }, modifier = Modifier.fillMaxWidth())
                Spacer(modifier = Modifier.height(8.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Low Stock Notifications"); Switch(checked = lowStockAlert, onCheckedChange = { lowStockAlert = it })
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Allow Negative Stock on POS"); Switch(checked = allowNegativeStock, onCheckedChange = { allowNegativeStock = it })
                }
                Spacer(modifier = Modifier.height(8.dp))
                Button(onClick = {
                    scope.launch {
                        viewModel.authRepo.updateBusinessSettings(
                            biz.copy(name = bizName),
                            set.copy(receiptFooter = receiptFooter, lowStockAlertEnabled = lowStockAlert, allowNegativeStock = allowNegativeStock)
                        )
                        viewModel.showMessage("Settings updated")
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text("Save Business Settings") }
            }

            item {
                Text("Branches (${branches.size})", style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(value = newBranchName, onValueChange = { newBranchName = it }, label = { Text("New Branch Name") }, modifier = Modifier.weight(1f))
                    Button(onClick = {
                        if (newBranchName.isBlank()) {
                            viewModel.showMessage("Branch name is required")
                            return@Button
                        }
                        scope.launch {
                            val res = viewModel.authRepo.addBranch(biz.id, newBranchName, "", "")
                            withContext(Dispatchers.Main) {
                                res.onSuccess {
                                    newBranchName = ""
                                    viewModel.showMessage("Branch added")
                                }.onFailure { err ->
                                    viewModel.showMessage(err.message ?: "Could not add branch")
                                }
                            }
                        }
                    }) { Text("Add") }
                }
            }

            items(branches, key = { it.id }) { br ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(br.name, style = MaterialTheme.typography.titleMedium)
                        if (br.isDefault) StatusPill("PRIMARY", EmeraldContainer, OnEmeraldContainer)
                    }
                }
            }

            item { Text("Recent Audit Trail", style = MaterialTheme.typography.titleMedium) }
            items(logs.take(15), key = { it.id }) { log ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.fillMaxWidth().padding(12.dp)) {
                        Text("${log.action} • ${log.actorName}", style = MaterialTheme.typography.labelLarge)
                        Text(log.details, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

@Composable
fun UserProfileEditScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val u = user ?: return
    var fullName by remember(u) { mutableStateOf(u.fullName) }
    var phone by remember(u) { mutableStateOf(u.phone) }
    var avatarUri by remember(u) { mutableStateOf<Uri?>(u.avatarUri?.toUri()) }
    var pinCode by remember { mutableStateOf("") }
    var biometricEnabled by remember(u) { mutableStateOf(u.biometricEnabled) }
    val scope = rememberCoroutineScope()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) avatarUri = uri
    }

    Scaffold(topBar = { IbkhaTopBar(title = "Account & Security", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }) {
                Box(modifier = Modifier.size(64.dp).clip(CircleShape).background(MaterialTheme.colorScheme.secondaryContainer), contentAlignment = Alignment.Center) {
                    if (avatarUri != null) AsyncImage(model = avatarUri, contentDescription = "Avatar", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    else Icon(Icons.Default.Person, contentDescription = null)
                }
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    Text("Tap to update profile photo")
                    Text("Signed in with Google: ${u.email}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Full Name") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone") }, modifier = Modifier.fillMaxWidth())
            Button(onClick = {
                scope.launch {
                    viewModel.authRepo.updateUserProfile(u.id, fullName, phone, avatarUri?.toString())
                    viewModel.showMessage("Profile saved")
                }
            }, modifier = Modifier.fillMaxWidth()) { Text("Update Profile") }

            Text("Security PIN & Biometrics", style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(value = pinCode, onValueChange = { if (it.length <= 6 && it.all { c -> c.isDigit() }) pinCode = it }, label = { Text("Set 4-6 Digit PIN") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword), visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Enable Biometric Unlock"); Switch(checked = biometricEnabled, onCheckedChange = { biometricEnabled = it })
            }
            OutlinedButton(onClick = {
                scope.launch {
                    val res = viewModel.authRepo.setUserPin(u.id, pinCode, biometricEnabled)
                    viewModel.showMessage(if (res.isSuccess) "Security PIN enabled" else res.exceptionOrNull()?.message ?: "Invalid PIN")
                }
            }, modifier = Modifier.fillMaxWidth()) { Text("Save PIN Lock") }
        }
    }
}

@Composable
fun LanguageSettingsScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    Scaffold(topBar = { IbkhaTopBar(title = "Language & Appearance", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("Application Language", style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FilterChip(
                    selected = prefs.languageCode == "en",
                    onClick = {
                        viewModel.setLanguage("en")
                        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags("en"))
                    },
                    label = { Text("English") }
                )
                FilterChip(
                    selected = prefs.languageCode == "ha",
                    onClick = {
                        viewModel.setLanguage("ha")
                        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags("ha"))
                    },
                    label = { Text("Hausa") }
                )
            }

            Text("Theme Mode", style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                listOf("SYSTEM" to "System", "LIGHT" to "Light", "DARK" to "Dark").forEach { (mode, label) ->
                    FilterChip(selected = prefs.darkMode == mode, onClick = { viewModel.setDarkMode(mode) }, label = { Text(label) })
                }
            }
        }
    }
}

@Composable
fun HelpSupportScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val pending by viewModel.pendingSyncCount.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    var subject by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var priority by remember { mutableStateOf("NORMAL") }
    val priorities = listOf("LOW", "NORMAL", "HIGH", "URGENT")

    Scaffold(topBar = { IbkhaTopBar(title = "Help & Support", onBack = onBack) }) { innerPadding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("IBKHABUDGET — SMART BUSINESS. BETTER CONTROL.", style = MaterialTheme.typography.titleMedium)
                    Text("• Offline-First Storage: All sales, stock, purchases, debts, and expenses save immediately to your encrypted local Room SQLite database.")
                    Text("• Queued Sync Items: $pending item(s) waiting for Firebase cloud sync.")
                    Text("• Last Cloud Sync: ${if (prefs.lastSyncedAt == 0L) "Local-only mode" else Date(prefs.lastSyncedAt)}")
                }
            }
            Button(onClick = { viewModel.triggerManualSync() }, modifier = Modifier.fillMaxWidth()) {
                Text("Run Cloud Sync Diagnostics Now")
            }

            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Contact Super Admin Support", style = MaterialTheme.typography.titleMedium)
                    OutlinedTextField(
                        value = subject,
                        onValueChange = { subject = it },
                        label = { Text("Subject") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("support_subject_input")
                    )
                    OutlinedTextField(
                        value = message,
                        onValueChange = { message = it },
                        label = { Text("Describe your issue or request") },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth().testTag("support_message_input")
                    )
                    Text("Priority", style = MaterialTheme.typography.labelLarge)
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        priorities.forEach { level ->
                            FilterChip(selected = priority == level, onClick = { priority = level }, label = { Text(level) })
                        }
                    }
                    Button(
                        onClick = {
                            viewModel.submitSupportTicket(subject, message, priority) {
                                subject = ""
                                message = ""
                                priority = "NORMAL"
                            }
                        },
                        enabled = subject.isNotBlank() && message.isNotBlank(),
                        modifier = Modifier.fillMaxWidth().testTag("submit_support_ticket_button")
                    ) {
                        Text("Submit Support Ticket")
                    }
                }
            }
        }
    }
}
