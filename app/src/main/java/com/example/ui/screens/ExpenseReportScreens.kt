package com.example.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.TrendingUp
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Assessment
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Receipt
import androidx.compose.material.icons.filled.TableChart
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DateRangePicker
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDateRangePickerState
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import coil.compose.SubcomposeAsyncImage
import com.example.core.export.ReportExporter
import com.example.core.finance.FinanceEngine
import com.example.core.media.MediaStorageHelper
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.ui.components.EmptyStateView
import com.example.ui.components.HeroBannerCard
import com.example.ui.components.IbkhaTopBar
import com.example.ui.navigation.AppRoute
import com.example.ui.theme.DangerRed
import com.example.ui.theme.EmeraldGreen
import com.example.ui.theme.MonoFontFamily
import com.example.ui.viewmodel.DateRangeFilter
import com.example.ui.viewmodel.MainViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ExpenseListScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val expenses by viewModel.expenses.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val canAddExpense = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.EXPENSES)
    val currency = biz?.currencyCode ?: "NGN"
    val fmt = SimpleDateFormat("dd MMM yyyy", Locale.getDefault())
    var selectedCategory by remember { mutableStateOf("ALL") }

    val cats = remember(expenses) { listOf("ALL") + expenses.map { it.categoryName }.distinct() }
    val filtered = remember(expenses, selectedCategory) {
        expenses.filter { selectedCategory == "ALL" || it.categoryName == selectedCategory }
    }
    val totalMinor = filtered.sumOf { it.amountMinor }

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Expenses",
                onBack = onBack,
                actions = {
                    IconButton(
                        onClick = {
                            viewModel.runWithExportQuota {
                                val rows = filtered.map { exp ->
                                    listOf(
                                        fmt.format(Date(exp.transactionDate)),
                                        exp.title,
                                        exp.categoryName,
                                        exp.paymentMethod,
                                        FinanceEngine.formatMoney(exp.amountMinor, currency)
                                    )
                                }
                                val file = ReportExporter.exportTablePdf(
                                    context = context,
                                    business = biz,
                                    title = "Operating Expenses Register",
                                    subtitle = "Category: $selectedCategory • ${filtered.size} entries",
                                    headers = listOf("Date", "Title", "Category", "Method", "Amount"),
                                    rows = rows,
                                    summaryHighlights = listOf(
                                        "ENTRIES" to "${filtered.size}",
                                        "TOTAL EXPENSES" to FinanceEngine.formatMoney(totalMinor, currency)
                                    ),
                                    columnWeights = listOf(0.18f, 0.30f, 0.20f, 0.14f, 0.18f),
                                    rightAlignedColumns = setOf(4)
                                )
                                ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Expenses Report PDF")
                            }
                        }
                    ) { Icon(Icons.Default.PictureAsPdf, contentDescription = "Export Expenses PDF") }
                    IconButton(
                        onClick = {
                            viewModel.runWithExportQuota {
                                val rows = filtered.map { exp ->
                                    listOf(
                                        fmt.format(Date(exp.transactionDate)),
                                        exp.title,
                                        exp.categoryName,
                                        exp.paymentMethod,
                                        exp.recordedBy,
                                        exp.description,
                                        FinanceEngine.minorToEditableString(exp.amountMinor).ifBlank { "0" }
                                    )
                                }
                                val file = ReportExporter.exportExcelXlsx(
                                    context = context,
                                    fileNamePrefix = "IBKHA_Expenses",
                                    sheetTitle = "Expenses",
                                    businessName = biz?.name ?: "IBKHABUDGET",
                                    subtitle = "Category: $selectedCategory • Currency: $currency",
                                    headers = listOf("Date", "Title", "Category", "Method", "Recorded By", "Notes", "Amount ($currency)"),
                                    rows = rows,
                                    numericColumns = setOf(6)
                                )
                                ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "Expenses Excel (.xlsx)")
                            }
                        }
                    ) { Icon(Icons.Default.TableChart, contentDescription = "Export Expenses Excel") }
                }
            )
        },
        floatingActionButton = {
            if (canAddExpense) {
                FloatingActionButton(onClick = { onNavigate(AppRoute.AddExpense) }, containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White) {
                    Icon(Icons.Default.Add, contentDescription = "Add Expense")
                }
            }
        }
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 16.dp)) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("Total Filtered Expenses", style = MaterialTheme.typography.labelSmall)
                    Text(FinanceEngine.formatMoney(totalMinor, currency), fontFamily = MonoFontFamily, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                cats.forEach { c ->
                    FilterChip(selected = selectedCategory == c, onClick = { selectedCategory = c }, label = { Text(c) })
                }
            }
            Spacer(modifier = Modifier.height(8.dp))
            if (filtered.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Default.Receipt,
                    title = "No Expenses Recorded",
                    description = "Track rent, fuel, electricity, salaries, and transport with receipt images.",
                    actionLabel = if (canAddExpense) "Add Expense" else null,
                    onAction = if (canAddExpense) { { onNavigate(AppRoute.AddExpense) } } else null
                )
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 84.dp)) {
                    items(filtered, key = { it.id }) { exp ->
                        Card(
                            modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.ExpenseDetail(exp.id)) },
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                        ) {
                            Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(exp.title, style = MaterialTheme.typography.titleMedium)
                                    Text("${exp.categoryName} • ${exp.paymentMethod} • ${fmt.format(Date(exp.transactionDate))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(FinanceEngine.formatMoney(exp.amountMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = DangerRed)
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddExpenseScreen(viewModel: MainViewModel, onSaved: () -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val expCats by viewModel.expenseCategories.collectAsStateWithLifecycle()

    val categories = expCats.map { it.name }.ifEmpty {
        listOf("Transportation", "Electricity", "Rent", "Staff Salaries", "Internet", "Maintenance", "Packaging", "Marketing", "Water Bills", "Fuel", "Other")
    }
    var title by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(categories.first()) }
    var catExpanded by remember { mutableStateOf(false) }
    var amountText by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var paymentMethod by remember { mutableStateOf("CASH") }
    var receiptImagePath by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val persisted = MediaStorageHelper.persistImage(context, uri, "receipts")
                if (persisted != null) {
                    receiptImagePath = persisted
                } else {
                    error = "Could not compress receipt photo. Please pick another image."
                }
            }
        }
    }

    Scaffold(topBar = { IbkhaTopBar(title = "Record Expense", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Expense Title *") }, singleLine = true, modifier = Modifier.fillMaxWidth())

            ExposedDropdownMenuBox(expanded = catExpanded, onExpandedChange = { catExpanded = !catExpanded }) {
                OutlinedTextField(
                    value = category,
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Category") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = catExpanded) },
                    modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                )
                ExposedDropdownMenu(expanded = catExpanded, onDismissRequest = { catExpanded = false }) {
                    categories.forEach { c -> DropdownMenuItem(text = { Text(c) }, onClick = { category = c; catExpanded = false }) }
                }
            }

            OutlinedTextField(
                value = amountText,
                onValueChange = { amountText = it },
                label = { Text("Amount (${biz?.currencyCode ?: "NGN"}) *") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("CASH", "TRANSFER", "CARD").forEach { m ->
                    FilterChip(selected = paymentMethod == m, onClick = { paymentMethod = m }, label = { Text(m) })
                }
            }
            OutlinedTextField(value = description, onValueChange = { description = it }, label = { Text("Description / Notes") }, modifier = Modifier.fillMaxWidth())

            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }) {
                Box(
                    modifier = Modifier.size(56.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.secondaryContainer),
                    contentAlignment = Alignment.Center
                ) {
                    val model = remember(receiptImagePath) { MediaStorageHelper.resolveCoilModel(receiptImagePath) }
                    if (model != null) {
                        SubcomposeAsyncImage(model = model, contentDescription = "Receipt", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    } else {
                        Icon(Icons.Default.Image, contentDescription = "Attach receipt")
                    }
                }
                Spacer(modifier = Modifier.width(12.dp))
                Text(if (receiptImagePath != null) "Receipt attached • Tap to change" else "Attach Receipt Photo (Optional)")
            }

            if (error != null) Text(error!!, color = DangerRed)
            Button(onClick = {
                val b = biz ?: return@Button
                val branchId = viewModel.preferences.value.activeBranchId ?: branches.firstOrNull()?.id ?: ""
                val amt = FinanceEngine.parseMajorToMinor(amountText)
                scope.launch {
                    val res = viewModel.opsRepo.recordExpense(
                        businessId = b.id,
                        branchId = branchId,
                        title = title,
                        categoryName = category,
                        amountMinor = amt,
                        description = description,
                        paymentMethod = paymentMethod,
                        transactionDate = System.currentTimeMillis(),
                        receiptImageUri = receiptImagePath,
                        recordedBy = activeOperatorName
                    )
                    withContext(Dispatchers.Main) {
                        res.onSuccess { onSaved() }.onFailure { error = it.message }
                    }
                }
            }, modifier = Modifier.fillMaxWidth().height(50.dp)) { Text("Save Expense") }
        }
    }
}

@Composable
fun ExpenseDetailScreen(viewModel: MainViewModel, expenseId: String, onBack: () -> Unit) {
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val bizId = biz?.id ?: return
    val currency = biz?.currencyCode ?: "NGN"
    val expense by viewModel.opsRepo.observeExpense(expenseId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())

    Scaffold(topBar = { IbkhaTopBar(title = "Expense Details", onBack = onBack) }) { innerPadding ->
        val exp = expense ?: return@Scaffold
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(exp.title, style = MaterialTheme.typography.headlineSmall)
                    Text(FinanceEngine.formatMoney(exp.amountMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = DangerRed)
                    Text("Category: ${exp.categoryName} • Method: ${exp.paymentMethod}")
                    Text("Date: ${fmt.format(Date(exp.transactionDate))}")
                    Text("Recorded by: ${exp.recordedBy}")
                    if (exp.description.isNotBlank()) Text("Note: ${exp.description}")
                }
            }
            val model = remember(exp.receiptImageUri) { MediaStorageHelper.resolveCoilModel(exp.receiptImageUri) }
            if (model != null) {
                SubcomposeAsyncImage(
                    model = model,
                    contentDescription = "Expense receipt",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxWidth().height(260.dp).clip(RoundedCornerShape(16.dp))
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReportsHubScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit
) {
    val context = LocalContext.current
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val metrics by viewModel.dashboardMetrics.collectAsStateWithLifecycle()
    val filter by viewModel.selectedFilter.collectAsStateWithLifecycle()
    val saleItems by viewModel.allSaleItems.collectAsStateWithLifecycle()
    val products by viewModel.products.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val isBusinessOwner by viewModel.isBusinessOwner.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val summary = metrics.periodSummary
    val exportLimit = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(entitlements.limits.monthlyExportLimit)
    val usedExports = prefs.currentMonthExportCount()
    var showCustomPicker by remember { mutableStateOf(false) }

    val topSelling = remember(saleItems) {
        saleItems.groupBy { it.productName }
            .map { (name, lines) -> name to lines.sumOf { it.quantity } }
            .sortedByDescending { it.second }
            .take(5)
    }

    val slowMoving = remember(products, saleItems) {
        val soldIds = saleItems.map { it.productId }.toSet()
        products.filter { it.id !in soldIds && it.quantity > 0.0 }.take(5)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item { Text("Financial Reports & Analytics", style = MaterialTheme.typography.headlineSmall) }

        item {
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DateRangeFilter.entries.forEach { f ->
                    FilterChip(
                        selected = filter == f,
                        onClick = {
                            if (f == DateRangeFilter.CUSTOM) showCustomPicker = true
                            else viewModel.setDateFilter(f)
                        },
                        label = { Text(f.label) }
                    )
                }
            }
        }

        item {
            HeroBannerCard {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("${filter.label} Net Profit", style = MaterialTheme.typography.labelLarge, color = Color(0xFFA7F3D0))
                    Text(
                        FinanceEngine.formatMoney(summary.netProfitMinor, currency),
                        fontFamily = MonoFontFamily,
                        style = MaterialTheme.typography.displaySmall,
                        color = Color.White
                    )
                    Text("Gross Margin: ${summary.grossMarginPercent}% • Net Margin: ${summary.netMarginPercent}%", style = MaterialTheme.typography.bodyMedium, color = Color(0xFFD1FAE5))
                }
            }
        }

        if (exportLimit != Int.MAX_VALUE) {
            item {
                Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${entitlements.effectivePlan.name} Monthly Exports", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                            Text("$usedExports / $exportLimit PDF & Excel exports used this month", style = MaterialTheme.typography.bodySmall)
                        }
                        if (isBusinessOwner) {
                            TextButton(onClick = { onNavigate(AppRoute.Subscriptions) }) {
                                Text("Upgrade")
                            }
                        }
                    }
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = {
                        viewModel.runWithExportQuota {
                            val file = ReportExporter.exportFinancialReportPdf(
                                context = context,
                                business = biz,
                                periodLabel = filter.label,
                                currencyCode = currency,
                                summary = summary,
                                rows = topSelling.map { "Top Item: ${it.first}" to "${it.second.toInt()} sold" }
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "IBKHABUDGET Financial Report")
                        }
                    },
                    modifier = Modifier.weight(1f).testTag("reports_export_pdf_button")
                ) {
                    Icon(Icons.Default.PictureAsPdf, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Export PDF")
                }
                OutlinedButton(
                    onClick = {
                        viewModel.runWithExportQuota {
                            val rows = listOf(
                                listOf("Gross Sales", FinanceEngine.minorToEditableString(summary.grossSalesMinor).ifBlank { "0" }),
                                listOf("Discounts", FinanceEngine.minorToEditableString(summary.discountsMinor).ifBlank { "0" }),
                                listOf("Refunds / Reversals", FinanceEngine.minorToEditableString(summary.refundsMinor).ifBlank { "0" }),
                                listOf("Net Sales", FinanceEngine.minorToEditableString(summary.netSalesMinor).ifBlank { "0" }),
                                listOf("Cost of Goods Sold (COGS)", FinanceEngine.minorToEditableString(summary.cogsMinor).ifBlank { "0" }),
                                listOf("Gross Profit (${summary.grossMarginPercent}%)", FinanceEngine.minorToEditableString(summary.grossProfitMinor).ifBlank { "0" }),
                                listOf("Operating Expenses", FinanceEngine.minorToEditableString(summary.operatingExpensesMinor).ifBlank { "0" }),
                                listOf("Net Profit (${summary.netMarginPercent}%)", FinanceEngine.minorToEditableString(summary.netProfitMinor).ifBlank { "0" }),
                                listOf("Stock Valuation", FinanceEngine.minorToEditableString(summary.stockValuationMinor).ifBlank { "0" }),
                                listOf("Cash Inflow", FinanceEngine.minorToEditableString(summary.totalCashInflowMinor).ifBlank { "0" }),
                                listOf("Cash Outflow", FinanceEngine.minorToEditableString(summary.totalCashOutflowMinor).ifBlank { "0" }),
                                listOf("Net Cash Position", FinanceEngine.minorToEditableString(summary.cashPositionMinor).ifBlank { "0" }),
                                listOf("Customer Receivables", FinanceEngine.minorToEditableString(summary.customerOutstandingDebtMinor).ifBlank { "0" }),
                                listOf("Supplier Payables", FinanceEngine.minorToEditableString(summary.supplierOutstandingDebtMinor).ifBlank { "0" })
                            ) + topSelling.map { listOf("Top Item: ${it.first} (${it.second.toInt()} sold)", it.second.toInt().toString()) }

                            val file = ReportExporter.exportExcelXlsx(
                                context = context,
                                fileNamePrefix = "IBKHA_Financials_${filter.name}",
                                sheetTitle = "Financial Report",
                                businessName = biz?.name ?: "IBKHABUDGET",
                                subtitle = "Period: ${filter.label} • Currency: $currency",
                                headers = listOf("Financial Metric", "Amount ($currency)"),
                                rows = rows,
                                numericColumns = setOf(1)
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "IBKHABUDGET Excel Report (.xlsx)")
                        }
                    },
                    modifier = Modifier.weight(1f).testTag("reports_export_excel_button")
                ) {
                    Icon(Icons.Default.Download, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Excel (.xlsx)")
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ReportLinkCard("Profit & Loss Statement", "Net sales, COGS, gross profit, expenses & net profit", Icons.AutoMirrored.Filled.TrendingUp) { onNavigate(AppRoute.ProfitLoss) }
                ReportLinkCard("Stock Valuation Report", "Inventory cost value vs retail value & potential margin", Icons.Default.Inventory) { onNavigate(AppRoute.StockValuation) }
                ReportLinkCard("Cash Flow Statement", "Actual cash, bank transfer & card inflows vs outflows", Icons.Default.AccountBalanceWallet) { onNavigate(AppRoute.CashFlow) }
                ReportLinkCard("Customer Debt Report", "Credit receivables, aging & overdue balances", Icons.Default.Assessment) { onNavigate(AppRoute.CustomerDebts) }
                ReportLinkCard("Supplier Payables Report", "Purchase bills & supplier settlements", Icons.Default.Assessment) { onNavigate(AppRoute.SupplierList) }
            }
        }

        if (topSelling.isNotEmpty()) {
            item { Text("Best-Selling Products", style = MaterialTheme.typography.titleMedium) }
            items(topSelling) { (name, qty) ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(name, style = MaterialTheme.typography.titleMedium)
                        Text("${qty.toInt()} sold", color = EmeraldGreen, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        if (slowMoving.isNotEmpty()) {
            item { Text("Slow-Moving Stock (No Sales Yet)", style = MaterialTheme.typography.titleMedium) }
            items(slowMoving, key = { it.id }) { p ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(p.name)
                        Text("${p.quantity} ${p.unit} on hand", color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                            viewModel.setCustomDateRange(start, end + 86_399_999L)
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
private fun ReportLinkCard(title: String, subtitle: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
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
fun ProfitLossScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val metrics by viewModel.dashboardMetrics.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val filter by viewModel.selectedFilter.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val s = metrics.periodSummary

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Profit & Loss (${filter.label})",
                onBack = onBack,
                actions = {
                    IconButton(onClick = {
                        viewModel.runWithExportQuota {
                            val file = ReportExporter.exportFinancialReportPdf(context, biz, filter.label, currency, s)
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Profit & Loss PDF")
                        }
                    }) { Icon(Icons.Default.PictureAsPdf, contentDescription = "Export P&L PDF") }
                    IconButton(onClick = {
                        viewModel.runWithExportQuota {
                            val rows = listOf(
                                listOf("Gross Sales", FinanceEngine.minorToEditableString(s.grossSalesMinor).ifBlank { "0" }),
                                listOf("Discounts", FinanceEngine.minorToEditableString(s.discountsMinor).ifBlank { "0" }),
                                listOf("Refunds", FinanceEngine.minorToEditableString(s.refundsMinor).ifBlank { "0" }),
                                listOf("Net Sales", FinanceEngine.minorToEditableString(s.netSalesMinor).ifBlank { "0" }),
                                listOf("Historical COGS", FinanceEngine.minorToEditableString(s.cogsMinor).ifBlank { "0" }),
                                listOf("Gross Profit", FinanceEngine.minorToEditableString(s.grossProfitMinor).ifBlank { "0" }),
                                listOf("Operating Expenses", FinanceEngine.minorToEditableString(s.operatingExpensesMinor).ifBlank { "0" }),
                                listOf("Net Profit", FinanceEngine.minorToEditableString(s.netProfitMinor).ifBlank { "0" })
                            )
                            val file = ReportExporter.exportExcelXlsx(
                                context = context,
                                fileNamePrefix = "IBKHA_ProfitLoss_${filter.name}",
                                sheetTitle = "Profit & Loss",
                                businessName = biz?.name ?: "IBKHABUDGET",
                                subtitle = "Period: ${filter.label} • Currency: $currency",
                                headers = listOf("Line Item", "Amount ($currency)"),
                                rows = rows,
                                numericColumns = setOf(1)
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "Profit & Loss Excel (.xlsx)")
                        }
                    }) { Icon(Icons.Default.TableChart, contentDescription = "Export P&L Excel") }
                }
            )
        }
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Accrual Accounting Statement (includes earned credit sales)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                    StatementRow("Gross Sales", FinanceEngine.formatMoney(s.grossSalesMinor, currency))
                    StatementRow("Less: Discounts", "-${FinanceEngine.formatMoney(s.discountsMinor, currency)}")
                    StatementRow("Less: Refunds / Reversals", "-${FinanceEngine.formatMoney(s.refundsMinor, currency)}")
                    HorizontalDivider()
                    StatementRow("Net Sales", FinanceEngine.formatMoney(s.netSalesMinor, currency), bold = true)
                    StatementRow("Less: Historical COGS", "-${FinanceEngine.formatMoney(s.cogsMinor, currency)}")
                    HorizontalDivider()
                    StatementRow("Gross Profit (${s.grossMarginPercent}%)", FinanceEngine.formatMoney(s.grossProfitMinor, currency), bold = true, color = EmeraldGreen)
                    StatementRow("Less: Operating Expenses", "-${FinanceEngine.formatMoney(s.operatingExpensesMinor, currency)}", color = DangerRed)
                    HorizontalDivider()
                    StatementRow("Net Profit (${s.netMarginPercent}%)", FinanceEngine.formatMoney(s.netProfitMinor, currency), bold = true, color = if (s.netProfitMinor >= 0) EmeraldGreen else DangerRed)
                }
            }
        }
    }
}

@Composable
fun StockValuationScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val products by viewModel.products.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val totalCost = products.sumOf { FinanceEngine.computeLineTotalMinor(it.purchasePriceMinor, it.quantity) }
    val totalRetail = products.sumOf { FinanceEngine.computeLineTotalMinor(it.sellingPriceMinor, it.quantity) }

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Stock Valuation",
                onBack = onBack,
                actions = {
                    IconButton(onClick = {
                        viewModel.runWithExportQuota {
                            val rows = products.map { p ->
                                val valMinor = FinanceEngine.computeLineTotalMinor(p.purchasePriceMinor, p.quantity)
                                listOf(
                                    p.name,
                                    p.sku,
                                    "${p.quantity} ${p.unit}",
                                    FinanceEngine.formatMoney(p.purchasePriceMinor, currency),
                                    FinanceEngine.formatMoney(valMinor, currency)
                                )
                            }
                            val file = ReportExporter.exportTablePdf(
                                context = context,
                                business = biz,
                                title = "Inventory Stock Valuation",
                                subtitle = "${products.size} active products • Currency: $currency",
                                headers = listOf("Product", "SKU", "Stock Qty", "Unit Cost", "Total Value"),
                                rows = rows,
                                summaryHighlights = listOf(
                                    "COST VALUE" to FinanceEngine.formatMoney(totalCost, currency),
                                    "RETAIL VALUE" to FinanceEngine.formatMoney(totalRetail, currency),
                                    "EST. MARGIN" to FinanceEngine.formatMoney(totalRetail - totalCost, currency)
                                ),
                                columnWeights = listOf(0.32f, 0.16f, 0.16f, 0.18f, 0.18f),
                                rightAlignedColumns = setOf(2, 3, 4)
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Stock Valuation PDF")
                        }
                    }) { Icon(Icons.Default.PictureAsPdf, contentDescription = "Export Stock PDF") }
                    IconButton(onClick = {
                        viewModel.runWithExportQuota {
                            val rows = products.map { p ->
                                val costVal = FinanceEngine.computeLineTotalMinor(p.purchasePriceMinor, p.quantity)
                                val retailVal = FinanceEngine.computeLineTotalMinor(p.sellingPriceMinor, p.quantity)
                                listOf(
                                    p.name,
                                    p.sku,
                                    p.categoryName,
                                    p.quantity.toString(),
                                    p.unit,
                                    FinanceEngine.minorToEditableString(p.purchasePriceMinor).ifBlank { "0" },
                                    FinanceEngine.minorToEditableString(p.sellingPriceMinor).ifBlank { "0" },
                                    FinanceEngine.minorToEditableString(costVal).ifBlank { "0" },
                                    FinanceEngine.minorToEditableString(retailVal).ifBlank { "0" }
                                )
                            }
                            val file = ReportExporter.exportExcelXlsx(
                                context = context,
                                fileNamePrefix = "IBKHA_Stock_Valuation",
                                sheetTitle = "Stock Valuation",
                                businessName = biz?.name ?: "IBKHABUDGET",
                                subtitle = "${products.size} products • Currency: $currency",
                                headers = listOf("Product", "SKU", "Category", "Quantity", "Unit", "Unit Cost ($currency)", "Selling Price ($currency)", "Cost Value ($currency)", "Retail Value ($currency)"),
                                rows = rows,
                                numericColumns = setOf(3, 5, 6, 7, 8)
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "Stock Valuation Excel (.xlsx)")
                        }
                    }) { Icon(Icons.Default.TableChart, contentDescription = "Export Stock Excel") }
                }
            )
        }
    ) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        StatementRow("Total Cost Valuation", FinanceEngine.formatMoney(totalCost, currency), bold = true)
                        StatementRow("Projected Retail Value", FinanceEngine.formatMoney(totalRetail, currency), bold = true)
                        StatementRow("Unrealized Gross Margin", FinanceEngine.formatMoney(totalRetail - totalCost, currency), bold = true, color = EmeraldGreen)
                    }
                }
            }
            items(products, key = { it.id }) { p ->
                val valMinor = FinanceEngine.computeLineTotalMinor(p.purchasePriceMinor, p.quantity)
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(p.name, style = MaterialTheme.typography.titleMedium)
                            Text("${p.quantity} ${p.unit} @ ${FinanceEngine.formatMoney(p.purchasePriceMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                        }
                        Text(FinanceEngine.formatMoney(valMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
fun CashFlowScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val metrics by viewModel.dashboardMetrics.collectAsStateWithLifecycle()
    val cashTx by viewModel.cashTransactions.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val s = metrics.periodSummary
    val fmt = remember { SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault()) }

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Cash Flow & Liquidity",
                onBack = onBack,
                actions = {
                    IconButton(onClick = {
                        viewModel.runWithExportQuota {
                            val rows = cashTx.take(100).map { tx ->
                                val sign = if (tx.direction == "INFLOW") "+" else "-"
                                listOf(
                                    fmt.format(Date(tx.createdAt)),
                                    tx.description,
                                    tx.sourceType,
                                    tx.paymentMethod,
                                    "$sign${FinanceEngine.formatMoney(tx.amountMinor, currency)}"
                                )
                            }
                            val file = ReportExporter.exportTablePdf(
                                context = context,
                                business = biz,
                                title = "Cash Flow Ledger",
                                subtitle = "Currency: $currency • ${rows.size} transactions",
                                headers = listOf("Date", "Description", "Source", "Method", "Amount"),
                                rows = rows,
                                summaryHighlights = listOf(
                                    "INFLOW" to FinanceEngine.formatMoney(s.totalCashInflowMinor, currency),
                                    "OUTFLOW" to FinanceEngine.formatMoney(s.totalCashOutflowMinor, currency),
                                    "NET CASH" to FinanceEngine.formatMoney(s.cashPositionMinor, currency)
                                ),
                                columnWeights = listOf(0.20f, 0.34f, 0.16f, 0.12f, 0.18f),
                                rightAlignedColumns = setOf(4)
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Cash Flow PDF")
                        }
                    }) { Icon(Icons.Default.PictureAsPdf, contentDescription = "Export Cash Flow PDF") }
                    IconButton(onClick = {
                        viewModel.runWithExportQuota {
                            val rows = cashTx.map { tx ->
                                val signedMinor = if (tx.direction == "INFLOW") tx.amountMinor else -tx.amountMinor
                                listOf(
                                    fmt.format(Date(tx.createdAt)),
                                    tx.direction,
                                    tx.sourceType,
                                    tx.paymentMethod,
                                    tx.description,
                                    FinanceEngine.minorToEditableString(signedMinor).ifBlank { "0" }
                                )
                            }
                            val file = ReportExporter.exportExcelXlsx(
                                context = context,
                                fileNamePrefix = "IBKHA_Cash_Flow",
                                sheetTitle = "Cash Flow",
                                businessName = biz?.name ?: "IBKHABUDGET",
                                subtitle = "Currency: $currency • ${rows.size} entries",
                                headers = listOf("Date", "Direction", "Source", "Method", "Description", "Signed Amount ($currency)"),
                                rows = rows,
                                numericColumns = setOf(5)
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "Cash Flow Excel (.xlsx)")
                        }
                    }) { Icon(Icons.Default.TableChart, contentDescription = "Export Cash Flow Excel") }
                }
            )
        }
    ) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatementRow("Cash Received", FinanceEngine.formatMoney(s.cashReceivedMinor, currency))
                        StatementRow("Bank Transfers Received", FinanceEngine.formatMoney(s.transferReceivedMinor, currency))
                        StatementRow("Card Payments Received", FinanceEngine.formatMoney(s.cardReceivedMinor, currency))
                        StatementRow("Total Cash Inflow", FinanceEngine.formatMoney(s.totalCashInflowMinor, currency), bold = true, color = EmeraldGreen)
                        StatementRow("Total Cash Outflow", "-${FinanceEngine.formatMoney(s.totalCashOutflowMinor, currency)}", color = DangerRed)
                        HorizontalDivider()
                        StatementRow("Net Cash Position", FinanceEngine.formatMoney(s.cashPositionMinor, currency), bold = true)
                    }
                }
            }
            items(cashTx.take(40), key = { it.id }) { tx ->
                val inflow = tx.direction == "INFLOW"
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(tx.description, style = MaterialTheme.typography.titleMedium)
                            Text("${tx.sourceType} • ${tx.paymentMethod}", style = MaterialTheme.typography.labelSmall)
                        }
                        Text(
                            "${if (inflow) "+" else "-"}${FinanceEngine.formatMoney(tx.amountMinor, currency)}",
                            fontFamily = MonoFontFamily,
                            fontWeight = FontWeight.Bold,
                            color = if (inflow) EmeraldGreen else DangerRed
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatementRow(label: String, value: String, bold: Boolean = false, color: Color = Color.Unspecified) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal)
        Text(value, fontFamily = MonoFontFamily, fontWeight = if (bold) FontWeight.Bold else FontWeight.Medium, color = color)
    }
}
