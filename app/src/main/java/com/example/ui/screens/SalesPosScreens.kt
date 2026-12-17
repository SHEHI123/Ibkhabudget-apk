package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddShoppingCart
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.PointOfSale
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingCartCheckout
import androidx.compose.material.icons.filled.TableChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.export.ReportExporter
import com.example.core.finance.FinanceEngine
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.ui.components.EmptyStateView
import com.example.ui.components.IbkhaLogoAvatar
import com.example.ui.components.IbkhaProductImage
import com.example.ui.components.IbkhaTopBar
import com.example.ui.components.StatusPill
import com.example.ui.navigation.AppRoute
import com.example.ui.theme.DangerRed
import com.example.ui.theme.DangerRedContainer
import com.example.ui.theme.DeepGreen
import com.example.ui.theme.EmeraldContainer
import com.example.ui.theme.EmeraldGreen
import com.example.ui.theme.MonoFontFamily
import com.example.ui.theme.OnEmeraldContainer
import com.example.ui.theme.WarningAmber
import com.example.ui.theme.WarningAmberContainer
import com.example.ui.viewmodel.MainViewModel
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun PosScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit
) {
    val context = LocalContext.current
    val products by viewModel.products.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    val cart by viewModel.cart.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val cashShifts by viewModel.cashShifts.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val scannedCode by viewModel.scannedBarcode.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val currency = business?.currencyCode ?: "NGN"

    val openShift = remember(cashShifts) { cashShifts.firstOrNull { it.status == "OPEN" } }
    val activeBranchName = remember(branches, prefs.activeBranchId) {
        branches.firstOrNull { it.id == prefs.activeBranchId }?.name ?: "Main Branch"
    }

    var search by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("ALL") }
    var showShiftDialog by remember { mutableStateOf(false) }
    var showShiftUpgradeDialog by remember { mutableStateOf(false) }
    var floatText by remember { mutableStateOf("0") }
    var countedCashText by remember { mutableStateOf("") }
    var shiftNotesText by remember { mutableStateOf("") }

    LaunchedEffect(scannedCode) {
        if (!scannedCode.isNullOrBlank()) {
            val found = viewModel.addBarcodeProductToCart(scannedCode!!)
            viewModel.showMessage(if (found) "Added scanned item to cart" else "No product matched barcode $scannedCode")
            viewModel.setScannedBarcode(null)
        }
    }

    val filtered = remember(products, search, selectedCategory) {
        products.filter { p ->
            val q = search.isBlank() || p.name.contains(search, true) || p.sku.contains(search, true) || p.barcode.contains(search, true)
            val c = selectedCategory == "ALL" || p.categoryName == selectedCategory
            q && c
        }
    }

    val cartTotalMinor = cart.sumOf { it.lineTotalMinor }
    val cartUnits = cart.sumOf { it.quantity }

    Scaffold(
        bottomBar = {
            if (cart.isNotEmpty()) {
                Surface(
                    color = DeepGreen,
                    shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column {
                            Text("${cart.size} items (${cartUnits.toInt()} units)", style = MaterialTheme.typography.labelSmall, color = Color(0xFFA7F3D0))
                            Text(
                                FinanceEngine.formatMoney(cartTotalMinor, currency),
                                fontFamily = MonoFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp,
                                color = Color.White
                            )
                        }
                        Button(
                            onClick = { onNavigate(AppRoute.CartCheckout) },
                            colors = ButtonDefaults.buttonColors(containerColor = EmeraldGreen),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.testTag("pos_checkout_button")
                        ) {
                            Icon(Icons.Default.ShoppingCartCheckout, contentDescription = null)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Checkout")
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 16.dp)
        ) {
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Point of Sale", style = MaterialTheme.typography.headlineSmall)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { onNavigate(AppRoute.SalesHistory) }) {
                        Icon(Icons.Default.History, contentDescription = "Sales & Quotes history")
                    }
                    IconButton(onClick = { onNavigate(AppRoute.BarcodeScanner("POS")) }) {
                        Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan barcode")
                    }
                }
            }

            Surface(
                shape = RoundedCornerShape(12.dp),
                color = if (openShift != null) EmeraldContainer else MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp)
                    .clickable {
                        if (!entitlements.capabilities.featureCashShifts) {
                            showShiftUpgradeDialog = true
                        } else {
                            floatText = "0"
                            countedCashText = ""
                            shiftNotesText = ""
                            showShiftDialog = true
                        }
                    }
                    .testTag("pos_cash_shift_banner")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        Icon(
                            imageVector = if (entitlements.capabilities.featureCashShifts) Icons.Default.AccountBalanceWallet else Icons.Default.Lock,
                            contentDescription = null,
                            tint = if (openShift != null) OnEmeraldContainer else MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = when {
                                !entitlements.capabilities.featureCashShifts -> "Cash Drawer Shift & Z-Report (Pro+)"
                                openShift != null -> "Shift Open • ${openShift.operatorName} • Float ${FinanceEngine.formatMoney(openShift.openingFloatMinor, currency)}"
                                else -> "No Open Cash Shift • Tap to Open Drawer"
                            },
                            style = MaterialTheme.typography.labelLarge,
                            color = if (openShift != null) OnEmeraldContainer else MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Text(
                        text = when {
                            !entitlements.capabilities.featureCashShifts -> "Upgrade"
                            openShift != null -> "Close Shift"
                            else -> "Open Shift"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (openShift != null) OnEmeraldContainer else MaterialTheme.colorScheme.primary
                    )
                }
            }

            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search products or scan SKU...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(selected = selectedCategory == "ALL", onClick = { selectedCategory = "ALL" }, label = { Text("All") })
                categories.forEach { cat ->
                    FilterChip(
                        selected = selectedCategory == cat.name,
                        onClick = { selectedCategory = if (selectedCategory == cat.name) "ALL" else cat.name },
                        label = { Text(cat.name) }
                    )
                }
            }
            Spacer(modifier = Modifier.height(8.dp))

            if (filtered.isEmpty()) {
                val canManageInventory = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.INVENTORY)
                EmptyStateView(
                    icon = Icons.Default.PointOfSale,
                    title = "No Sellable Products",
                    description = "Add products to your inventory first so cashiers can tap or scan them into the POS cart.",
                    actionLabel = if (canManageInventory) "Add Product" else null,
                    onAction = if (canManageInventory) { { onNavigate(AppRoute.AddEditProduct(null)) } } else null
                )
            } else {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 24.dp)
                ) {
                    items(filtered, key = { it.id }) { p ->
                        val inCart = cart.firstOrNull { it.product.id == p.id }
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { viewModel.addToCart(p) },
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (inCart != null) MaterialTheme.colorScheme.secondaryContainer
                                else MaterialTheme.colorScheme.surface
                            )
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                IbkhaProductImage(
                                    imageUri = p.imageUri,
                                    contentDescription = p.name,
                                    size = 48.dp,
                                    cornerRadius = 10.dp
                                )
                                Spacer(modifier = Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(p.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("Stock: ${p.quantity} ${p.unit} • ${p.sku}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(
                                    FinanceEngine.formatMoney(p.sellingPriceMinor, currency),
                                    fontFamily = MonoFontFamily,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.primary
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Icon(
                                    imageVector = Icons.Default.AddShoppingCart,
                                    contentDescription = "Add to cart",
                                    tint = EmeraldGreen
                                )
                                if (inCart != null) {
                                    Spacer(modifier = Modifier.width(6.dp))
                                    StatusPill(
                                        text = "${inCart.quantity.toInt()}",
                                        containerColor = DeepGreen,
                                        contentColor = Color.White
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showShiftDialog) {
        val currentOpen = openShift
        AlertDialog(
            onDismissRequest = { showShiftDialog = false },
            title = { Text(if (currentOpen == null) "Open Cash Drawer Shift" else "Close Cash Shift & Z-Report") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (currentOpen == null) {
                        OutlinedTextField(
                            value = floatText,
                            onValueChange = { floatText = it },
                            label = { Text("Opening Cash Float ($currency)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    } else {
                        Text(
                            "Opening Float: ${FinanceEngine.formatMoney(currentOpen.openingFloatMinor, currency)} • Cashier: ${currentOpen.operatorName}",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        OutlinedTextField(
                            value = countedCashText,
                            onValueChange = { countedCashText = it },
                            label = { Text("Counted Physical Cash in Drawer ($currency)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    OutlinedTextField(
                        value = shiftNotesText,
                        onValueChange = { shiftNotesText = it },
                        label = { Text("Shift Notes (Optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (currentOpen == null) {
                            viewModel.openCashShift(
                                openingFloatMinor = FinanceEngine.parseMajorToMinor(floatText),
                                notes = shiftNotesText
                            ) { showShiftDialog = false }
                        } else {
                            viewModel.closeCashShift(
                                shift = currentOpen,
                                countedCashMinor = FinanceEngine.parseMajorToMinor(countedCashText),
                                notes = shiftNotesText
                            ) { closed ->
                                showShiftDialog = false
                                viewModel.runWithExportQuota {
                                    val file = ReportExporter.exportCashShiftZReportPdf(context, business, activeBranchName, closed)
                                    ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Cash Shift Z-Report")
                                }
                            }
                        }
                    },
                    modifier = Modifier.testTag("confirm_cash_shift_button")
                ) {
                    Text(if (currentOpen == null) "Open Shift" else "Close & Export Z-Report")
                }
            },
            dismissButton = {
                TextButton(onClick = { showShiftDialog = false }) { Text("Cancel") }
            }
        )
    }

    if (showShiftUpgradeDialog) {
        AlertDialog(
            onDismissRequest = { showShiftUpgradeDialog = false },
            title = { Text("Cash Drawer Shifts & Z-Reports") },
            text = { Text("Open daily cash drawer floats, reconcile counted physical cash vs expected cash, and export signed Z-Reports. Available on Professional plan and above.") },
            confirmButton = {
                Button(onClick = {
                    showShiftUpgradeDialog = false
                    onNavigate(AppRoute.Subscriptions)
                }) { Text("View Plans") }
            },
            dismissButton = { TextButton(onClick = { showShiftUpgradeDialog = false }) { Text("Not Now") } }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CartCheckoutScreen(
    viewModel: MainViewModel,
    onSaleCompleted: (String) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val cart by viewModel.cart.collectAsStateWithLifecycle()
    val customers by viewModel.customers.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val settings by viewModel.activeBusinessSettings.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val currency = business?.currencyCode ?: "NGN"

    var discountText by remember { mutableStateOf("") }
    var selectedCustomerId by remember { mutableStateOf<String?>(null) }
    var selectedCustomerName by remember { mutableStateOf("Walk-in Customer") }
    var selectedCustomerPhone by remember { mutableStateOf("") }
    var custExpanded by remember { mutableStateOf(false) }

    val methods = listOf("CASH", "TRANSFER", "CARD", "CREDIT", "SPLIT")
    var paymentMethod by remember { mutableStateOf("CASH") }

    val subtotal = cart.sumOf { it.lineTotalMinor }
    val discountMinor = FinanceEngine.parseMajorToMinor(discountText).coerceIn(0L, subtotal)
    val taxable = (subtotal - discountMinor).coerceAtLeast(0L)
    val taxMinor = if (business?.taxEnabled == true) FinanceEngine.computeTaxMinor(taxable, business?.taxRatePercent ?: 0.0) else 0L
    val grandTotal = taxable + taxMinor

    var amountPaidText by remember(grandTotal, paymentMethod) {
        mutableStateOf(
            if (paymentMethod == "CREDIT") "0"
            else FinanceEngine.minorToEditableString(grandTotal)
        )
    }
    var dueDaysText by remember { mutableStateOf("14") }
    var notes by remember { mutableStateOf("") }
    var showQuoteDialog by remember { mutableStateOf(false) }
    var quoteValidDaysText by remember { mutableStateOf("7") }

    Scaffold(topBar = { IbkhaTopBar(title = "Cart & Checkout", onBack = onBack) }) { innerPadding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            cart.forEach { item ->
                Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        IbkhaProductImage(
                            imageUri = item.product.imageUri,
                            contentDescription = item.product.name,
                            size = 44.dp,
                            cornerRadius = 10.dp
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(item.product.name, style = MaterialTheme.typography.titleMedium)
                            Text(
                                "${FinanceEngine.formatMoney(item.unitPriceMinor, currency)} x ${item.quantity}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            if (item.product.wholesalePriceMinor > 0L) {
                                TextButton(
                                    onClick = {
                                        if (entitlements.capabilities.featureWholesale) {
                                            viewModel.toggleCartWholesale(item.product.id)
                                        } else {
                                            viewModel.showMessage("Wholesale pricing tier requires Starter plan or higher.")
                                        }
                                    },
                                    contentPadding = PaddingValues(0.dp)
                                ) {
                                    Text(
                                        when {
                                            !entitlements.capabilities.featureWholesale -> "Wholesale (Starter+)"
                                            item.useWholesalePrice -> "Using Wholesale • Switch Retail"
                                            else -> "Switch to Wholesale"
                                        }
                                    )
                                }
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { viewModel.updateCartQuantity(item.product.id, item.quantity - 1.0) }) {
                                Icon(Icons.Default.Remove, contentDescription = "Decrease")
                            }
                            Text("${item.quantity.toInt()}", fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                            IconButton(onClick = { viewModel.updateCartQuantity(item.product.id, item.quantity + 1.0) }) {
                                Icon(Icons.Default.Add, contentDescription = "Increase")
                            }
                            IconButton(onClick = { viewModel.removeFromCart(item.product.id) }) {
                                Icon(Icons.Default.Delete, contentDescription = "Remove", tint = DangerRed)
                            }
                        }
                    }
                }
            }

            ExposedDropdownMenuBox(expanded = custExpanded, onExpandedChange = { custExpanded = !custExpanded }) {
                OutlinedTextField(
                    value = selectedCustomerName,
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Customer") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = custExpanded) },
                    modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                )
                ExposedDropdownMenu(expanded = custExpanded, onDismissRequest = { custExpanded = false }) {
                    DropdownMenuItem(
                        text = { Text("Walk-in Customer") },
                        onClick = {
                            selectedCustomerId = null
                            selectedCustomerName = "Walk-in Customer"
                            selectedCustomerPhone = ""
                            custExpanded = false
                        }
                    )
                    customers.forEach { c ->
                        DropdownMenuItem(
                            text = { Text("${c.fullName} (${c.phone})") },
                            onClick = {
                                selectedCustomerId = c.id
                                selectedCustomerName = c.fullName
                                selectedCustomerPhone = c.phone
                                custExpanded = false
                            }
                        )
                    }
                }
            }

            OutlinedTextField(
                value = discountText,
                onValueChange = { discountText = it },
                label = { Text("Discount ($currency)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Text("Payment Method", style = MaterialTheme.typography.titleMedium)
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                methods.forEach { m ->
                    FilterChip(selected = paymentMethod == m, onClick = { paymentMethod = m }, label = { Text(m) })
                }
            }

            if (paymentMethod != "CREDIT") {
                OutlinedTextField(
                    value = amountPaidText,
                    onValueChange = { amountPaidText = it },
                    label = { Text("Amount Paid ($currency) — leave lower for partial credit") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            } else {
                OutlinedTextField(
                    value = dueDaysText,
                    onValueChange = { dueDaysText = it },
                    label = { Text("Credit Due In (Days)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                label = { Text("Sale Notes (Optional)") },
                modifier = Modifier.fillMaxWidth()
            )

            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Subtotal"); Text(FinanceEngine.formatMoney(subtotal, currency), fontFamily = MonoFontFamily)
                    }
                    if (discountMinor > 0L) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Discount"); Text("-${FinanceEngine.formatMoney(discountMinor, currency)}", fontFamily = MonoFontFamily)
                        }
                    }
                    if (taxMinor > 0L) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("VAT / Tax"); Text(FinanceEngine.formatMoney(taxMinor, currency), fontFamily = MonoFontFamily)
                        }
                    }
                    HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Total", style = MaterialTheme.typography.titleMedium)
                        Text(FinanceEngine.formatMoney(grandTotal, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    }
                }
            }

            Button(
                onClick = {
                    val paidMinor = if (paymentMethod == "CREDIT") 0L else FinanceEngine.parseMajorToMinor(amountPaidText)
                    val dueMs = System.currentTimeMillis() + (dueDaysText.toLongOrNull() ?: 14L) * 86_400_000L
                    viewModel.completeCartSale(
                        discountMinor = discountMinor,
                        customerId = selectedCustomerId,
                        customerName = selectedCustomerName,
                        paymentMethod = paymentMethod,
                        amountPaidMinor = paidMinor,
                        dueDateMillis = dueMs,
                        notes = notes
                    ) { sale ->
                        onSaleCompleted(sale.id)
                    }
                },
                enabled = cart.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().height(54.dp).testTag("confirm_sale_button"),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text("Confirm Sale & Generate Receipt")
            }

            OutlinedButton(
                onClick = {
                    if (!entitlements.capabilities.featureQuotes) {
                        viewModel.showMessage("Proforma Quotes require Starter plan or higher.")
                    } else {
                        showQuoteDialog = true
                    }
                },
                enabled = cart.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("save_proforma_quote_button"),
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(
                    imageVector = if (entitlements.capabilities.featureQuotes) Icons.Default.Description else Icons.Default.Lock,
                    contentDescription = null
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(if (entitlements.capabilities.featureQuotes) "Save as Proforma Quote" else "Proforma Quote (Starter+)")
            }
        }
    }

    if (showQuoteDialog) {
        AlertDialog(
            onDismissRequest = { showQuoteDialog = false },
            title = { Text("Save Proforma Quote") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Customer: $selectedCustomerName • Total: ${FinanceEngine.formatMoney(grandTotal, currency)}")
                    OutlinedTextField(
                        value = quoteValidDaysText,
                        onValueChange = { quoteValidDaysText = it },
                        label = { Text("Validity Window (Days)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.saveQuoteFromCart(
                            discountMinor = discountMinor,
                            customerId = selectedCustomerId,
                            customerName = selectedCustomerName,
                            customerPhone = selectedCustomerPhone,
                            validDays = quoteValidDaysText.toIntOrNull() ?: 7,
                            notes = notes
                        ) { quote ->
                            showQuoteDialog = false
                            val lines = viewModel.parseQuoteLines(quote.itemsSummaryJson)
                            viewModel.runWithExportQuota {
                                val file = ReportExporter.exportQuotePdf(context, business, settings, quote, lines)
                                ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Proforma Quote #${quote.quoteNumber}")
                            }
                            onBack()
                        }
                    }
                ) { Text("Save & Share Quote PDF") }
            },
            dismissButton = {
                TextButton(onClick = { showQuoteDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
fun SalesHistoryScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val sales by viewModel.sales.collectAsStateWithLifecycle()
    val quotes by viewModel.quotes.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val settings by viewModel.activeBusinessSettings.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val currency = business?.currencyCode ?: "NGN"
    val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())
    var search by remember { mutableStateOf("") }
    var activeTab by remember { mutableStateOf("SALES") }

    val filtered = remember(sales, search) {
        sales.filter { search.isBlank() || it.invoiceNumber.contains(search, true) || it.customerName.contains(search, true) }
    }
    val filteredQuotes = remember(quotes, search) {
        quotes.filter { search.isBlank() || it.quoteNumber.contains(search, true) || it.customerName.contains(search, true) }
    }

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Sales & Quotes",
                onBack = onBack,
                actions = {
                    IconButton(
                        onClick = {
                            viewModel.runWithExportQuota {
                                val rows = filtered.map { s ->
                                    listOf(
                                        s.invoiceNumber,
                                        fmt.format(Date(s.createdAt)),
                                        s.customerName,
                                        s.paymentMethod,
                                        s.status,
                                        FinanceEngine.formatMoney(s.totalMinor, currency)
                                    )
                                }
                                val totalSalesMinor = filtered.filter { it.status != "REVERSED" }.sumOf { it.totalMinor }
                                val file = ReportExporter.exportTablePdf(
                                    context = context,
                                    business = business,
                                    title = "Sales History Register",
                                    subtitle = "${filtered.size} invoices shown",
                                    headers = listOf("Invoice #", "Date", "Customer", "Method", "Status", "Total"),
                                    rows = rows,
                                    summaryHighlights = listOf(
                                        "INVOICES" to "${filtered.size}",
                                        "ACTIVE VOLUME" to FinanceEngine.formatMoney(totalSalesMinor, currency)
                                    ),
                                    columnWeights = listOf(0.18f, 0.22f, 0.22f, 0.12f, 0.12f, 0.14f),
                                    rightAlignedColumns = setOf(5)
                                )
                                ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Sales History PDF")
                            }
                        },
                        modifier = Modifier.testTag("export_sales_pdf_button")
                    ) {
                        Icon(Icons.Default.PictureAsPdf, contentDescription = "Export Sales PDF")
                    }
                    IconButton(
                        onClick = {
                            viewModel.runWithExportQuota {
                                val rows = filtered.map { s ->
                                    listOf(
                                        s.invoiceNumber,
                                        fmt.format(Date(s.createdAt)),
                                        s.customerName,
                                        s.cashierName,
                                        s.paymentMethod,
                                        s.status,
                                        FinanceEngine.minorToEditableString(s.totalMinor).ifBlank { "0" },
                                        FinanceEngine.minorToEditableString(s.amountPaidMinor).ifBlank { "0" },
                                        FinanceEngine.minorToEditableString(s.balanceDueMinor).ifBlank { "0" }
                                    )
                                }
                                val file = ReportExporter.exportExcelXlsx(
                                    context = context,
                                    fileNamePrefix = "IBKHA_Sales_History",
                                    sheetTitle = "Sales History",
                                    businessName = business?.name ?: "IBKHABUDGET",
                                    subtitle = "Currency: $currency • ${filtered.size} invoices",
                                    headers = listOf("Invoice #", "Date", "Customer", "Cashier", "Method", "Status", "Total ($currency)", "Paid ($currency)", "Balance ($currency)"),
                                    rows = rows,
                                    numericColumns = setOf(6, 7, 8)
                                )
                                ReportExporter.shareFile(context, file, ReportExporter.MIME_XLSX, "Sales History Excel (.xlsx)")
                            }
                        },
                        modifier = Modifier.testTag("export_sales_excel_button")
                    ) {
                        Icon(Icons.Default.TableChart, contentDescription = "Export Sales Excel")
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 16.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = activeTab == "SALES",
                    onClick = { activeTab = "SALES" },
                    label = { Text("Sales (${filtered.size})") }
                )
                FilterChip(
                    selected = activeTab == "QUOTES",
                    onClick = { activeTab = "QUOTES" },
                    leadingIcon = if (!entitlements.capabilities.featureQuotes) {
                        { Icon(Icons.Default.Lock, contentDescription = null, modifier = Modifier.size(16.dp)) }
                    } else null,
                    label = {
                        Text(
                            if (entitlements.capabilities.featureQuotes) "Quotes (${filteredQuotes.size})"
                            else "Quotes (Starter+)"
                        )
                    },
                    modifier = Modifier.testTag("sales_history_quotes_tab")
                )
            }
            Spacer(modifier = Modifier.height(6.dp))
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text(if (activeTab == "SALES") "Search invoice or customer..." else "Search quote # or customer...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(modifier = Modifier.height(10.dp))

            if (activeTab == "SALES") {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(filtered, key = { it.id }) { sale ->
                        Card(
                            modifier = Modifier.fillMaxWidth().clickable { onNavigate(AppRoute.SaleDetail(sale.id)) },
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                        ) {
                            Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("${sale.invoiceNumber} • ${sale.customerName}", style = MaterialTheme.typography.titleMedium)
                                    Text("${sale.paymentMethod} • ${fmt.format(Date(sale.createdAt))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Spacer(modifier = Modifier.height(4.dp))
                                    StatusPill(
                                        text = sale.status,
                                        containerColor = when (sale.status) {
                                            "REVERSED" -> DangerRedContainer
                                            "CREDIT", "PARTIAL" -> WarningAmberContainer
                                            else -> EmeraldContainer
                                        },
                                        contentColor = when (sale.status) {
                                            "REVERSED" -> DangerRed
                                            "CREDIT", "PARTIAL" -> WarningAmber
                                            else -> OnEmeraldContainer
                                        }
                                    )
                                }
                                Text(
                                    FinanceEngine.formatMoney(sale.totalMinor, currency),
                                    fontFamily = MonoFontFamily,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            } else if (!entitlements.capabilities.featureQuotes) {
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = WarningAmberContainer),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Proforma Quotes & 1-Click Conversion", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text("Send branded Proforma Quote PDFs via WhatsApp and convert accepted quotes into live POS sales in one tap. Available on Starter plan and above.")
                        Button(onClick = { onNavigate(AppRoute.Subscriptions) }) {
                            Text("Upgrade to Starter")
                        }
                    }
                }
            } else if (filteredQuotes.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Default.Description,
                    title = "No Proforma Quotes Yet",
                    description = "Build a cart in POS Checkout and tap 'Save as Proforma Quote' to generate PDF/WhatsApp quotes."
                )
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(filteredQuotes, key = { it.id }) { q ->
                        val lines = remember(q.itemsSummaryJson) { viewModel.parseQuoteLines(q.itemsSummaryJson) }
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${q.quoteNumber} • ${q.customerName}", style = MaterialTheme.typography.titleMedium)
                                        Text("${lines.size} item(s) • Valid until ${SimpleDateFormat("dd MMM yyyy", Locale.getDefault()).format(Date(q.validUntil))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Column(horizontalAlignment = Alignment.End) {
                                        Text(FinanceEngine.formatMoney(q.totalMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                                        StatusPill(
                                            text = q.status,
                                            containerColor = if (q.status == "CONVERTED") EmeraldContainer else WarningAmberContainer,
                                            contentColor = if (q.status == "CONVERTED") OnEmeraldContainer else WarningAmber
                                        )
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = {
                                            viewModel.runWithExportQuota {
                                                val file = ReportExporter.exportQuotePdf(context, business, settings, q, lines)
                                                ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Proforma Quote #${q.quoteNumber}")
                                            }
                                        },
                                        modifier = Modifier.weight(1f).height(48.dp)
                                    ) {
                                        Icon(Icons.Default.PictureAsPdf, contentDescription = "Quote PDF", modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("PDF")
                                    }
                                    OutlinedButton(
                                        onClick = {
                                            val text = ReportExporter.buildWhatsAppQuoteText(
                                                business = business,
                                                quote = q,
                                                lines = lines,
                                                receiptFooter = settings?.receiptFooter.orEmpty()
                                            )
                                            ReportExporter.shareTextOnWhatsAppOrChooser(context, text, q.customerPhone)
                                        },
                                        modifier = Modifier.weight(1f).height(48.dp)
                                    ) {
                                        Icon(Icons.Default.Share, contentDescription = "Share WhatsApp", modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("WhatsApp")
                                    }
                                    if (q.status != "CONVERTED") {
                                        Button(
                                            onClick = {
                                                viewModel.convertQuoteToSale(q) { sale ->
                                                    onNavigate(AppRoute.DigitalReceipt(sale.id))
                                                }
                                            },
                                            modifier = Modifier.weight(1.3f).height(48.dp)
                                        ) {
                                            Text("Convert", maxLines = 1)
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
}

@Composable
fun SaleDetailScreen(
    viewModel: MainViewModel,
    saleId: String,
    onNavigateReceipt: () -> Unit,
    onBack: () -> Unit
) {
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val bizId = business?.id ?: return
    val currency = business?.currencyCode ?: "NGN"
    val canReverseSale = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.REVERSE_SALE)

    val sale by viewModel.opsRepo.observeSale(saleId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val items by viewModel.opsRepo.observeSaleItems(saleId, bizId).collectAsStateWithLifecycle(initialValue = emptyList())
    var showReverseDialog by remember { mutableStateOf(false) }
    var reverseReason by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = sale?.invoiceNumber ?: "Sale Details", onBack = onBack) }) { innerPadding ->
        val s = sale ?: return@Scaffold
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Customer: ${s.customerName}", style = MaterialTheme.typography.titleMedium)
                        Text("Payment: ${s.paymentMethod} • Status: ${s.status}", style = MaterialTheme.typography.bodyMedium)
                        Text("Total: ${FinanceEngine.formatMoney(s.totalMinor, currency)}", fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                        Text("Paid: ${FinanceEngine.formatMoney(s.amountPaidMinor, currency)} • Balance: ${FinanceEngine.formatMoney(s.balanceDueMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                        val profit = (s.totalMinor - s.taxMinor) - s.totalCostMinor
                        Text("Historical Gross Profit: ${FinanceEngine.formatMoney(profit, currency)}", color = EmeraldGreen, fontWeight = FontWeight.SemiBold)
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(onClick = onNavigateReceipt, modifier = Modifier.weight(1f)) {
                                Icon(Icons.AutoMirrored.Filled.ReceiptLong, contentDescription = null)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Receipt")
                            }
                            if (s.status != "REVERSED" && canReverseSale) {
                                OutlinedButton(onClick = { showReverseDialog = true }, modifier = Modifier.weight(1f)) {
                                    Text("Reverse / Refund", color = DangerRed)
                                }
                            }
                        }
                    }
                }
            }
            item { Text("Line Items (Historical Snapshot)", style = MaterialTheme.typography.titleMedium) }
            items(items, key = { it.id }) { line ->
                Card(shape = RoundedCornerShape(12.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(modifier = Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text(line.productName, style = MaterialTheme.typography.titleMedium)
                            Text("${line.quantity} x ${FinanceEngine.formatMoney(line.unitSellingPriceMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                        }
                        Text(FinanceEngine.formatMoney(line.lineTotalMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }

    if (showReverseDialog) {
        AlertDialog(
            onDismissRequest = { showReverseDialog = false },
            title = { Text("Authorize Sale Reversal") },
            text = {
                OutlinedTextField(
                    value = reverseReason,
                    onValueChange = { reverseReason = it },
                    label = { Text("Reason for refund/reversal") },
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(onClick = {
                    scope.launch {
                        viewModel.opsRepo.reverseSale(bizId, saleId, reverseReason, activeOperatorName)
                        showReverseDialog = false
                    }
                }) { Text("Confirm Reversal") }
            },
            dismissButton = {
                TextButton(onClick = { showReverseDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
fun DigitalReceiptScreen(
    viewModel: MainViewModel,
    saleId: String,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val settings by viewModel.activeBusinessSettings.collectAsStateWithLifecycle()
    val bizId = business?.id ?: return
    val currency = business?.currencyCode ?: "NGN"

    val sale by viewModel.opsRepo.observeSale(saleId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val items by viewModel.opsRepo.observeSaleItems(saleId, bizId).collectAsStateWithLifecycle(initialValue = emptyList())
    val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())

    Scaffold(topBar = { IbkhaTopBar(title = "Official Receipt", onBack = onBack) }) { innerPadding ->
        val s = sale ?: return@Scaffold
        val bizName = business?.name?.takeIf { it.isNotBlank() } ?: "IBKHABUDGET"
        val statusBg = when (s.status) {
            "REVERSED" -> DangerRedContainer
            "CREDIT", "PARTIAL" -> WarningAmberContainer
            else -> EmeraldContainer
        }
        val statusFg = when (s.status) {
            "REVERSED" -> DangerRed
            "CREDIT", "PARTIAL" -> WarningAmber
            else -> OnEmeraldContainer
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    // Branded Business Header with Logo
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IbkhaLogoAvatar(
                            logoUri = business?.logoUri,
                            businessName = bizName,
                            size = 56.dp,
                            cornerRadius = 14.dp
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = bizName,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold
                            )
                            if (!business?.address.isNullOrBlank()) {
                                Text(
                                    text = business!!.address,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            val contactLine = listOfNotNull(
                                business?.phone?.takeIf { it.isNotBlank() },
                                business?.email?.takeIf { it.isNotBlank() }
                            ).joinToString(" • ")
                            if (contactLine.isNotBlank()) {
                                Text(
                                    text = contactLine,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        StatusPill(
                            text = s.status,
                            containerColor = statusBg,
                            contentColor = statusFg
                        )
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    // Invoice & Transaction Metadata
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Receipt No.", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(s.invoiceNumber, fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Date", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(fmt.format(Date(s.createdAt)), style = MaterialTheme.typography.bodySmall)
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Customer", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(s.customerName, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Cashier • Method", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("${s.cashierName} • ${s.paymentMethod}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }

                    // Itemized Table Header
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.55f), RoundedCornerShape(8.dp))
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("ITEM", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1.3f))
                        Text("QTY × PRICE", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f), textAlign = TextAlign.End)
                        Text("TOTAL", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(0.9f), textAlign = TextAlign.End)
                    }

                    items.forEachIndexed { idx, item ->
                        val qtyText = if (item.quantity % 1.0 == 0.0) item.quantity.toInt().toString() else String.format(Locale.US, "%.2f", item.quantity)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 4.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = item.productName,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.weight(1.3f),
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "$qtyText × ${FinanceEngine.formatMoney(item.unitSellingPriceMinor, currency)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                                textAlign = TextAlign.End
                            )
                            Text(
                                text = FinanceEngine.formatMoney(item.lineTotalMinor, currency),
                                fontFamily = MonoFontFamily,
                                fontWeight = FontWeight.SemiBold,
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.weight(0.9f),
                                textAlign = TextAlign.End
                            )
                        }
                        if (idx < items.lastIndex) {
                            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
                        }
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Subtotal", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(FinanceEngine.formatMoney(s.subtotalMinor, currency), fontFamily = MonoFontFamily)
                    }
                    if (s.discountMinor > 0L) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Discount", style = MaterialTheme.typography.bodyMedium, color = EmeraldGreen)
                            Text("-${FinanceEngine.formatMoney(s.discountMinor, currency)}", fontFamily = MonoFontFamily, color = EmeraldGreen)
                        }
                    }
                    if (s.taxMinor > 0L) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("VAT / Tax", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(FinanceEngine.formatMoney(s.taxMinor, currency), fontFamily = MonoFontFamily)
                        }
                    }

                    Surface(
                        color = DeepGreen,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("GRAND TOTAL", color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                            Text(
                                FinanceEngine.formatMoney(s.totalMinor, currency),
                                fontFamily = MonoFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp,
                                color = Color.White
                            )
                        }
                    }

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Paid (${s.paymentMethod})", fontWeight = FontWeight.Medium)
                        Text(FinanceEngine.formatMoney(s.amountPaidMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.SemiBold)
                    }
                    if (s.balanceDueMinor > 0L) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Balance Due", color = DangerRed, fontWeight = FontWeight.Bold)
                            Text(FinanceEngine.formatMoney(s.balanceDueMinor, currency), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold, color = DangerRed)
                        }
                    }
                    if (s.notes.isNotBlank()) {
                        Text("Note: ${s.notes}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Text(
                            text = settings?.receiptFooter?.takeIf { it.isNotBlank() } ?: "Thank you for your patronage!",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center
                        )
                        Text(
                            text = "Powered by IBKHABUDGET",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = {
                        val text = buildString {
                            appendLine("*$bizName RECEIPT*")
                            if (!business?.address.isNullOrBlank()) appendLine(business!!.address)
                            if (!business?.phone.isNullOrBlank()) appendLine("Tel: ${business!!.phone}")
                            appendLine("Invoice: ${s.invoiceNumber} (${s.status})")
                            appendLine("Date: ${fmt.format(Date(s.createdAt))}")
                            appendLine("Customer: ${s.customerName}")
                            appendLine("---")
                            items.forEach {
                                val qtyText = if (it.quantity % 1.0 == 0.0) it.quantity.toInt().toString() else it.quantity.toString()
                                appendLine("- ${it.productName} ($qtyText × ${FinanceEngine.formatMoney(it.unitSellingPriceMinor, currency)}): ${FinanceEngine.formatMoney(it.lineTotalMinor, currency)}")
                            }
                            appendLine("---")
                            if (s.discountMinor > 0L) appendLine("Discount: -${FinanceEngine.formatMoney(s.discountMinor, currency)}")
                            if (s.taxMinor > 0L) appendLine("Tax: ${FinanceEngine.formatMoney(s.taxMinor, currency)}")
                            appendLine("*Total: ${FinanceEngine.formatMoney(s.totalMinor, currency)}*")
                            appendLine("Paid (${s.paymentMethod}): ${FinanceEngine.formatMoney(s.amountPaidMinor, currency)}")
                            if (s.balanceDueMinor > 0L) appendLine("Balance Due: ${FinanceEngine.formatMoney(s.balanceDueMinor, currency)}")
                            appendLine(settings?.receiptFooter?.takeIf { it.isNotBlank() } ?: "Thank you for your patronage!")
                        }
                        ReportExporter.shareTextOnWhatsAppOrChooser(context, text)
                    },
                    modifier = Modifier.weight(1f).testTag("receipt_share_whatsapp_button")
                ) {
                    Icon(Icons.Default.Share, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("WhatsApp")
                }

                OutlinedButton(
                    onClick = {
                        viewModel.runWithExportQuota {
                            val file = ReportExporter.exportSalesReceiptPdf(
                                context = context,
                                business = business,
                                settings = settings,
                                sale = s,
                                items = items
                            )
                            ReportExporter.shareFile(context, file, ReportExporter.MIME_PDF, "Receipt ${s.invoiceNumber}")
                        }
                    },
                    modifier = Modifier.weight(1f).testTag("receipt_export_pdf_button")
                ) {
                    Icon(Icons.Default.Print, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("PDF / Print")
                }
            }
        }
    }
}
