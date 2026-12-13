package com.example.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CreditScore
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.TableChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.export.ReportExporter
import com.example.core.finance.FinanceEngine
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.data.repository.PurchaseLineRequest
import com.example.ui.components.EmptyStateView
import com.example.ui.components.IbkhaTopBar
import com.example.ui.components.StatusPill
import com.example.ui.navigation.AppRoute
import com.example.ui.theme.DangerRed
import com.example.ui.theme.DangerRedContainer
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PurchasesScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit,
    onBack: () -> Unit
) {
    val purchases by viewModel.purchases.collectAsStateWithLifecycle()
    val suppliers by viewModel.suppliers.collectAsStateWithLifecycle()
    val products by viewModel.products.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val canCreatePurchase = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.PURCHASES)
    val currency = business?.currencyCode ?: "NGN"

    var showCreate by remember { mutableStateOf(false) }
    var selectedSupId by remember { mutableStateOf<String?>(null) }
    var selectedSupName by remember { mutableStateOf("General Supplier") }
    var supExpanded by remember { mutableStateOf(false) }

    var pickedProduct by remember(products) { mutableStateOf(products.firstOrNull()) }
    var prodExpanded by remember { mutableStateOf(false) }
    var qtyText by remember { mutableStateOf("10") }
    var costText by remember(products) {
        mutableStateOf(products.firstOrNull()?.let { FinanceEngine.minorToEditableString(it.purchasePriceMinor) } ?: "")
    }
    var paidText by remember { mutableStateOf("") }
    var payMethod by remember { mutableStateOf("CASH") }
    val draftLines = remember { mutableStateListOf<PurchaseLineRequest>() }

    Scaffold(
        topBar = { IbkhaTopBar(title = "Purchases & Stock-In", onBack = onBack) },
        floatingActionButton = {
            if (canCreatePurchase) {
                FloatingActionButton(
                    onClick = { showCreate = true },
                    containerColor = MaterialTheme.colorScheme.secondary,
                    contentColor = Color.White
                ) { Icon(Icons.Default.Add, contentDescription = "New Purchase") }
            }
        }
    ) { innerPadding ->
        if (purchases.isEmpty()) {
            EmptyStateView(
                icon = Icons.Default.ShoppingCart,
                title = "No Purchases Recorded",
                description = "Record stock-in purchase orders from suppliers to update inventory and track payables.",
                actionLabel = if (canCreatePurchase) "Create Purchase Order" else null,
                onAction = if (canCreatePurchase) { { showCreate = true } } else null,
                modifier = Modifier.padding(innerPadding)
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(innerPadding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(purchases, key = { it.id }) { po ->
                    Card(
                        modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.PurchaseDetail(po.id)) },
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("${po.invoiceNumber} • ${po.supplierName}", style = MaterialTheme.typography.titleMedium)
                                Text("Status: ${po.status} • Paid: ${FinanceEngine.formatMoney(po.amountPaidMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                            }
                            Text(FinanceEngine.formatMoney(po.totalMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }

    if (showCreate) {
        AlertDialog(
            onDismissRequest = { showCreate = false },
            title = { Text("New Purchase Order") },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    ExposedDropdownMenuBox(expanded = supExpanded, onExpandedChange = { supExpanded = !supExpanded }) {
                        OutlinedTextField(
                            value = selectedSupName,
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Supplier") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = supExpanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                        )
                        ExposedDropdownMenu(expanded = supExpanded, onDismissRequest = { supExpanded = false }) {
                            DropdownMenuItem(text = { Text("General Supplier") }, onClick = { selectedSupId = null; selectedSupName = "General Supplier"; supExpanded = false })
                            suppliers.forEach { s ->
                                DropdownMenuItem(text = { Text(s.name) }, onClick = { selectedSupId = s.id; selectedSupName = s.name; supExpanded = false })
                            }
                        }
                    }

                    ExposedDropdownMenuBox(expanded = prodExpanded, onExpandedChange = { prodExpanded = !prodExpanded }) {
                        OutlinedTextField(
                            value = pickedProduct?.name ?: "Select Product",
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Product") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = prodExpanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                        )
                        ExposedDropdownMenu(expanded = prodExpanded, onDismissRequest = { prodExpanded = false }) {
                            products.forEach { p ->
                                DropdownMenuItem(text = { Text(p.name) }, onClick = {
                                    pickedProduct = p
                                    costText = FinanceEngine.minorToEditableString(p.purchasePriceMinor)
                                    prodExpanded = false
                                })
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = qtyText, onValueChange = { qtyText = it }, label = { Text("Qty") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(1f))
                        OutlinedTextField(value = costText, onValueChange = { costText = it }, label = { Text("Unit Cost") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(1f))
                    }
                    OutlinedButton(onClick = {
                        val p = pickedProduct ?: return@OutlinedButton
                        val q = qtyText.toDoubleOrNull() ?: 0.0
                        val c = FinanceEngine.parseMajorToMinor(costText)
                        if (q > 0) draftLines.add(PurchaseLineRequest(p.id, q, c))
                    }, modifier = Modifier.fillMaxWidth()) { Text("Add Line (${draftLines.size} added)") }

                    val total = draftLines.sumOf { FinanceEngine.computeLineTotalMinor(it.unitPurchasePriceMinor, it.quantity) }
                    Text("Total: ${FinanceEngine.formatMoney(total, currency)}", fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = paidText, onValueChange = { paidText = it }, label = { Text("Amount Paid (0 for Credit)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("CASH", "TRANSFER").forEach { m ->
                            FilterChip(selected = payMethod == m, onClick = { payMethod = m }, label = { Text(m) })
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = draftLines.isNotEmpty(),
                    onClick = {
                        val paidMinor = FinanceEngine.parseMajorToMinor(paidText)
                        viewModel.recordPurchase(
                            supplierId = selectedSupId,
                            supplierName = selectedSupName,
                            lines = draftLines.toList(),
                            discountMinor = 0L,
                            taxMinor = 0L,
                            amountPaidMinor = paidMinor,
                            paymentMethod = payMethod,
                            notes = ""
                        ) {
                            draftLines.clear()
                            showCreate = false
                        }
                    }
                ) { Text("Confirm Stock-In") }
            },
            dismissButton = { TextButton(onClick = { showCreate = false }) { Text("Cancel") } }
        )
    }
}

@Composable
fun PurchaseDetailScreen(viewModel: MainViewModel, purchaseId: String, onBack: () -> Unit) {
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val bizId = biz?.id ?: return
    val currency = biz?.currencyCode ?: "NGN"
    val purchase by viewModel.opsRepo.observePurchase(purchaseId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val items by viewModel.opsRepo.observePurchaseItems(purchaseId, bizId).collectAsStateWithLifecycle(initialValue = emptyList())

    Scaffold(topBar = { IbkhaTopBar(title = purchase?.invoiceNumber ?: "Purchase Detail", onBack = onBack) }) { innerPadding ->
        val po = purchase ?: return@Scaffold
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Supplier: ${po.supplierName}", style = MaterialTheme.typography.titleMedium)
                        Text("Total: ${FinanceEngine.formatMoney(po.totalMinor, currency)}", fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                        Text("Paid: ${FinanceEngine.formatMoney(po.amountPaidMinor, currency)} • Due: ${FinanceEngine.formatMoney(po.balanceDueMinor, currency)}")
                    }
                }
            }
            items(items, key = { it.id }) { line ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("${line.productName} x${line.quantity}")
                        Text(FinanceEngine.formatMoney(line.lineTotalMinor, currency), fontFamily = MonoFontFamily)
                    }
                }
            }
        }
    }
}

@Composable
fun CustomerListScreen(viewModel: MainViewModel, onNavigate: (AppRoute) -> Unit, onBack: () -> Unit) {
    val customers by viewModel.customers.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val canAddCustomer = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.CUSTOMERS)
    val currency = biz?.currencyCode ?: "NGN"
    var search by remember { mutableStateOf("") }

    Scaffold(
        topBar = { IbkhaTopBar(title = "Customers", onBack = onBack) },
        floatingActionButton = {
            if (canAddCustomer) {
                FloatingActionButton(onClick = { onNavigate(AppRoute.AddCustomer) }, containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White) {
                    Icon(Icons.Default.PersonAdd, contentDescription = "Add Customer")
                }
            }
        }
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 16.dp)) {
            OutlinedTextField(value = search, onValueChange = { search = it }, placeholder = { Text("Search customer...") }, leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Spacer(modifier = Modifier.height(10.dp))
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(customers.filter { search.isBlank() || it.fullName.contains(search, true) }, key = { it.id }) { cust ->
                    val owed = debts.filter { it.debt.customerId == cust.id }.sumOf { it.outstandingMinor }
                    Card(
                        modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.CustomerDetail(cust.id)) },
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(cust.fullName, style = MaterialTheme.typography.titleMedium)
                                Text(cust.phone.ifBlank { cust.email.ifBlank { "No contact" } }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (owed > 0L) {
                                Text(FinanceEngine.formatMoney(owed, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = WarningAmber)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AddCustomerScreen(viewModel: MainViewModel, onSaved: () -> Unit, onBack: () -> Unit) {
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    var fullName by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = "Add Customer", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Full Name *") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone Number") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = address, onValueChange = { address = it }, label = { Text("Address") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("Notes") }, modifier = Modifier.fillMaxWidth())
            if (error != null) Text(error!!, color = DangerRed)
            Button(onClick = {
                val bizId = biz?.id ?: return@Button
                scope.launch {
                    val res = viewModel.opsRepo.createCustomer(bizId, fullName, phone, address, email, notes)
                    withContext(Dispatchers.Main) {
                        res.onSuccess { onSaved() }
                            .onFailure { error = it.message }
                    }
                }
            }, modifier = Modifier.fillMaxWidth().height(50.dp)) { Text("Save Customer") }
        }
    }
}

@Composable
fun CustomerDetailScreen(viewModel: MainViewModel, customerId: String, onNavigate: (AppRoute) -> Unit, onBack: () -> Unit) {
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val bizId = biz?.id ?: return
    val currency = biz?.currencyCode ?: "NGN"
    val customer by viewModel.opsRepo.observeCustomer(customerId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val sales by viewModel.sales.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()

    val custSales = sales.filter { it.customerId == customerId && it.status != "REVERSED" }
    val custDebts = debts.filter { it.debt.customerId == customerId }
    val totalPurchases = custSales.sumOf { it.totalMinor }
    val outstanding = custDebts.sumOf { it.outstandingMinor }

    Scaffold(topBar = { IbkhaTopBar(title = customer?.fullName ?: "Customer", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(customer?.phone ?: "", style = MaterialTheme.typography.bodyMedium)
                        Text("Total Purchases: ${FinanceEngine.formatMoney(totalPurchases, currency)}", fontWeight = FontWeight.SemiBold)
                        Text("Outstanding Debt: ${FinanceEngine.formatMoney(outstanding, currency)}", color = if (outstanding > 0) WarningAmber else EmeraldGreen, fontWeight = FontWeight.Bold)
                        Spacer(modifier = Modifier.height(6.dp))
                        Button(onClick = { onNavigate(AppRoute.CustomerStatement(customerId)) }, modifier = Modifier.fillMaxWidth()) {
                            Text("View & Share Statement")
                        }
                    }
                }
            }
            item { Text("Credit & Debt Records", style = MaterialTheme.typography.titleMedium) }
            items(custDebts, key = { it.debt.id }) { item ->
                Card(
                    modifier = Modifier.fillMaxWidth().clickable { if (item.outstandingMinor > 0L) onNavigate(AppRoute.DebtPayment(item.debt.id)) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(modifier = Modifier.padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column {
                            Text("Invoice ${item.debt.invoiceNumber}", style = MaterialTheme.typography.titleMedium)
                            Text("Original: ${FinanceEngine.formatMoney(item.debt.originalAmountMinor, currency)} • Paid: ${FinanceEngine.formatMoney(item.paidMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                        }
                        Text(FinanceEngine.formatMoney(item.outstandingMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = if (item.outstandingMinor > 0) DangerRed else EmeraldGreen)
                    }
                }
            }
        }
    }
}

@Composable
fun CustomerDebtsScreen(viewModel: MainViewModel, onNavigate: (AppRoute) -> Unit, onBack: () -> Unit) {
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val fmt = SimpleDateFormat("dd MMM yyyy", Locale.getDefault())

    Scaffold(topBar = { IbkhaTopBar(title = "Customer Debts", onBack = onBack) }) { innerPadding ->
        if (debts.isEmpty()) {
            EmptyStateView(
                icon = Icons.Default.CreditScore,
                title = "No Customer Debts",
                description = "Credit and partial-payment POS sales automatically create immutable debt records here.",
                modifier = Modifier.padding(innerPadding)
            )
        } else {
            LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(debts, key = { it.debt.id }) { item ->
                    Card(
                        modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.DebtPayment(item.debt.id)) },
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("${item.debt.customerName} (${item.debt.invoiceNumber})", style = MaterialTheme.typography.titleMedium)
                                Text("Orig: ${FinanceEngine.formatMoney(item.debt.originalAmountMinor, currency)} • Paid: ${FinanceEngine.formatMoney(item.paidMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                                item.debt.dueDate?.let {
                                    Text("Due: ${fmt.format(Date(it))}", style = MaterialTheme.typography.labelSmall)
                                }
                                if (item.isOverdue) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    StatusPill("OVERDUE", DangerRedContainer, DangerRed)
                                } else if (item.outstandingMinor == 0L) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    StatusPill("SETTLED", EmeraldContainer, OnEmeraldContainer)
                                }
                            }
                            Text(
                                FinanceEngine.formatMoney(item.outstandingMinor, currency),
                                fontFamily = MonoFontFamily,
                                fontWeight = FontWeight.Bold,
                                color = if (item.outstandingMinor > 0L) DangerRed else EmeraldGreen
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun DebtPaymentScreen(viewModel: MainViewModel, debtId: String, onDone: () -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"

    val item = debts.firstOrNull { it.debt.id == debtId }
    var amountText by remember(item) { mutableStateOf(item?.let { FinanceEngine.minorToEditableString(it.outstandingMinor) } ?: "") }
    var payMethod by remember { mutableStateOf("CASH") }
    var notes by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = "Record Debt Payment", onBack = onBack) }) { innerPadding ->
        if (item == null) return@Scaffold
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(item.debt.customerName, style = MaterialTheme.typography.titleLarge)
                    Text("Original Debt: ${FinanceEngine.formatMoney(item.debt.originalAmountMinor, currency)}")
                    Text("Total Paid: ${FinanceEngine.formatMoney(item.paidMinor, currency)}")
                    Text("Outstanding Balance: ${FinanceEngine.formatMoney(item.outstandingMinor, currency)}", fontWeight = FontWeight.Bold, color = DangerRed)
                }
            }
            OutlinedTextField(
                value = amountText,
                onValueChange = { amountText = it },
                label = { Text("Payment Amount ($currency)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("CASH", "TRANSFER", "CARD").forEach { m ->
                    FilterChip(selected = payMethod == m, onClick = { payMethod = m }, label = { Text(m) })
                }
            }
            OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("Notes / Reference") }, modifier = Modifier.fillMaxWidth())
            if (error != null) Text(error!!, color = DangerRed)
            Button(
                onClick = {
                    val b = biz ?: return@Button
                    val branchId = viewModel.preferences.value.activeBranchId ?: branches.firstOrNull()?.id ?: ""
                    val amt = FinanceEngine.parseMajorToMinor(amountText)
                    scope.launch {
                        val res = viewModel.opsRepo.recordDebtPayment(
                            businessId = b.id,
                            branchId = branchId,
                            debtId = debtId,
                            amountMinor = amt,
                            paymentMethod = payMethod,
                            notes = notes,
                            recordedBy = activeOperatorName
                        )
                        withContext(Dispatchers.Main) {
                            res.onSuccess { payment ->
                                viewModel.showMessage("Receipt ${payment.receiptNumber} recorded")
                                onDone()
                            }.onFailure { error = it.message }
                        }
                    }
                },
                enabled = item.outstandingMinor > 0L,
                modifier = Modifier.fillMaxWidth().height(50.dp)
            ) { Text("Record Payment & Generate Receipt") }

            OutlinedButton(
                onClick = {
                    val reminder = "Hello ${item.debt.customerName}, gentle reminder from ${biz?.name ?: "our store"}: your outstanding balance on ${item.debt.invoiceNumber} is ${FinanceEngine.formatMoney(item.outstandingMinor, currency)}. Thank you!"
                    ReportExporter.shareTextOnWhatsAppOrChooser(context, reminder)
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(Icons.Default.Share, contentDescription = null)
                Spacer(modifier = Modifier.width(6.dp))
                Text("Send Payment Reminder")
            }
        }
    }
}

@Composable
fun CustomerStatementScreen(viewModel: MainViewModel, customerId: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val customers by viewModel.customers.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val payments by viewModel.debtPayments.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"

    val cust = customers.firstOrNull { it.id == customerId }
    val custDebts = debts.filter { it.debt.customerId == customerId }
    val custPayments = payments.filter { it.customerId == customerId }
    val totalCharged = custDebts.sumOf { it.debt.originalAmountMinor }
    val totalPaid = custPayments.sumOf { it.amountMinor }
    val balance = custDebts.sumOf { it.outstandingMinor }

    Scaffold(topBar = { IbkhaTopBar(title = "Customer Statement", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(cust?.fullName ?: "Customer", style = MaterialTheme.typography.titleLarge)
                        Text("Total Credit Charges: ${FinanceEngine.formatMoney(totalCharged, currency)}")
                        Text("Total Repayments: ${FinanceEngine.formatMoney(totalPaid, currency)}", color = EmeraldGreen)
                        Text("Net Outstanding: ${FinanceEngine.formatMoney(balance, currency)}", fontWeight = FontWeight.Bold, color = DangerRed)
                        Spacer(modifier = Modifier.height(6.dp))
                        Button(onClick = {
                            val msg = "Statement for ${cust?.fullName} (${biz?.name}): Charged ${FinanceEngine.formatMoney(totalCharged, currency)}, Paid ${FinanceEngine.formatMoney(totalPaid, currency)}, Balance ${FinanceEngine.formatMoney(balance, currency)}."
                            ReportExporter.shareTextOnWhatsAppOrChooser(context, msg, cust?.phone)
                        }, modifier = Modifier.fillMaxWidth()) { Text("Share Statement") }
                        Spacer(modifier = Modifier.height(4.dp))
                        val fmt = remember { SimpleDateFormat("dd MMM yyyy", Locale.getDefault()) }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    viewModel.runWithExportQuota {
                                        val debtRows = custDebts.map { d ->
                                            listOf(
                                                d.debt.invoiceNumber,
                                                fmt.format(Date(d.debt.createdAt)),
                                                FinanceEngine.formatMoney(d.debt.originalAmountMinor, currency),
                                                FinanceEngine.formatMoney(d.paidMinor, currency),
                                                FinanceEngine.formatMoney(d.outstandingMinor, currency)
                                            )
                                        }
                                        val file = ReportExporter.exportTablePdf(
                                            context = context,
                                            business = biz,
                                            title = "Customer Account Statement",
                                            subtitle = "Customer: ${cust?.fullName ?: "Customer"} ${cust?.phone?.takeIf { it.isNotBlank() }?.let { "• $it" } ?: ""}",
                                            headers = listOf("Invoice", "Date", "Charged", "Paid", "Balance"),
                                            rows = debtRows,
                                            summaryHighlights = listOf(
                                                "CHARGED" to FinanceEngine.formatMoney(totalCharged, currency),
                                                "REPAID" to FinanceEngine.formatMoney(totalPaid, currency),
                                                "BALANCE DUE" to FinanceEngine.formatMoney(balance, currency)
                                            ),
                                            columnWeights = listOf(0.22f, 0.22f, 0.19f, 0.19f, 0.18f),
                                            rightAlignedColumns = setOf(2, 3, 4)
                                        )
                                        ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Customer Statement PDF")
                                    }
                                },
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(Icons.Default.PictureAsPdf, contentDescription = null)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Export PDF")
                            }
                            OutlinedButton(
                                onClick = {
                                    viewModel.runWithExportQuota {
                                        val rows = custDebts.map { d ->
                                            listOf(
                                                d.debt.invoiceNumber,
                                                fmt.format(Date(d.debt.createdAt)),
                                                if (d.isOverdue) "OVERDUE" else if (d.outstandingMinor == 0L) "SETTLED" else "OPEN",
                                                FinanceEngine.minorToEditableString(d.debt.originalAmountMinor).ifBlank { "0" },
                                                FinanceEngine.minorToEditableString(d.paidMinor).ifBlank { "0" },
                                                FinanceEngine.minorToEditableString(d.outstandingMinor).ifBlank { "0" }
                                            )
                                        }
                                        val file = ReportExporter.exportExcelXlsx(
                                            context = context,
                                            fileNamePrefix = "IBKHA_Statement_${cust?.fullName ?: "Customer"}",
                                            sheetTitle = "Customer Statement",
                                            businessName = biz?.name ?: "IBKHABUDGET",
                                            subtitle = "Customer: ${cust?.fullName ?: "Customer"} • Currency: $currency",
                                            headers = listOf("Invoice", "Date", "Status", "Charged ($currency)", "Paid ($currency)", "Outstanding ($currency)"),
                                            rows = rows,
                                            numericColumns = setOf(3, 4, 5)
                                        )
                                        ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "Customer Statement Excel")
                                    }
                                },
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(Icons.Default.TableChart, contentDescription = null)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Excel (.xlsx)")
                            }
                        }
                    }
                }
            }
            items(custPayments, key = { it.id }) { pay ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("${pay.receiptNumber} (${pay.paymentMethod})")
                        Text("+${FinanceEngine.formatMoney(pay.amountMinor, currency)}", fontFamily = MonoFontFamily, color = EmeraldGreen)
                    }
                }
            }
        }
    }
}

@Composable
fun SupplierListScreen(viewModel: MainViewModel, onNavigate: (AppRoute) -> Unit, onBack: () -> Unit) {
    val suppliers by viewModel.suppliers.collectAsStateWithLifecycle()
    val purchases by viewModel.purchases.collectAsStateWithLifecycle()
    val supPayments by viewModel.supplierPayments.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val canManageSuppliers = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.SUPPLIERS)
    val currency = biz?.currencyCode ?: "NGN"

    var showAdd by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var contact by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = { IbkhaTopBar(title = "Suppliers", onBack = onBack) },
        floatingActionButton = {
            if (canManageSuppliers) {
                FloatingActionButton(onClick = { showAdd = true }, containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White) {
                    Icon(Icons.Default.Add, contentDescription = "Add Supplier")
                }
            }
        }
    ) { innerPadding ->
        if (suppliers.isEmpty()) {
            EmptyStateView(
                icon = Icons.Default.LocalShipping,
                title = "No Suppliers Yet",
                description = "Register suppliers to track credit purchases and payables.",
                actionLabel = if (canManageSuppliers) "Add Supplier" else null,
                onAction = if (canManageSuppliers) { { showAdd = true } } else null,
                modifier = Modifier.padding(innerPadding)
            )
        } else {
            LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(suppliers, key = { it.id }) { sup ->
                    val billed = purchases.filter { it.supplierId == sup.id && it.status != "RETURNED" }.sumOf { it.totalMinor }
                    val paid = supPayments.filter { it.supplierId == sup.id }.sumOf { it.amountMinor }
                    val owed = (billed - paid).coerceAtLeast(0L)
                    Card(
                        modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.SupplierDetail(sup.id)) },
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(sup.name, style = MaterialTheme.typography.titleMedium)
                                Text(sup.phone.ifBlank { sup.contactPerson }, style = MaterialTheme.typography.bodyMedium)
                            }
                            Text(FinanceEngine.formatMoney(owed, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = if (owed > 0) DangerRed else EmeraldGreen)
                        }
                    }
                }
            }
        }
    }

    if (showAdd) {
        AlertDialog(
            onDismissRequest = { showAdd = false },
            title = { Text("Register Supplier") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Supplier Name *") })
                    OutlinedTextField(value = contact, onValueChange = { contact = it }, label = { Text("Contact Person") })
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone") })
                }
            },
            confirmButton = {
                Button(onClick = {
                    val bizId = biz?.id ?: return@Button
                    scope.launch {
                        viewModel.opsRepo.createSupplier(bizId, name, contact, phone, "", "", "")
                        name = ""; contact = ""; phone = ""
                        showAdd = false
                    }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showAdd = false }) { Text("Cancel") } }
        )
    }
}

@Composable
fun SupplierDetailScreen(viewModel: MainViewModel, supplierId: String, onBack: () -> Unit) {
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val canPaySupplier = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.SUPPLIERS)
    val bizId = biz?.id ?: return
    val currency = biz?.currencyCode ?: "NGN"

    val supplier by viewModel.opsRepo.observeSupplier(supplierId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val purchases by viewModel.purchases.collectAsStateWithLifecycle()
    val payments by viewModel.supplierPayments.collectAsStateWithLifecycle()

    val supPurchases = purchases.filter { it.supplierId == supplierId && it.status != "RETURNED" }
    val supPayments = payments.filter { it.supplierId == supplierId }
    val owed = (supPurchases.sumOf { it.totalMinor } - supPayments.sumOf { it.amountMinor }).coerceAtLeast(0L)

    var payText by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = supplier?.name ?: "Supplier Details", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Outstanding Payable: ${FinanceEngine.formatMoney(owed, currency)}", fontWeight = FontWeight.Bold, color = DangerRed)
                        if (canPaySupplier) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(value = payText, onValueChange = { payText = it }, label = { Text("Pay Supplier") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.weight(1f))
                                Button(onClick = {
                                    val amt = FinanceEngine.parseMajorToMinor(payText)
                                    if (amt <= 0L) {
                                        viewModel.showMessage("Enter a payment amount greater than 0")
                                        return@Button
                                    }
                                    val branchId = viewModel.preferences.value.activeBranchId ?: branches.firstOrNull()?.id ?: ""
                                    scope.launch {
                                        val res = viewModel.opsRepo.recordSupplierPayment(bizId, branchId, supplierId, null, amt, "TRANSFER", "Supplier settlement", activeOperatorName)
                                        withContext(Dispatchers.Main) {
                                            res.onSuccess {
                                                payText = ""
                                                viewModel.showMessage("Supplier payment recorded")
                                            }.onFailure { err ->
                                                viewModel.showMessage(err.message ?: "Could not record payment")
                                            }
                                        }
                                    }
                                }) { Text("Pay") }
                            }
                        }
                    }
                }
            }
            item { Text("Supplier Payment History", style = MaterialTheme.typography.titleMedium) }
            items(supPayments, key = { it.id }) { p ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("${p.reference} (${p.paymentMethod})")
                        Text(FinanceEngine.formatMoney(p.amountMinor, currency), fontFamily = MonoFontFamily)
                    }
                }
            }
        }
    }
}
