package com.example.ui.screens

import android.content.Intent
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
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Autorenew
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.CreditScore
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Sms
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
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.export.ReportExporter
import com.example.core.finance.FinanceEngine
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.data.local.entity.CustomerEntity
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
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val canCreatePurchase = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.PURCHASES)
    val currency = business?.currencyCode ?: "NGN"

    var showCreate by remember { mutableStateOf(false) }
    var showAutoReorderUpgrade by remember { mutableStateOf(false) }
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

    fun triggerAutoReorder() {
        if (!entitlements.capabilities.featureAutoReorder) {
            showAutoReorderUpgrade = true
            return
        }
        val lowItems = products.filter { it.quantity <= it.minStockLevel }
        if (lowItems.isEmpty()) {
            viewModel.showMessage("No low-stock items currently at or below minimum stock level.")
            return
        }
        draftLines.clear()
        lowItems.forEach { p ->
            val reorderQty = maxOf(5.0, (p.minStockLevel * 2.0) - p.quantity).coerceAtLeast(1.0)
            draftLines.add(PurchaseLineRequest(p.id, kotlin.math.ceil(reorderQty), p.purchasePriceMinor))
        }
        viewModel.showMessage("Pre-filled ${draftLines.size} low-stock item(s) into Purchase Order")
        showCreate = true
    }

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
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            if (canCreatePurchase) {
                OutlinedButton(
                    onClick = ::triggerAutoReorder,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp)
                        .height(48.dp)
                        .testTag("purchases_auto_reorder_button")
                ) {
                    Icon(
                        imageVector = if (entitlements.capabilities.featureAutoReorder) Icons.Default.Autorenew else Icons.Default.Lock,
                        contentDescription = null
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        if (entitlements.capabilities.featureAutoReorder) {
                            "Auto-Reorder Low Stock (${products.count { it.quantity <= it.minStockLevel }})"
                        } else {
                            "Auto-Reorder Low Stock (Pro+)"
                        }
                    )
                }
            }
            if (purchases.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Default.ShoppingCart,
                    title = "No Purchases Recorded",
                    description = "Record stock-in purchase orders from suppliers to update inventory and track payables.",
                    actionLabel = if (canCreatePurchase) "Create Purchase Order" else null,
                    onAction = if (canCreatePurchase) { { showCreate = true } } else null,
                    modifier = Modifier.weight(1f)
                )
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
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
    }

    if (showAutoReorderUpgrade) {
        AlertDialog(
            onDismissRequest = { showAutoReorderUpgrade = false },
            title = { Text("1-Click Low-Stock Auto-Reorder") },
            text = { Text("Automatically populate a Purchase Order for all products below their minimum stock threshold. Available on Professional plan and above.") },
            confirmButton = {
                Button(onClick = {
                    showAutoReorderUpgrade = false
                    onNavigate(AppRoute.Subscriptions)
                }) { Text("View Plans") }
            },
            dismissButton = {
                TextButton(onClick = { showAutoReorderUpgrade = false }) { Text("Not Now") }
            }
        )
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

private data class ReminderTarget(
    val customerName: String,
    val phone: String,
    val email: String,
    val outstandingMinor: Long,
    val invoiceNumber: String? = null
)

@Composable
fun CustomerListScreen(viewModel: MainViewModel, onNavigate: (AppRoute) -> Unit, onBack: () -> Unit) {
    val customers by viewModel.customers.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val canAddCustomer = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.CUSTOMERS)
    val currency = biz?.currencyCode ?: "NGN"
    var search by remember { mutableStateOf("") }
    var reminderTarget by remember { mutableStateOf<ReminderTarget?>(null) }

    val filteredCustomers = remember(customers, search) {
        val q = search.trim()
        if (q.isEmpty()) customers else customers.filter {
            it.fullName.contains(q, ignoreCase = true) ||
                it.phone.contains(q, ignoreCase = true) ||
                it.email.contains(q, ignoreCase = true) ||
                it.address.contains(q, ignoreCase = true)
        }
    }

    Scaffold(
        topBar = { IbkhaTopBar(title = "Customers", onBack = onBack) },
        floatingActionButton = {
            if (canAddCustomer) {
                FloatingActionButton(
                    onClick = { onNavigate(AppRoute.AddCustomer) },
                    containerColor = MaterialTheme.colorScheme.secondary,
                    contentColor = Color.White,
                    modifier = Modifier.testTag("add_customer_fab")
                ) {
                    Icon(Icons.Default.PersonAdd, contentDescription = "Add Customer")
                }
            }
        }
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 16.dp)) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search name, phone, email, address...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("customer_search_input")
            )
            Spacer(modifier = Modifier.height(10.dp))
            if (filteredCustomers.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Default.PersonAdd,
                    title = "No Customers Found",
                    description = "Add customers to track sales history, contact details, and credit balances.",
                    actionLabel = if (canAddCustomer) "Add Customer" else null,
                    onAction = if (canAddCustomer) { { onNavigate(AppRoute.AddCustomer) } } else null
                )
            } else {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(bottom = 84.dp)
                ) {
                    items(filteredCustomers, key = { it.id }) { cust ->
                        val owed = debts.filter { it.debt.customerId == cust.id }.sumOf { it.outstandingMinor }
                        Card(
                            modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.CustomerDetail(cust.id)) },
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = cust.fullName,
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    if (owed > 0L) {
                                        StatusPill(
                                            text = "Owes ${FinanceEngine.formatMoney(owed, currency)}",
                                            containerColor = WarningAmberContainer,
                                            contentColor = WarningAmber
                                        )
                                    } else {
                                        StatusPill(
                                            text = "Settled",
                                            containerColor = EmeraldContainer,
                                            contentColor = OnEmeraldContainer
                                        )
                                    }
                                }

                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Icon(Icons.Default.Phone, contentDescription = null, modifier = Modifier.size(15.dp), tint = MaterialTheme.colorScheme.primary)
                                        Text(
                                            text = cust.phone.ifBlank { "No phone number" },
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = if (cust.phone.isNotBlank()) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    if (cust.email.isNotBlank()) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Icon(Icons.Default.Email, contentDescription = null, modifier = Modifier.size(15.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(
                                                text = cust.email,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                    if (cust.address.isNotBlank()) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Icon(Icons.Default.LocationOn, contentDescription = null, modifier = Modifier.size(15.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(
                                                text = cust.address,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                    if (cust.notes.isNotBlank()) {
                                        Text(
                                            text = "Note: ${cust.notes}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }

                                if (owed > 0L) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        OutlinedButton(
                                            onClick = { onNavigate(AppRoute.CustomerDetail(cust.id)) },
                                            modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                                        ) {
                                            Text("Details")
                                        }
                                        Button(
                                            onClick = {
                                                reminderTarget = ReminderTarget(
                                                    customerName = cust.fullName,
                                                    phone = cust.phone,
                                                    email = cust.email,
                                                    outstandingMinor = owed
                                                )
                                            },
                                            modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("customer_remind_button")
                                        ) {
                                            Icon(Icons.Default.NotificationsActive, contentDescription = null, modifier = Modifier.size(17.dp))
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text("Remind")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    reminderTarget?.let { target ->
        PaymentReminderDialog(
            customerName = target.customerName,
            phone = target.phone,
            email = target.email,
            businessName = biz?.name ?: "our business",
            outstandingMinor = target.outstandingMinor,
            currencyCode = currency,
            invoiceNumber = target.invoiceNumber,
            onFeedback = { viewModel.showMessage(it) },
            onDismiss = { reminderTarget = null }
        )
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
    val context = LocalContext.current
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val bizId = biz?.id ?: return
    val currency = biz?.currencyCode ?: "NGN"
    val customer by viewModel.opsRepo.observeCustomer(customerId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val sales by viewModel.sales.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    var showReminderDialog by remember { mutableStateOf(false) }

    val custSales = sales.filter { it.customerId == customerId && it.status != "REVERSED" }
    val custDebts = debts.filter { it.debt.customerId == customerId }
    val totalPurchases = custSales.sumOf { it.totalMinor }
    val outstanding = custDebts.sumOf { it.outstandingMinor }

    Scaffold(topBar = { IbkhaTopBar(title = customer?.fullName ?: "Customer", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(customer?.fullName ?: "Customer", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Default.Phone, contentDescription = null, modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(
                                text = customer?.phone?.takeIf { it.isNotBlank() } ?: "No phone number",
                                style = MaterialTheme.typography.bodyLarge
                            )
                        }
                        if (!customer?.email.isNullOrBlank()) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Default.Email, contentDescription = null, modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(customer?.email.orEmpty(), style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                        if (!customer?.address.isNullOrBlank()) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Default.LocationOn, contentDescription = null, modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(customer?.address.orEmpty(), style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                        if (!customer?.notes.isNullOrBlank()) {
                            Text(
                                text = "Notes: ${customer?.notes.orEmpty()}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        HorizontalDivider()
                        Text("Total Purchases: ${FinanceEngine.formatMoney(totalPurchases, currency)}", fontWeight = FontWeight.SemiBold)
                        Text(
                            "Outstanding Debt: ${FinanceEngine.formatMoney(outstanding, currency)}",
                            color = if (outstanding > 0) WarningAmber else EmeraldGreen,
                            fontWeight = FontWeight.Bold,
                            fontFamily = MonoFontFamily
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        if (outstanding > 0L) {
                            Button(
                                onClick = { showReminderDialog = true },
                                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("detail_send_reminder_button")
                            ) {
                                Icon(Icons.Default.NotificationsActive, contentDescription = null)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Send Payment Reminder")
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (!customer?.phone.isNullOrBlank()) {
                                OutlinedButton(
                                    onClick = {
                                        if (!ReportExporter.launchCallDialer(context, customer?.phone.orEmpty())) {
                                            viewModel.showMessage("No phone dialer available")
                                        }
                                    },
                                    modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                                ) {
                                    Icon(Icons.Default.Call, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Text("Call")
                                }
                            }
                            OutlinedButton(
                                onClick = { onNavigate(AppRoute.CustomerStatement(customerId)) },
                                modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                            ) {
                                Text("Statement")
                            }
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
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Invoice ${item.debt.invoiceNumber}", style = MaterialTheme.typography.titleMedium)
                            Text("Original: ${FinanceEngine.formatMoney(item.debt.originalAmountMinor, currency)} • Paid: ${FinanceEngine.formatMoney(item.paidMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                        }
                        Text(FinanceEngine.formatMoney(item.outstandingMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = if (item.outstandingMinor > 0) DangerRed else EmeraldGreen)
                    }
                }
            }
        }
    }

    if (showReminderDialog) {
        PaymentReminderDialog(
            customerName = customer?.fullName ?: "Customer",
            phone = customer?.phone.orEmpty(),
            email = customer?.email.orEmpty(),
            businessName = biz?.name ?: "our business",
            outstandingMinor = outstanding,
            currencyCode = currency,
            invoiceNumber = custDebts.firstOrNull { it.outstandingMinor > 0L }?.debt?.invoiceNumber,
            onFeedback = { viewModel.showMessage(it) },
            onDismiss = { showReminderDialog = false }
        )
    }
}

@Composable
fun CustomerDebtsScreen(viewModel: MainViewModel, onNavigate: (AppRoute) -> Unit, onBack: () -> Unit) {
    val context = LocalContext.current
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val customers by viewModel.customers.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"
    val fmt = remember { SimpleDateFormat("dd MMM yyyy", Locale.getDefault()) }
    val customerById = remember(customers) { customers.associateBy { it.id } }
    var reminderTarget by remember { mutableStateOf<ReminderTarget?>(null) }
    var debtFilter by remember { mutableStateOf("ALL") }

    val overdueDebts = remember(debts) { debts.filter { it.isOverdue && it.outstandingMinor > 0L } }
    val unpaidDebts = remember(debts) { debts.filter { it.outstandingMinor > 0L } }
    val displayedDebts = remember(debts, debtFilter) {
        when (debtFilter) {
            "OVERDUE" -> debts.filter { it.isOverdue && it.outstandingMinor > 0L }
            "UNPAID" -> debts.filter { it.outstandingMinor > 0L }
            else -> debts
        }
    }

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
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (overdueDebts.isNotEmpty()) {
                            val overdueTotalMinor = overdueDebts.sumOf { it.outstandingMinor }
                            Card(
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = DangerRedContainer)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "${overdueDebts.size} Overdue Debt(s)",
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.Bold,
                                            color = DangerRed
                                        )
                                        Text(
                                            text = "Tap WhatsApp on any overdue invoice for a 1-tap reminder.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = DangerRed
                                        )
                                    }
                                    Text(
                                        text = FinanceEngine.formatMoney(overdueTotalMinor, currency),
                                        fontFamily = MonoFontFamily,
                                        fontWeight = FontWeight.Bold,
                                        color = DangerRed
                                    )
                                }
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            FilterChip(
                                selected = debtFilter == "ALL",
                                onClick = { debtFilter = "ALL" },
                                label = { Text("All (${debts.size})") }
                            )
                            FilterChip(
                                selected = debtFilter == "OVERDUE",
                                onClick = { debtFilter = "OVERDUE" },
                                label = { Text("Overdue (${overdueDebts.size})") }
                            )
                            FilterChip(
                                selected = debtFilter == "UNPAID",
                                onClick = { debtFilter = "UNPAID" },
                                label = { Text("Unpaid (${unpaidDebts.size})") }
                            )
                        }
                    }
                }

                items(displayedDebts, key = { it.debt.id }) { item ->
                    val linkedCust: CustomerEntity? = customerById[item.debt.customerId]
                    val custPhone = linkedCust?.phone.orEmpty()
                    Card(
                        modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.DebtPayment(item.debt.id)) },
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("${item.debt.customerName} (${item.debt.invoiceNumber})", style = MaterialTheme.typography.titleMedium)
                                    if (custPhone.isNotBlank()) {
                                        Text("Phone: $custPhone", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                                    }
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
                            if (item.outstandingMinor > 0L) {
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = { onNavigate(AppRoute.DebtPayment(item.debt.id)) },
                                        modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                                    ) {
                                        Text("Pay", maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    Button(
                                        onClick = {
                                            val bizName = biz?.name?.takeIf { it.isNotBlank() } ?: "our store"
                                            val formattedAmt = FinanceEngine.formatMoney(item.outstandingMinor, currency)
                                            val statusNote = if (item.isOverdue) "overdue " else ""
                                            val msg = "Hello ${item.debt.customerName}, friendly reminder from $bizName regarding your ${statusNote}balance of $formattedAmt on Invoice ${item.debt.invoiceNumber}. Kindly remit when convenient. Thank you!"
                                            ReportExporter.shareTextOnWhatsAppOrChooser(
                                                context,
                                                msg,
                                                custPhone.ifBlank { null }
                                            )
                                        },
                                        modifier = Modifier
                                            .weight(1f)
                                            .heightIn(min = 48.dp)
                                            .testTag("debt_whatsapp_remind_button_${item.debt.id}")
                                    ) {
                                        Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("WhatsApp", maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    OutlinedButton(
                                        onClick = {
                                            reminderTarget = ReminderTarget(
                                                customerName = item.debt.customerName,
                                                phone = custPhone,
                                                email = linkedCust?.email.orEmpty(),
                                                outstandingMinor = item.outstandingMinor,
                                                invoiceNumber = item.debt.invoiceNumber
                                            )
                                        },
                                        modifier = Modifier.heightIn(min = 48.dp)
                                    ) {
                                        Icon(Icons.Default.NotificationsActive, contentDescription = "More reminder channels", modifier = Modifier.size(17.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    reminderTarget?.let { target ->
        PaymentReminderDialog(
            customerName = target.customerName,
            phone = target.phone,
            email = target.email,
            businessName = biz?.name ?: "our business",
            outstandingMinor = target.outstandingMinor,
            currencyCode = currency,
            invoiceNumber = target.invoiceNumber,
            onFeedback = { viewModel.showMessage(it) },
            onDismiss = { reminderTarget = null }
        )
    }
}

@Composable
fun DebtPaymentScreen(viewModel: MainViewModel, debtId: String, onDone: () -> Unit, onBack: () -> Unit) {
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val customers by viewModel.customers.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val debts by viewModel.debtsWithBalances.collectAsStateWithLifecycle()
    val currency = biz?.currencyCode ?: "NGN"

    val item = debts.firstOrNull { it.debt.id == debtId }
    val linkedCust = remember(item, customers) { customers.firstOrNull { it.id == item?.debt?.customerId } }
    var amountText by remember(item) { mutableStateOf(item?.let { FinanceEngine.minorToEditableString(it.outstandingMinor) } ?: "") }
    var payMethod by remember { mutableStateOf("CASH") }
    var notes by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var showReminderDialog by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = "Record Debt Payment", onBack = onBack) }) { innerPadding ->
        if (item == null) return@Scaffold
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(item.debt.customerName, style = MaterialTheme.typography.titleLarge)
                    if (!linkedCust?.phone.isNullOrBlank()) {
                        Text("Phone: ${linkedCust?.phone}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                    }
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
                onClick = { showReminderDialog = true },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
            ) {
                Icon(Icons.Default.NotificationsActive, contentDescription = null)
                Spacer(modifier = Modifier.width(6.dp))
                Text("Send Payment Reminder")
            }
        }
    }

    if (showReminderDialog && item != null) {
        PaymentReminderDialog(
            customerName = item.debt.customerName,
            phone = linkedCust?.phone.orEmpty(),
            email = linkedCust?.email.orEmpty(),
            businessName = biz?.name ?: "our business",
            outstandingMinor = item.outstandingMinor,
            currencyCode = currency,
            invoiceNumber = item.debt.invoiceNumber,
            onFeedback = { viewModel.showMessage(it) },
            onDismiss = { showReminderDialog = false }
        )
    }
}

@Composable
private fun PaymentReminderDialog(
    customerName: String,
    phone: String,
    email: String,
    businessName: String,
    outstandingMinor: Long,
    currencyCode: String,
    invoiceNumber: String? = null,
    onFeedback: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val formattedAmount = remember(outstandingMinor, currencyCode) {
        FinanceEngine.formatMoney(outstandingMinor, currencyCode)
    }
    var message by remember(customerName, businessName, formattedAmount, invoiceNumber) {
        val invoicePart = if (!invoiceNumber.isNullOrBlank()) " on invoice $invoiceNumber" else ""
        mutableStateOf(
            "Hello $customerName, gentle reminder from $businessName: your outstanding balance$invoicePart is $formattedAmount. Kindly settle at your convenience. Thank you!"
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text("Payment Reminder", style = MaterialTheme.typography.titleLarge)
                Text(
                    text = "$customerName • $formattedAmount",
                    style = MaterialTheme.typography.bodyMedium,
                    color = WarningAmber,
                    fontWeight = FontWeight.Bold
                )
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = listOfNotNull(
                        phone.takeIf { it.isNotBlank() }?.let { "Phone: $it" },
                        email.takeIf { it.isNotBlank() }?.let { "Email: $it" }
                    ).ifEmpty { listOf("No phone/email saved — you can still copy or share via chooser.") }.joinToString(" • "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                OutlinedTextField(
                    value = message,
                    onValueChange = { message = it },
                    label = { Text("Reminder Message") },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            ReportExporter.shareTextOnWhatsAppOrChooser(context, message, phone.ifBlank { null })
                            onDismiss()
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                    ) {
                        Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("WhatsApp")
                    }
                    OutlinedButton(
                        onClick = {
                            if (phone.isBlank()) {
                                onFeedback("Add a customer phone number first to send SMS")
                            } else if (!ReportExporter.launchSmsApp(context, phone, message)) {
                                onFeedback("No SMS app available on device")
                            } else {
                                onDismiss()
                            }
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                    ) {
                        Icon(Icons.Default.Sms, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("SMS")
                    }
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = {
                            if (phone.isBlank()) {
                                onFeedback("Add a customer phone number first to call")
                            } else if (!ReportExporter.launchCallDialer(context, phone)) {
                                onFeedback("No phone dialer available")
                            }
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                    ) {
                        Icon(Icons.Default.Call, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Call")
                    }
                    OutlinedButton(
                        onClick = {
                            clipboard.setText(AnnotatedString(message))
                            onFeedback("Reminder message copied")
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                    ) {
                        Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Copy")
                    }
                }
                if (email.isNotBlank()) {
                    OutlinedButton(
                        onClick = {
                            val mailIntent = Intent(Intent.ACTION_SENDTO, "mailto:${email.trim()}".toUri()).apply {
                                putExtra(Intent.EXTRA_SUBJECT, "Payment Reminder from $businessName")
                                putExtra(Intent.EXTRA_TEXT, message)
                            }
                            if (runCatching { context.startActivity(mailIntent) }.isFailure) {
                                onFeedback("No email app available")
                            }
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                    ) {
                        Icon(Icons.Default.Email, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Email Customer")
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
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
