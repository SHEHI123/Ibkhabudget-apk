package com.example.ui.screens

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.automirrored.filled.TrendingUp
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.AddBox
import androidx.compose.material.icons.filled.AttachMoney
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CreditScore
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PointOfSale
import androidx.compose.material.icons.filled.Receipt
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DateRangePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberDateRangePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.core.finance.FinanceEngine
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.ExpenseEntity
import com.example.data.local.entity.SaleEntity
import com.example.ui.components.EmptyStateView
import com.example.ui.components.HeroBannerCard
import com.example.ui.components.IbkhaLogoAvatar
import com.example.ui.components.InteractiveSalesChart
import com.example.ui.components.MetricTileCard
import com.example.ui.components.StatusPill
import com.example.ui.components.SyncStatusBadge
import com.example.ui.navigation.AppRoute
import com.example.ui.theme.DangerRed
import com.example.ui.theme.EmeraldContainer
import com.example.ui.theme.EmeraldGreen
import com.example.ui.theme.InfoTeal
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.OnEmeraldContainer
import com.example.ui.theme.WarningAmber
import com.example.ui.viewmodel.DashboardMetrics
import com.example.ui.viewmodel.DateRangeFilter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(
    business: BusinessEntity?,
    businessSettings: BusinessSettingsEntity? = null,
    metrics: DashboardMetrics,
    selectedFilter: DateRangeFilter,
    unreadNotifications: Int,
    pendingSyncCount: Int,
    recentSales: List<SaleEntity>,
    recentExpenses: List<ExpenseEntity>,
    currentRoleCode: String = "OWNER",
    activeOperatorName: String? = null,
    branches: List<BranchEntity> = emptyList(),
    activeBranchId: String? = null,
    branchFilterAll: Boolean = false,
    canViewAllBranches: Boolean = false,
    activeCashShiftOperator: String? = null,
    onSwitchBranch: (String) -> Unit = {},
    onToggleAllBranches: (Boolean) -> Unit = {},
    onEndOperatorShift: (() -> Unit)? = null,
    onSelectFilter: (DateRangeFilter) -> Unit,
    onSelectCustomRange: (Long, Long) -> Unit = { _, _ -> },
    onSyncNow: () -> Unit,
    onNavigate: (AppRoute) -> Unit
) {
    val currency = business?.currencyCode ?: "NGN"
    val summary = metrics.periodSummary
    val today = metrics.todaySummary
    val monthly = metrics.monthlySummary
    var showCustomPicker by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Branded Header
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { onNavigate(AppRoute.BusinessSelect) },
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IbkhaLogoAvatar(
                        logoUri = business?.logoUri,
                        businessName = business?.name ?: "IBKHABUDGET",
                        size = 42.dp,
                        cornerRadius = 12.dp
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = business?.name ?: "IBKHABUDGET",
                            style = MaterialTheme.typography.headlineSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${business?.category ?: "SME"} • $currency • ${RolePermissionHelper.roleLabel(currentRoleCode)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SyncStatusBadge(pendingCount = pendingSyncCount, onClick = onSyncNow)
                    Spacer(modifier = Modifier.width(6.dp))
                    IconButton(
                        onClick = { onNavigate(AppRoute.Notifications) },
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .testTag("notifications_button")
                    ) {
                        BadgedBox(
                            badge = {
                                if (unreadNotifications > 0) {
                                    Badge { Text(unreadNotifications.toString()) }
                                }
                            }
                        ) {
                            Icon(Icons.Default.Notifications, contentDescription = "Notifications")
                        }
                    }
                }
            }
        }

        if (!activeOperatorName.isNullOrBlank()) {
            item {
                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = EmeraldContainer)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Operator Shift: $activeOperatorName",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold,
                                color = OnEmeraldContainer
                            )
                            Text(
                                text = "Role: ${RolePermissionHelper.roleLabel(currentRoleCode)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = OnEmeraldContainer
                            )
                        }
                        if (onEndOperatorShift != null) {
                            TextButton(onClick = onEndOperatorShift) {
                                Text("End Shift", color = OnEmeraldContainer, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }

        if (branches.size > 1) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FilterChip(
                        selected = branchFilterAll,
                        onClick = {
                            if (canViewAllBranches) onToggleAllBranches(!branchFilterAll)
                            else onNavigate(AppRoute.Subscriptions)
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = if (canViewAllBranches) Icons.Default.Storefront else Icons.Default.Lock,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                        },
                        label = {
                            Text(if (canViewAllBranches) "All Branches" else "All Branches (Biz+)")
                        },
                        modifier = Modifier.testTag("dashboard_all_branches_chip")
                    )
                    branches.forEach { branch ->
                        val isSelected = !branchFilterAll && activeBranchId == branch.id
                        FilterChip(
                            selected = isSelected,
                            onClick = { onSwitchBranch(branch.id) },
                            label = { Text(branch.name) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = EmeraldContainer,
                                selectedLabelColor = OnEmeraldContainer
                            )
                        )
                    }
                }
            }
        }

        if (!activeCashShiftOperator.isNullOrBlank()) {
            item {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onNavigate(AppRoute.Pos) }
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Cash Drawer Open • $activeCashShiftOperator",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "POS & Z-Report →",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        }

        // Date Filter Strip
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                DateRangeFilter.entries.forEach { filter ->
                    FilterChip(
                        selected = selectedFilter == filter,
                        onClick = {
                            if (filter == DateRangeFilter.CUSTOM) showCustomPicker = true
                            else onSelectFilter(filter)
                        },
                        label = { Text(filter.label) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = Color.White
                        )
                    )
                }
            }
        }

        // Hero Financial Card
        item {
            HeroBannerCard {
                Column {
                    Text(
                        text = "${selectedFilter.label} Net Sales",
                        style = MaterialTheme.typography.labelLarge,
                        color = Color(0xFFA7F3D0)
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = FinanceEngine.formatMoney(summary.netSalesMinor, currency),
                        fontFamily = MonoFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 28.sp,
                        color = Color.White
                    )
                    Spacer(modifier = Modifier.height(14.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        HeroMiniStat("Gross Profit", FinanceEngine.formatMoney(summary.grossProfitMinor, currency, true))
                        HeroMiniStat("Expenses", FinanceEngine.formatMoney(summary.operatingExpensesMinor, currency, true))
                        HeroMiniStat("Net Profit", FinanceEngine.formatMoney(summary.netProfitMinor, currency, true))
                    }
                }
            }
        }

        // Sales Goal Progress Card
        val dailyTargetMinor = businessSettings?.dailySalesTargetMinor ?: 0L
        val monthlyTargetMinor = businessSettings?.monthlySalesTargetMinor ?: 0L
        if (dailyTargetMinor > 0L || monthlyTargetMinor > 0L) {
            item {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.testTag("sales_goal_progress_card")
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Sales Goal Progress", style = MaterialTheme.typography.titleMedium)
                            if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.SETTINGS)) {
                                TextButton(onClick = { onNavigate(AppRoute.BusinessSettings) }) {
                                    Text("Edit Targets")
                                }
                            }
                        }
                        if (dailyTargetMinor > 0L) {
                            SalesTargetProgressRow(
                                label = "Daily Target",
                                actualMinor = today.netSalesMinor,
                                targetMinor = dailyTargetMinor,
                                currency = currency
                            )
                        }
                        if (monthlyTargetMinor > 0L) {
                            SalesTargetProgressRow(
                                label = "Monthly Target",
                                actualMinor = monthly.netSalesMinor,
                                targetMinor = monthlyTargetMinor,
                                currency = currency
                            )
                        }
                    }
                }
            }
        }

        // 7-Day Sales Chart
        item {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("7-Day Sales Performance", style = MaterialTheme.typography.titleMedium)
                        if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.REPORTS)) {
                            Text(
                                text = "P&L →",
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.secondary,
                                modifier = Modifier.clickable { onNavigate(AppRoute.ProfitLoss) }
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    InteractiveSalesChart(points = metrics.chartPoints)
                }
            }
        }

        // Key Business Overview Grid
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    MetricTileCard(
                        label = stringResource(R.string.dash_cash_received),
                        value = FinanceEngine.formatMoney(summary.totalCashInflowMinor, currency, true),
                        icon = Icons.Default.AccountBalanceWallet,
                        accentColor = EmeraldGreen,
                        helperText = "Cash + Bank + Card",
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(AppRoute.CashFlow) }
                    )
                    MetricTileCard(
                        label = stringResource(R.string.dash_stock_value),
                        value = FinanceEngine.formatMoney(summary.stockValuationMinor, currency, true),
                        icon = Icons.Default.Inventory,
                        accentColor = InfoTeal,
                        helperText = "${metrics.totalProducts} products (${metrics.totalStockUnits.toInt()} units)",
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(AppRoute.StockValuation) }
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    MetricTileCard(
                        label = stringResource(R.string.dash_customer_debts),
                        value = FinanceEngine.formatMoney(summary.customerOutstandingDebtMinor, currency, true),
                        icon = Icons.Default.CreditScore,
                        accentColor = WarningAmber,
                        helperText = "Tap to collect",
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(AppRoute.CustomerDebts) }
                    )
                    MetricTileCard(
                        label = stringResource(R.string.dash_supplier_debts),
                        value = FinanceEngine.formatMoney(summary.supplierOutstandingDebtMinor, currency, true),
                        icon = Icons.Default.LocalShipping,
                        accentColor = DangerRed,
                        helperText = "Payables",
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(AppRoute.SupplierList) }
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    MetricTileCard(
                        label = stringResource(R.string.dash_low_stock),
                        value = metrics.lowStockCount.toString(),
                        icon = Icons.Default.Warning,
                        accentColor = WarningAmber,
                        helperText = "At/below min level",
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(AppRoute.ProductList) }
                    )
                    MetricTileCard(
                        label = stringResource(R.string.dash_out_of_stock),
                        value = metrics.outOfStockCount.toString(),
                        icon = Icons.Default.Warning,
                        accentColor = DangerRed,
                        helperText = "Needs restock",
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigate(AppRoute.Purchases) }
                    )
                }
            }
        }

        // Monthly Summary Strip
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text("Monthly Revenue", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                        Text(
                            FinanceEngine.formatMoney(monthly.netSalesMinor, currency, true),
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                    Column {
                        Text("Monthly Expenses", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                        Text(
                            FinanceEngine.formatMoney(monthly.operatingExpensesMinor, currency, true),
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text("Monthly Profit", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                        Text(
                            FinanceEngine.formatMoney(monthly.netProfitMinor, currency, true),
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = EmeraldGreen
                        )
                    }
                }
            }
        }

        // Quick Actions Module Hub
        item {
            Text(stringResource(R.string.dash_quick_actions), style = MaterialTheme.typography.titleMedium)
            Spacer(modifier = Modifier.height(10.dp))
            val allActions = listOf(
                Triple("POS Sale", Icons.Default.PointOfSale, AppRoute.Pos) to AppPermission.POS,
                Triple("Add Product", Icons.Default.AddBox, AppRoute.AddEditProduct(null)) to AppPermission.INVENTORY,
                Triple("Add Expense", Icons.Default.Receipt, AppRoute.AddExpense) to AppPermission.EXPENSES,
                Triple("Purchases", Icons.Default.ShoppingCart, AppRoute.Purchases) to AppPermission.PURCHASES,
                Triple("Customers", Icons.Default.Group, AppRoute.CustomerList) to AppPermission.CUSTOMERS,
                Triple("Debts", Icons.Default.CreditScore, AppRoute.CustomerDebts) to AppPermission.CUSTOMERS,
                Triple("Suppliers", Icons.Default.LocalShipping, AppRoute.SupplierList) to AppPermission.SUPPLIERS,
                Triple("Sales Log", Icons.Default.History, AppRoute.SalesHistory) to AppPermission.POS,
                Triple("Expenses", Icons.AutoMirrored.Filled.ReceiptLong, AppRoute.ExpenseList) to AppPermission.EXPENSES,
                Triple("Staff", Icons.Default.Badge, AppRoute.StaffManagement) to AppPermission.STAFF,
                Triple("P&L Report", Icons.AutoMirrored.Filled.TrendingUp, AppRoute.ProfitLoss) to AppPermission.REPORTS,
                Triple("Plans", Icons.Default.AttachMoney, AppRoute.Subscriptions) to AppPermission.BILLING
            )
            val actions = allActions
                .filter { (_, perm) -> RolePermissionHelper.hasPermission(currentRoleCode, perm) }
                .map { it.first }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                actions.chunked(4).forEach { rowItems ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        rowItems.forEach { (label, icon, route) ->
                            QuickActionTile(
                                label = label,
                                icon = icon,
                                onClick = { onNavigate(route) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
        }

        // Recent Activity
        item {
            Text(stringResource(R.string.dash_recent_activity), style = MaterialTheme.typography.titleMedium)
        }

        if (recentSales.isEmpty() && recentExpenses.isEmpty()) {
            item {
                val canAddProduct = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.INVENTORY)
                EmptyStateView(
                    icon = Icons.Default.BarChart,
                    title = "No Transactions Yet",
                    description = "Add your products and complete your first POS sale or expense entry to see real-time profit analytics.",
                    actionLabel = if (canAddProduct) "Add First Product" else null,
                    onAction = if (canAddProduct) { { onNavigate(AppRoute.AddEditProduct(null)) } } else null
                )
            }
        } else {
            val fmt = SimpleDateFormat("dd MMM, HH:mm", Locale.getDefault())
            items(recentSales.take(5), key = { "s_${it.id}" }) { sale ->
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onNavigate(AppRoute.SaleDetail(sale.id)) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.PointOfSale, contentDescription = null, tint = EmeraldGreen)
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${sale.invoiceNumber} • ${sale.customerName}", style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${sale.paymentMethod} • ${sale.status} • ${fmt.format(Date(sale.createdAt))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Text(
                            text = "+${FinanceEngine.formatMoney(sale.totalMinor, currency)}",
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = if (sale.status == "REVERSED") DangerRed else EmeraldGreen
                        )
                    }
                }
            }
            items(recentExpenses.take(3), key = { "e_${it.id}" }) { exp ->
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onNavigate(AppRoute.ExpenseDetail(exp.id)) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.Receipt, contentDescription = null, tint = DangerRed)
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(exp.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${exp.categoryName} • ${fmt.format(Date(exp.transactionDate))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Text(
                            text = "-${FinanceEngine.formatMoney(exp.amountMinor, currency)}",
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = DangerRed
                        )
                    }
                }
            }
        }
    }

    if (showCustomPicker) {
        val pickerState = rememberDateRangePickerState()
        DatePickerDialog(
            onDismissRequest = { showCustomPicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        val start = pickerState.selectedStartDateMillis
                        val end = pickerState.selectedEndDateMillis ?: start
                        if (start != null && end != null) {
                            onSelectCustomRange(start, end + 86_399_999L)
                        }
                        showCustomPicker = false
                    },
                    enabled = pickerState.selectedStartDateMillis != null
                ) { Text("Apply") }
            },
            dismissButton = {
                TextButton(onClick = { showCustomPicker = false }) { Text("Cancel") }
            }
        ) {
            DateRangePicker(state = pickerState, modifier = Modifier.height(420.dp))
        }
    }
}

@Composable
private fun HeroMiniStat(label: String, value: String) {
    Column {
        Text(label, style = MaterialTheme.typography.labelSmall, color = Color(0xFFD1FAE5))
        Text(
            text = value,
            fontFamily = MonoFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 14.sp,
            color = Color.White
        )
    }
}

@Composable
private fun QuickActionTile(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier
            .clickable(onClick = onClick)
            .minimumInteractiveComponentSize(),
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp
    ) {
        Column(
            modifier = Modifier.padding(vertical = 12.dp, horizontal = 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(22.dp)
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun SalesTargetProgressRow(
    label: String,
    actualMinor: Long,
    targetMinor: Long,
    currency: String
) {
    val safeTarget = targetMinor.coerceAtLeast(1L)
    val rawPct = ((actualMinor.toDouble() / safeTarget.toDouble()) * 100.0).toInt().coerceAtLeast(0)
    val progress = (actualMinor.toFloat() / safeTarget.toFloat()).coerceIn(0f, 1f)
    val reached = actualMinor >= targetMinor
    val remaining = (targetMinor - actualMinor).coerceAtLeast(0L)

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            StatusPill(
                text = if (reached) "Target Reached" else "$rawPct% achieved",
                containerColor = if (reached) EmeraldContainer else MaterialTheme.colorScheme.surfaceVariant,
                contentColor = if (reached) OnEmeraldContainer else MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Text(
            text = "${FinanceEngine.formatMoney(actualMinor, currency)} / ${FinanceEngine.formatMoney(targetMinor, currency)}",
            fontFamily = MonoFontFamily,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Bold
        )
        LinearProgressIndicator(
            progress = { progress },
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(999.dp)),
            color = EmeraldGreen,
            trackColor = MaterialTheme.colorScheme.surfaceVariant
        )
        Text(
            text = if (reached) {
                "Surpassed by ${FinanceEngine.formatMoney(actualMinor - targetMinor, currency)}"
            } else {
                "${FinanceEngine.formatMoney(remaining, currency)} remaining"
            },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
