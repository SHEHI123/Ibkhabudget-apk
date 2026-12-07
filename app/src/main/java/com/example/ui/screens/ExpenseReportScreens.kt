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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.example.core.export.ReportExporter
import com.example.core.finance.FinanceEngine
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
    val expenses by viewModel.expenses.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val fmt = SimpleDateFormat("dd MMM yyyy", Locale.getDefault())
    var selectedCategory by remember { mutableStateOf("ALL") }

    val cats = remember(expenses) { listOf("ALL") + expenses.map { it.categoryName }.distinct() }
    val filtered = remember(expenses, selectedCategory) {
        expenses.filter { selectedCategory == "ALL" || it.categoryName == selectedCategory }
    }
    val totalMinor = filtered.sumOf { it.amountMinor }

    Scaffold(
        topBar = { IbkhaTopBar(title = "Expenses", onBack = onBack) },
        floatingActionButton = {
            FloatingActionButton(onClick = { onNavigate(AppRoute.AddExpense) }, containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White) {
                Icon(Icons.Default.Add, contentDescription = "Add Expense")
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
                    actionLabel = "Add Expense",
                    onAction = { onNavigate(AppRoute.AddExpense) }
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
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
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
    var receiptUri by remember { mutableStateOf<Uri?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) receiptUri = uri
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
                    if (receiptUri != null) AsyncImage(model = receiptUri, contentDescription = "Receipt", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    else Icon(Icons.Default.Image, contentDescription = "Attach receipt")
                }
                Spacer(modifier = Modifier.width(12.dp))
                Text("Attach Receipt Photo (Optional)")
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
                        receiptImageUri = receiptUri?.toString(),
                        recordedBy = user?.fullName ?: b.ownerName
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
            if (!exp.receiptImageUri.isNullOrBlank()) {
                AsyncImage(
                    model = exp.receiptImageUri,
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
    val currency = biz?.currencyCode ?: "NGN"
    val summary = metrics.periodSummary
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

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = {
                        val file = ReportExporter.exportFinancialReportPdf(
                            context = context,
                            businessName = biz?.name ?: "IBKHABUDGET",
                            periodLabel = filter.label,
                            currencyCode = currency,
                            summary = summary,
                            rows = topSelling.map { "Top Item: ${it.first}" to "${it.second.toInt()} sold" }
                        )
                        ReportExporter.shareFile(context, file, "application/pdf", "IBKHABUDGET Financial Report")
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.PictureAsPdf, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Export PDF")
                }
                OutlinedButton(
                    onClick = {
                        val file = ReportExporter.exportCsv(
                            context = context,
                            fileNamePrefix = "IBKHA_Financials_${filter.name}",
                            headers = listOf("Metric", "Amount ($currency)"),
                            rows = listOf(
                                listOf("Gross Sales", FinanceEngine.minorToEditableString(summary.grossSalesMinor).ifBlank { "0" }),
                                listOf("Discounts", FinanceEngine.minorToEditableString(summary.discountsMinor).ifBlank { "0" }),
                                listOf("Refunds", FinanceEngine.minorToEditableString(summary.refundsMinor).ifBlank { "0" }),
                                listOf("Net Sales", FinanceEngine.minorToEditableString(summary.netSalesMinor).ifBlank { "0" }),
                                listOf("COGS", FinanceEngine.minorToEditableString(summary.cogsMinor).ifBlank { "0" }),
                                listOf("Gross Profit", FinanceEngine.minorToEditableString(summary.grossProfitMinor).ifBlank { "0" }),
                                listOf("Operating Expenses", FinanceEngine.minorToEditableString(summary.operatingExpensesMinor).ifBlank { "0" }),
                                listOf("Net Profit", FinanceEngine.minorToEditableString(summary.netProfitMinor).ifBlank { "0" }),
                                listOf("Stock Valuation", FinanceEngine.minorToEditableString(summary.stockValuationMinor).ifBlank { "0" }),
                                listOf("Cash Position", FinanceEngine.minorToEditableString(summary.cashPositionMinor).ifBlank { "0" })
                            )
                        )
                        ReportExporter.shareFile(context, file, "text/csv", "Export CSV / Excel")
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Download, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("CSV / Excel")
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
    val metrics by viewModel.dashboardMetrics.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val filter by viewModel.selectedFilter.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val s = metrics.periodSummary

    Scaffold(topBar = { IbkhaTopBar(title = "Profit & Loss (${filter.label})", onBack = onBack) }) { innerPadding ->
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
    val products by viewModel.products.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val totalCost = products.sumOf { FinanceEngine.computeLineTotalMinor(it.purchasePriceMinor, it.quantity) }
    val totalRetail = products.sumOf { FinanceEngine.computeLineTotalMinor(it.sellingPriceMinor, it.quantity) }

    Scaffold(topBar = { IbkhaTopBar(title = "Stock Valuation", onBack = onBack) }) { innerPadding ->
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
    val metrics by viewModel.dashboardMetrics.collectAsStateWithLifecycle()
    val cashTx by viewModel.cashTransactions.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val s = metrics.periodSummary

    Scaffold(topBar = { IbkhaTopBar(title = "Cash Flow & Liquidity", onBack = onBack) }) { innerPadding ->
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
