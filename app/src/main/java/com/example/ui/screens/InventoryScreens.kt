package com.example.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Archive
import androidx.compose.material.icons.filled.Category
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Inventory2
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.UploadFile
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
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.finance.FinanceEngine
import com.example.core.media.MediaStorageHelper
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.core.security.SecurityUtils
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.ProductEntity
import com.example.data.local.entity.StockMovementEntity
import com.example.ui.components.EmptyStateView
import com.example.ui.components.IbkhaProductImage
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
fun ProductListScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit
) {
    val context = LocalContext.current
    val products by viewModel.products.collectAsStateWithLifecycle()
    val allBusinessProducts by viewModel.allBusinessProducts.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val isBusinessOwner by viewModel.isBusinessOwner.collectAsStateWithLifecycle()
    val canManageInventory = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.INVENTORY)
    val currency = business?.currencyCode ?: "NGN"
    val maxProducts = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(entitlements.limits.maxProducts)

    var search by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("ALL") }
    var stockFilter by remember { mutableStateOf("ALL") }
    var showCsvDialog by remember { mutableStateOf(false) }
    var csvText by remember { mutableStateOf("") }
    var showTransferDialog by remember { mutableStateOf(false) }
    var showQuickCountDialog by remember { mutableStateOf(false) }
    var upgradePrompt by remember { mutableStateOf<Pair<String, String>?>(null) }

    val csvFileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            runCatching {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
            }.onSuccess { text ->
                if (!text.isNullOrBlank()) csvText = text
            }
        }
    }

    val filtered = remember(products, search, selectedCategory, stockFilter) {
        products.filter { p ->
            val matchesQuery = search.isBlank() ||
                p.name.contains(search, true) ||
                p.sku.contains(search, true) ||
                p.barcode.contains(search, true)
            val matchesCat = selectedCategory == "ALL" || p.categoryName == selectedCategory
            val matchesStock = when (stockFilter) {
                "LOW" -> p.quantity > 0.0 && p.quantity <= p.minStockLevel
                "OUT" -> p.quantity <= 0.0
                else -> true
            }
            matchesQuery && matchesCat && matchesStock
        }
    }

    Scaffold(
        floatingActionButton = {
            if (canManageInventory) {
                FloatingActionButton(
                    onClick = { onNavigate(AppRoute.AddEditProduct(null)) },
                    containerColor = MaterialTheme.colorScheme.secondary,
                    contentColor = Color.White,
                    modifier = Modifier.testTag("add_product_fab")
                ) {
                    Icon(Icons.Default.Add, contentDescription = "Add product")
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 16.dp)
        ) {
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Inventory & Stock", style = MaterialTheme.typography.headlineSmall)
                Row {
                    IconButton(onClick = { onNavigate(AppRoute.Categories) }) {
                        Icon(Icons.Default.Category, contentDescription = "Categories")
                    }
                    IconButton(onClick = { onNavigate(AppRoute.StockHistory) }) {
                        Icon(Icons.Default.History, contentDescription = "Stock history")
                    }
                    IconButton(onClick = { onNavigate(AppRoute.BarcodeScanner("INVENTORY")) }) {
                        Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan barcode")
                    }
                }
            }

            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search name, SKU, or barcode...") },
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
                FilterChip(selected = stockFilter == "ALL", onClick = { stockFilter = "ALL" }, label = { Text("All (${products.size})") })
                FilterChip(selected = stockFilter == "LOW", onClick = { stockFilter = "LOW" }, label = { Text("Low Stock") })
                FilterChip(selected = stockFilter == "OUT", onClick = { stockFilter = "OUT" }, label = { Text("Out of Stock") })
                categories.forEach { cat ->
                    FilterChip(
                        selected = selectedCategory == cat.name,
                        onClick = { selectedCategory = if (selectedCategory == cat.name) "ALL" else cat.name },
                        label = { Text(cat.name) }
                    )
                }
            }
            Spacer(modifier = Modifier.height(8.dp))

            if (maxProducts != Int.MAX_VALUE) {
                val ratio = (products.size.toFloat() / maxProducts.coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)
                val nearCap = products.size >= maxProducts
                Card(
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = if (nearCap) WarningAmberContainer else MaterialTheme.colorScheme.surfaceVariant
                    ),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
                ) {
                    Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "${entitlements.effectivePlan.name}: ${products.size} / $maxProducts products",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = if (nearCap) WarningAmber else MaterialTheme.colorScheme.onSurface
                            )
                            if (isBusinessOwner) {
                                TextButton(
                                    onClick = { onNavigate(AppRoute.Subscriptions) },
                                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp)
                                ) {
                                    Text(if (nearCap) "Upgrade Now" else "Upgrade")
                                }
                            }
                        }
                        LinearProgressIndicator(
                            progress = { ratio },
                            modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(4.dp)),
                            color = if (nearCap) WarningAmber else EmeraldGreen
                        )
                    }
                }
            }

            if (canManageInventory) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            if (entitlements.capabilities.featureBulkImport) {
                                showCsvDialog = true
                            } else {
                                upgradePrompt = "Bulk CSV Product Import" to
                                    "Import dozens of products from a spreadsheet in seconds. Available on Starter plan and above."
                            }
                        },
                        modifier = Modifier.weight(1f).height(48.dp).testTag("inventory_csv_import_button")
                    ) {
                        Icon(
                            imageVector = if (entitlements.capabilities.featureBulkImport) Icons.Default.UploadFile else Icons.Default.Lock,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            if (entitlements.capabilities.featureBulkImport) "CSV Import" else "CSV (Starter+)",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    OutlinedButton(
                        onClick = {
                            if (!entitlements.capabilities.featureBranchTransfers) {
                                upgradePrompt = "Branch Stock Transfers" to
                                    "Move inventory atomically between store branches with full audit trails. Available on Business Plus."
                            } else if (branches.size < 2) {
                                viewModel.showMessage("Add a second branch in Business Settings to transfer stock.")
                            } else {
                                showTransferDialog = true
                            }
                        },
                        modifier = Modifier.weight(1f).height(48.dp).testTag("inventory_branch_transfer_button")
                    ) {
                        Icon(
                            imageVector = if (entitlements.capabilities.featureBranchTransfers) Icons.Default.SwapHoriz else Icons.Default.Lock,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            if (entitlements.capabilities.featureBranchTransfers) "Transfer" else "Transfer (Biz+)",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                OutlinedButton(
                    onClick = { showQuickCountDialog = true },
                    enabled = products.isNotEmpty(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 8.dp)
                        .height(48.dp)
                        .testTag("inventory_quick_count_button")
                ) {
                    Icon(
                        imageVector = Icons.Default.Checklist,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Quick Physical Stock Count")
                }
            }

            if (filtered.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Default.Inventory2,
                    title = "No Products Found",
                    description = "Add products with cost, retail & wholesale prices to track stock levels and margins.",
                    actionLabel = if (canManageInventory) "Add Product" else null,
                    onAction = if (canManageInventory) { { onNavigate(AppRoute.AddEditProduct(null)) } } else null
                )
            } else {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(bottom = 84.dp)
                ) {
                    items(filtered, key = { it.id }) { p ->
                        ProductRowCard(product = p, currency = currency) {
                            onNavigate(AppRoute.ProductDetail(p.id))
                        }
                    }
                }
            }
        }
    }

    if (showCsvDialog) {
        val parsedPreview = remember(csvText) { FinanceEngine.parseProductCsv(csvText) }
        AlertDialog(
            onDismissRequest = { showCsvDialog = false },
            title = { Text("Bulk CSV Product Import") },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        "Columns: name, category, sku, barcode, cost, selling, wholesale, qty, min_stock, unit",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { csvFileLauncher.launch("text/*") },
                            modifier = Modifier.weight(1f)
                        ) { Text("Pick .csv File") }
                        OutlinedButton(
                            onClick = {
                                csvText = "name,category,sku,barcode,cost,selling,wholesale,qty,min_stock,unit\n" +
                                    "Peak Milk 400g,Groceries,MILK-400,,1800,2400,2200,24,6,tin\n" +
                                    "Golden Penny Pasta 500g,Groceries,PASTA-500,,850,1200,1100,40,10,pack"
                            },
                            modifier = Modifier.weight(1f)
                        ) { Text("Load Sample") }
                    }
                    OutlinedTextField(
                        value = csvText,
                        onValueChange = { csvText = it },
                        label = { Text("Paste CSV rows here") },
                        minLines = 5,
                        maxLines = 8,
                        modifier = Modifier.fillMaxWidth().testTag("csv_import_text_field")
                    )
                    if (csvText.isNotBlank()) {
                        Text(
                            text = "${parsedPreview.rows.size} valid row(s) detected" +
                                if (parsedPreview.errors.isNotEmpty()) " • ${parsedPreview.errors.size} skipped" else "",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (parsedPreview.rows.isNotEmpty()) EmeraldGreen else DangerRed
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = parsedPreview.rows.isNotEmpty(),
                    onClick = {
                        viewModel.bulkImportCsv(csvText) {
                            csvText = ""
                            showCsvDialog = false
                        }
                    },
                    modifier = Modifier.testTag("csv_import_confirm_button")
                ) { Text("Import (${parsedPreview.rows.size})") }
            },
            dismissButton = { TextButton(onClick = { showCsvDialog = false }) { Text("Cancel") } }
        )
    }

    if (showTransferDialog && branches.size >= 2) {
        val defaultFrom = prefs.activeBranchId ?: branches.first().id
        val defaultTo = branches.firstOrNull { it.id != defaultFrom }?.id ?: branches.last().id
        var fromBranchId by remember { mutableStateOf(defaultFrom) }
        var toBranchId by remember { mutableStateOf(defaultTo) }
        var fromExpanded by remember { mutableStateOf(false) }
        var toExpanded by remember { mutableStateOf(false) }
        val sourceProducts = remember(allBusinessProducts, fromBranchId) {
            allBusinessProducts.filter { it.quantity > 0.0 && (it.branchId.isBlank() || it.branchId == fromBranchId) }
        }
        var selectedProd by remember(sourceProducts) { mutableStateOf(sourceProducts.firstOrNull()) }
        var prodExpanded by remember { mutableStateOf(false) }
        var qtyText by remember { mutableStateOf("1") }
        var notesText by remember { mutableStateOf("") }

        AlertDialog(
            onDismissRequest = { showTransferDialog = false },
            title = { Text("Transfer Stock Between Branches") },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    ExposedDropdownMenuBox(expanded = fromExpanded, onExpandedChange = { fromExpanded = !fromExpanded }) {
                        OutlinedTextField(
                            value = branches.firstOrNull { it.id == fromBranchId }?.name ?: "Source Branch",
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("From Branch") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = fromExpanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                        )
                        ExposedDropdownMenu(expanded = fromExpanded, onDismissRequest = { fromExpanded = false }) {
                            branches.forEach { b ->
                                DropdownMenuItem(text = { Text(b.name) }, onClick = {
                                    fromBranchId = b.id
                                    if (toBranchId == b.id) {
                                        toBranchId = branches.firstOrNull { it.id != b.id }?.id ?: toBranchId
                                    }
                                    fromExpanded = false
                                })
                            }
                        }
                    }
                    ExposedDropdownMenuBox(expanded = toExpanded, onExpandedChange = { toExpanded = !toExpanded }) {
                        OutlinedTextField(
                            value = branches.firstOrNull { it.id == toBranchId }?.name ?: "Destination Branch",
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("To Branch") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = toExpanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                        )
                        ExposedDropdownMenu(expanded = toExpanded, onDismissRequest = { toExpanded = false }) {
                            branches.filter { it.id != fromBranchId }.forEach { b ->
                                DropdownMenuItem(text = { Text(b.name) }, onClick = { toBranchId = b.id; toExpanded = false })
                            }
                        }
                    }
                    ExposedDropdownMenuBox(expanded = prodExpanded, onExpandedChange = { prodExpanded = !prodExpanded }) {
                        OutlinedTextField(
                            value = selectedProd?.let { "${it.name} (${it.quantity} ${it.unit})" } ?: "No available stock",
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Product") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = prodExpanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                        )
                        ExposedDropdownMenu(expanded = prodExpanded, onDismissRequest = { prodExpanded = false }) {
                            sourceProducts.forEach { p ->
                                DropdownMenuItem(
                                    text = { Text("${p.name} (${p.quantity} ${p.unit})") },
                                    onClick = { selectedProd = p; prodExpanded = false }
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = qtyText,
                        onValueChange = { qtyText = it },
                        label = { Text("Quantity to Transfer") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = notesText,
                        onValueChange = { notesText = it },
                        label = { Text("Dispatch Note (Optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                val qty = qtyText.toDoubleOrNull() ?: 0.0
                val prod = selectedProd
                Button(
                    enabled = prod != null && qty > 0.0 && qty <= prod.quantity && fromBranchId != toBranchId,
                    onClick = {
                        if (prod != null) {
                            viewModel.transferStockBetweenBranches(
                                fromBranchId = fromBranchId,
                                toBranchId = toBranchId,
                                productId = prod.id,
                                quantity = qty,
                                notes = notesText
                            ) {
                                showTransferDialog = false
                            }
                        }
                    },
                    modifier = Modifier.testTag("confirm_branch_transfer_button")
                ) { Text("Confirm Transfer") }
            },
            dismissButton = { TextButton(onClick = { showTransferDialog = false }) { Text("Cancel") } }
        )
    }

    if (upgradePrompt != null) {
        val (title, body) = upgradePrompt!!
        AlertDialog(
            onDismissRequest = { upgradePrompt = null },
            title = { Text(title) },
            text = { Text(body) },
            confirmButton = {
                Button(onClick = {
                    upgradePrompt = null
                    onNavigate(AppRoute.Subscriptions)
                }) { Text("View Plans") }
            },
            dismissButton = {
                TextButton(onClick = { upgradePrompt = null }) { Text("Not Now") }
            }
        )
    }

    if (showQuickCountDialog) {
        var countSearch by remember { mutableStateOf("") }
        var auditReason by remember { mutableStateOf("Physical shelf count audit") }
        var countInputs by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
        val changedMap = remember(products, countInputs) {
            buildMap<String, Double> {
                products.forEach { p ->
                    val raw = countInputs[p.id]?.trim().orEmpty()
                    if (raw.isNotEmpty()) {
                        val parsed = raw.toDoubleOrNull()
                        if (parsed != null && parsed >= 0.0 && kotlin.math.abs(parsed - p.quantity) > 0.0001) {
                            put(p.id, parsed)
                        }
                    }
                }
            }
        }
        val matchingProducts = remember(products, countSearch) {
            val q = countSearch.trim()
            if (q.isEmpty()) products else products.filter {
                it.name.contains(q, ignoreCase = true) ||
                    it.sku.contains(q, ignoreCase = true) ||
                    it.barcode.contains(q, ignoreCase = true)
            }
        }

        AlertDialog(
            onDismissRequest = { showQuickCountDialog = false },
            title = { Text("Quick Physical Stock Count") },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Enter actual shelf counts. Changed items: ${changedMap.size}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    OutlinedTextField(
                        value = auditReason,
                        onValueChange = { auditReason = it },
                        label = { Text("Audit Reason") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = countSearch,
                        onValueChange = { countSearch = it },
                        placeholder = { Text("Filter SKUs...") },
                        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    matchingProducts.take(40).forEach { prod ->
                        val raw = countInputs[prod.id] ?: ""
                        val parsed = raw.toDoubleOrNull()
                        val delta = if (parsed != null && parsed >= 0.0) parsed - prod.quantity else 0.0
                        val hasChange = parsed != null && parsed >= 0.0 && kotlin.math.abs(delta) > 0.0001
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = prod.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "Sys: ${prod.quantity} ${prod.unit}" +
                                        if (hasChange) {
                                            val sign = if (delta > 0) "+" else ""
                                            " • Diff $sign${"%.2f".format(delta).trimEnd('0').trimEnd('.')}"
                                        } else "",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = when {
                                        !hasChange -> MaterialTheme.colorScheme.onSurfaceVariant
                                        delta > 0 -> EmeraldGreen
                                        else -> DangerRed
                                    }
                                )
                            }
                            OutlinedTextField(
                                value = raw,
                                onValueChange = { v -> countInputs = countInputs + (prod.id to v) },
                                placeholder = { Text(prod.quantity.toString()) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier
                                    .width(96.dp)
                                    .testTag("stock_count_input_${prod.id}")
                            )
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = changedMap.isNotEmpty(),
                    onClick = {
                        viewModel.submitBatchStockCount(changedMap, auditReason) {
                            showQuickCountDialog = false
                        }
                    },
                    modifier = Modifier.testTag("confirm_quick_stock_count_button")
                ) {
                    Text("Apply (${changedMap.size})")
                }
            },
            dismissButton = {
                TextButton(onClick = { showQuickCountDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun ProductRowCard(product: ProductEntity, currency: String, onClick: () -> Unit) {
    val isOut = product.quantity <= 0.0
    val isLow = !isOut && product.quantity <= product.minStockLevel
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IbkhaProductImage(
                imageUri = product.imageUri,
                contentDescription = product.name,
                size = 54.dp,
                cornerRadius = 12.dp
            )
            Spacer(modifier = Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(product.name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${product.categoryName} • ${product.sku}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(modifier = Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatusPill(
                        text = "${product.quantity} ${product.unit}",
                        containerColor = when {
                            isOut -> DangerRedContainer
                            isLow -> WarningAmberContainer
                            else -> EmeraldContainer
                        },
                        contentColor = when {
                            isOut -> DangerRed
                            isLow -> WarningAmber
                            else -> OnEmeraldContainer
                        }
                    )
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = FinanceEngine.formatMoney(product.sellingPriceMinor, currency),
                    fontFamily = MonoFontFamily,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = "Cost: ${FinanceEngine.formatMoney(product.purchasePriceMinor, currency)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddEditProductScreen(
    viewModel: MainViewModel,
    productId: String?,
    onScanBarcode: () -> Unit,
    onSaved: () -> Unit,
    onBack: () -> Unit
) {
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val scannedCode by viewModel.scannedBarcode.collectAsStateWithLifecycle()

    val allProducts by viewModel.allProductsIncludingArchived.collectAsStateWithLifecycle()

    val isEdit = productId != null
    val existingProduct = remember(productId, allProducts) {
        allProducts.firstOrNull { it.id == productId }
    }

    val context = LocalContext.current
    var name by remember(existingProduct) { mutableStateOf(existingProduct?.name ?: "") }
    var categoryName by remember(existingProduct) { mutableStateOf(existingProduct?.categoryName ?: "General") }
    var catExpanded by remember { mutableStateOf(false) }
    var sku by remember(existingProduct) { mutableStateOf(existingProduct?.sku ?: SecurityUtils.generateSku()) }
    var barcode by remember(existingProduct) { mutableStateOf(existingProduct?.barcode ?: "") }
    var purchasePrice by remember(existingProduct) { mutableStateOf(existingProduct?.let { FinanceEngine.minorToEditableString(it.purchasePriceMinor) } ?: "") }
    var sellingPrice by remember(existingProduct) { mutableStateOf(existingProduct?.let { FinanceEngine.minorToEditableString(it.sellingPriceMinor) } ?: "") }
    var wholesalePrice by remember(existingProduct) { mutableStateOf(existingProduct?.let { FinanceEngine.minorToEditableString(it.wholesalePriceMinor) } ?: "") }
    var initialQty by remember { mutableStateOf("0") }
    var minStock by remember(existingProduct) { mutableStateOf(existingProduct?.minStockLevel?.toString() ?: "5") }
    var unit by remember(existingProduct) { mutableStateOf(existingProduct?.unit ?: "pcs") }
    var expiryDaysText by remember { mutableStateOf("") }
    var imageUriPath by remember(existingProduct) { mutableStateOf(existingProduct?.imageUri) }
    var imageCleared by remember(existingProduct) { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(scannedCode) {
        if (!scannedCode.isNullOrBlank()) {
            barcode = scannedCode!!
            viewModel.setScannedBarcode(null)
        }
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val persisted = MediaStorageHelper.persistImage(context, uri, "products")
                if (persisted != null) {
                    imageUriPath = persisted
                    imageCleared = false
                } else {
                    error = "Could not compress selected image. Please choose another photo."
                }
            }
        }
    }

    Scaffold(
        topBar = { IbkhaTopBar(title = if (isEdit) "Edit Product" else "Add Product", onBack = onBack) }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .clickable {
                            photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        }
                        .testTag("product_image_picker")
                ) {
                    IbkhaProductImage(
                        imageUri = imageUriPath,
                        contentDescription = name.ifBlank { "Product Photo" },
                        size = 76.dp,
                        cornerRadius = 16.dp
                    )
                }
                Spacer(modifier = Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text("Product Photo", style = MaterialTheme.typography.titleSmall)
                    Text(
                        if (!imageUriPath.isNullOrBlank()) "Photo synced to Firebase for catalog & POS" else "Tap thumbnail to choose an image",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(
                            onClick = {
                                photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            },
                            contentPadding = PaddingValues(horizontal = 4.dp)
                        ) { Text(if (imageUriPath.isNullOrBlank()) "Select Photo" else "Change") }
                        if (!imageUriPath.isNullOrBlank()) {
                            TextButton(
                                onClick = {
                                    imageUriPath = null
                                    imageCleared = true
                                },
                                contentPadding = PaddingValues(horizontal = 4.dp)
                            ) { Text("Remove", color = DangerRed) }
                        }
                    }
                }
            }

            OutlinedTextField(
                value = name,
                onValueChange = { name = it; error = null },
                label = { Text("Product Name *") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("product_name_input")
            )

            ExposedDropdownMenuBox(expanded = catExpanded, onExpandedChange = { catExpanded = !catExpanded }) {
                OutlinedTextField(
                    value = categoryName,
                    onValueChange = { categoryName = it },
                    label = { Text("Category") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = catExpanded) },
                    modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryEditable, enabled = true).fillMaxWidth()
                )
                ExposedDropdownMenu(expanded = catExpanded, onDismissRequest = { catExpanded = false }) {
                    val catList = categories.map { it.name }.ifEmpty { listOf("General", "Provisions", "Beverages", "Pharmacy", "Electronics") }
                    catList.forEach { cat ->
                        DropdownMenuItem(text = { Text(cat) }, onClick = { categoryName = cat; catExpanded = false })
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = sku,
                    onValueChange = { sku = it },
                    label = { Text("SKU") },
                    enabled = !isEdit,
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                if (!isEdit) {
                    TextButton(onClick = { sku = SecurityUtils.generateSku() }) { Text("New SKU") }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = barcode,
                    onValueChange = { barcode = it },
                    label = { Text("Barcode (EAN/UPC)") },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = onScanBarcode) {
                    Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan barcode")
                }
                TextButton(onClick = { barcode = SecurityUtils.generateEan13Barcode() }) {
                    Text("Gen")
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = purchasePrice,
                    onValueChange = { purchasePrice = it },
                    label = { Text("Cost Price") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f).testTag("product_cost_input")
                )
                OutlinedTextField(
                    value = sellingPrice,
                    onValueChange = { sellingPrice = it },
                    label = { Text("Selling Price *") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f).testTag("product_sell_input")
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = wholesalePrice,
                    onValueChange = { wholesalePrice = it },
                    label = { Text("Wholesale Price") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = unit,
                    onValueChange = { unit = it },
                    label = { Text("Unit (pcs/kg/carton)") },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (!isEdit) {
                    OutlinedTextField(
                        value = initialQty,
                        onValueChange = { initialQty = it },
                        label = { Text("Opening Stock") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.weight(1f).testTag("product_qty_input")
                    )
                }
                OutlinedTextField(
                    value = minStock,
                    onValueChange = { minStock = it },
                    label = { Text("Min Alert Level") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
            }

            if (isEdit) {
                Text(
                    "Note: Stock quantity is locked during metadata edits to protect the stock movement ledger. Use Stock Adjustment or Purchases to change stock.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            OutlinedTextField(
                value = expiryDaysText,
                onValueChange = { expiryDaysText = it },
                label = { Text("Days until expiry (optional)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            if (error != null) Text(error!!, color = MaterialTheme.colorScheme.error)

            Button(
                onClick = {
                    val biz = business ?: return@Button
                    val uid = biz.ownerUserId.ifBlank { user?.id ?: "" }
                    val branchId = viewModel.preferences.value.activeBranchId ?: branches.firstOrNull()?.id ?: ""
                    val costMinor = FinanceEngine.parseMajorToMinor(purchasePrice)
                    val sellMinor = FinanceEngine.parseMajorToMinor(sellingPrice)
                    val wholesaleMinor = FinanceEngine.parseMajorToMinor(wholesalePrice)
                    val expiryMs = expiryDaysText.toLongOrNull()?.let { System.currentTimeMillis() + it * 86_400_000L }

                    scope.launch {
                        val res = if (!isEdit) {
                            viewModel.opsRepo.addProduct(
                                userId = uid,
                                businessId = biz.id,
                                branchId = branchId,
                                name = name,
                                categoryName = categoryName,
                                sku = sku,
                                barcode = barcode,
                                purchasePriceMinor = costMinor,
                                sellingPriceMinor = sellMinor,
                                wholesalePriceMinor = wholesaleMinor,
                                initialQuantity = initialQty.toDoubleOrNull() ?: 0.0,
                                minStockLevel = minStock.toDoubleOrNull() ?: 5.0,
                                unit = unit,
                                expiryDate = expiryMs,
                                imageUri = imageUriPath,
                                performedBy = activeOperatorName
                            ).map { Unit }
                        } else {
                            viewModel.opsRepo.updateProductMetadata(
                                businessId = biz.id,
                                productId = productId,
                                name = name,
                                categoryName = categoryName,
                                barcode = barcode,
                                purchasePriceMinor = costMinor,
                                sellingPriceMinor = sellMinor,
                                wholesalePriceMinor = wholesaleMinor,
                                minStockLevel = minStock.toDoubleOrNull() ?: 5.0,
                                unit = unit,
                                expiryDate = expiryMs ?: existingProduct?.expiryDate,
                                imageUri = imageUriPath,
                                performedBy = activeOperatorName,
                                clearImage = imageCleared
                            )
                        }
                        withContext(Dispatchers.Main) {
                            res.onSuccess { onSaved() }.onFailure { error = it.message }
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().height(52.dp).testTag("save_product_button"),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text(if (isEdit) "Save Changes" else "Create Product")
            }
        }
    }
}

@Composable
fun ProductDetailScreen(
    viewModel: MainViewModel,
    productId: String,
    onNavigate: (AppRoute) -> Unit,
    onBack: () -> Unit
) {
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val canManageInventory = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.INVENTORY)
    val currency = business?.currencyCode ?: "NGN"
    val bizId = business?.id ?: return

    val product by viewModel.opsRepo.observeProduct(productId, bizId).collectAsStateWithLifecycle(initialValue = null)
    val movements by viewModel.opsRepo.observeProductMovements(bizId, productId).collectAsStateWithLifecycle(initialValue = emptyList())
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = product?.name ?: "Product Details",
                onBack = onBack,
                actions = {
                    if (product != null && canManageInventory) {
                        IconButton(onClick = { onNavigate(AppRoute.AddEditProduct(productId)) }) {
                            Icon(Icons.Default.Edit, contentDescription = "Edit product")
                        }
                        IconButton(onClick = {
                            scope.launch {
                                viewModel.opsRepo.archiveProduct(bizId, productId, !(product!!.isArchived), activeOperatorName)
                                withContext(Dispatchers.Main) { onBack() }
                            }
                        }) {
                            Icon(Icons.Default.Archive, contentDescription = "Archive product")
                        }
                    }
                }
            )
        }
    ) { innerPadding ->
        val p = product ?: return@Scaffold
        val fmt = SimpleDateFormat("dd MMM, HH:mm", Locale.getDefault())
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            IbkhaProductImage(
                                imageUri = p.imageUri,
                                contentDescription = p.name,
                                size = 84.dp,
                                cornerRadius = 16.dp
                            )
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(p.name, style = MaterialTheme.typography.titleLarge)
                                Text("${p.categoryName} • SKU: ${p.sku}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary)
                                if (p.barcode.isNotBlank()) Text("Barcode: ${p.barcode}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Column {
                                Text("Available Stock", style = MaterialTheme.typography.labelSmall)
                                Text("${p.quantity} ${p.unit}", style = MaterialTheme.typography.headlineSmall, fontFamily = MonoFontFamily)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text("Selling Price", style = MaterialTheme.typography.labelSmall)
                                Text(FinanceEngine.formatMoney(p.sellingPriceMinor, currency), style = MaterialTheme.typography.headlineSmall, fontFamily = MonoFontFamily, color = EmeraldGreen)
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Cost: ${FinanceEngine.formatMoney(p.purchasePriceMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                            Text("Wholesale: ${FinanceEngine.formatMoney(p.wholesalePriceMinor, currency)}", style = MaterialTheme.typography.bodyMedium)
                        }
                        if (canManageInventory) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Button(
                                onClick = { onNavigate(AppRoute.StockAdjust(p.id)) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.Tune, contentDescription = null)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Adjust Stock / Damage / Transfer")
                            }
                        }
                    }
                }
            }
            item { Text("Stock Movement Ledger", style = MaterialTheme.typography.titleMedium) }
            items(movements, key = { it.id }) { mov ->
                StockMovementRow(mov, fmt)
            }
        }
    }
}

@Composable
fun CategoriesScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val categories by viewModel.categories.collectAsStateWithLifecycle()
    var name by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = "Product Categories", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(16.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("New category name") },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                Button(onClick = {
                    val bizId = business?.id ?: return@Button
                    scope.launch {
                        viewModel.opsRepo.createCategory(bizId, name)
                        name = ""
                    }
                }) { Text("Add") }
            }
            Spacer(modifier = Modifier.height(16.dp))
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(categories, key = { it.id }) { cat: CategoryEntity ->
                    Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(cat.name, style = MaterialTheme.typography.titleMedium)
                            IconButton(onClick = {
                                val bizId = business?.id ?: return@IconButton
                                scope.launch { viewModel.opsRepo.deleteCategory(bizId, cat.id) }
                            }) {
                                Icon(Icons.Default.Delete, contentDescription = "Delete category", tint = DangerRed)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun StockHistoryScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val movements by viewModel.stockMovements.collectAsStateWithLifecycle()
    val transfers by viewModel.branchTransfers.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf("MOVEMENTS") }
    val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())

    Scaffold(topBar = { IbkhaTopBar(title = "Stock & Transfer Audit", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 16.dp)) {
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = tab == "MOVEMENTS",
                    onClick = { tab = "MOVEMENTS" },
                    label = { Text("Movements (${movements.size})") }
                )
                FilterChip(
                    selected = tab == "TRANSFERS",
                    onClick = { tab = "TRANSFERS" },
                    label = { Text("Branch Transfers (${transfers.size})") }
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (tab == "MOVEMENTS") {
                    items(movements, key = { it.id }) { mov -> StockMovementRow(mov, fmt) }
                } else if (transfers.isEmpty()) {
                    item {
                        EmptyStateView(
                            icon = Icons.Default.SwapHoriz,
                            title = "No Branch Transfers Yet",
                            description = "Business Plus inter-branch stock transfers appear here with sender, destination & staff audit trail."
                        )
                    }
                } else {
                    items(transfers, key = { it.id }) { tr ->
                        Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(tr.productName, style = MaterialTheme.typography.titleMedium)
                                    Text("${tr.fromBranchName} → ${tr.toBranchName}", style = MaterialTheme.typography.bodyMedium, color = EmeraldGreen)
                                    if (tr.notes.isNotBlank()) {
                                        Text(tr.notes, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Text("${tr.performedBy} • ${fmt.format(Date(tr.createdAt))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Text(
                                    text = "${tr.quantity} units",
                                    fontFamily = MonoFontFamily,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StockMovementRow(mov: StockMovementEntity, fmt: SimpleDateFormat) {
    val positive = mov.quantityDelta >= 0
    Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Row(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(mov.productName, style = MaterialTheme.typography.titleMedium)
                Text("${mov.movementType} • ${mov.reason}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("${mov.performedBy} • ${fmt.format(Date(mov.createdAt))}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = "${if (positive) "+" else ""}${mov.quantityDelta}",
                    fontFamily = MonoFontFamily,
                    fontWeight = FontWeight.Bold,
                    color = if (positive) EmeraldGreen else DangerRed
                )
                Text("Bal: ${mov.quantityAfter}", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StockAdjustScreen(
    viewModel: MainViewModel,
    initialProductId: String?,
    onDone: () -> Unit,
    onBack: () -> Unit
) {
    val products by viewModel.products.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()

    var selectedProduct by remember(products, initialProductId) {
        mutableStateOf(products.firstOrNull { it.id == initialProductId } ?: products.firstOrNull())
    }
    var prodExpanded by remember { mutableStateOf(false) }
    val types = listOf("ADJUSTMENT", "DAMAGE", "RETURN_IN", "RETURN_OUT", "TRANSFER_OUT")
    var movementType by remember { mutableStateOf("ADJUSTMENT") }
    var qtyText by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var destBranch by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Scaffold(topBar = { IbkhaTopBar(title = "Adjust Stock / Transfer", onBack = onBack) }) { innerPadding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            ExposedDropdownMenuBox(expanded = prodExpanded, onExpandedChange = { prodExpanded = !prodExpanded }) {
                OutlinedTextField(
                    value = selectedProduct?.let { "${it.name} (${it.quantity} ${it.unit})" } ?: "Select Product",
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Product") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = prodExpanded) },
                    modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
                )
                ExposedDropdownMenu(expanded = prodExpanded, onDismissRequest = { prodExpanded = false }) {
                    products.forEach { prod ->
                        DropdownMenuItem(
                            text = { Text("${prod.name} (${prod.quantity} ${prod.unit})") },
                            onClick = { selectedProduct = prod; prodExpanded = false }
                        )
                    }
                }
            }

            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                types.forEach { t ->
                    FilterChip(selected = movementType == t, onClick = { movementType = t }, label = { Text(t) })
                }
            }

            OutlinedTextField(
                value = qtyText,
                onValueChange = { qtyText = it },
                label = { Text(if (movementType == "ADJUSTMENT") "Quantity Delta (use - for reduction)" else "Quantity") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            if (movementType == "TRANSFER_OUT") {
                OutlinedTextField(
                    value = destBranch,
                    onValueChange = { destBranch = it },
                    label = { Text("Destination Branch Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            OutlinedTextField(
                value = reason,
                onValueChange = { reason = it },
                label = { Text("Reason / Audit Note *") },
                modifier = Modifier.fillMaxWidth()
            )

            if (error != null) Text(error!!, color = MaterialTheme.colorScheme.error)

            Button(
                onClick = {
                    val prod = selectedProduct ?: return@Button
                    val biz = business ?: return@Button
                    val branchId = viewModel.preferences.value.activeBranchId ?: branches.firstOrNull()?.id ?: ""
                    val raw = qtyText.toDoubleOrNull() ?: 0.0
                    val delta = when (movementType) {
                        "DAMAGE", "RETURN_OUT", "TRANSFER_OUT" -> -kotlin.math.abs(raw)
                        "RETURN_IN" -> kotlin.math.abs(raw)
                        else -> raw
                    }
                    scope.launch {
                        val res = viewModel.opsRepo.adjustStock(
                            businessId = biz.id,
                            branchId = branchId,
                            productId = prod.id,
                            movementType = movementType,
                            quantityDelta = delta,
                            reason = reason,
                            performedBy = activeOperatorName,
                            destinationBranchName = destBranch.takeIf { it.isNotBlank() }
                        )
                        withContext(Dispatchers.Main) {
                            res.onSuccess { onDone() }.onFailure { error = it.message }
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().height(50.dp)
            ) {
                Text("Record Stock Movement")
            }
        }
    }
}

@Composable
fun BarcodeScannerScreen(
    viewModel: MainViewModel,
    returnTarget: String,
    onResult: (String) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        hasCameraPermission = it
    }
    var manualCode by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        if (!hasCameraPermission) permissionLauncher.launch(Manifest.permission.CAMERA)
    }

    Scaffold(topBar = { IbkhaTopBar(title = "Barcode Scanner ($returnTarget)", onBack = onBack) }) { innerPadding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(innerPadding).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Card(
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier.fillMaxWidth().height(260.dp)
            ) {
                if (hasCameraPermission) {
                    AndroidView(
                        factory = { ctx ->
                            PreviewView(ctx).apply {
                                val providerFuture = ProcessCameraProvider.getInstance(ctx)
                                providerFuture.addListener({
                                    try {
                                        val provider = providerFuture.get()
                                        val preview = Preview.Builder().build().also {
                                            it.surfaceProvider = surfaceProvider
                                        }
                                        provider.unbindAll()
                                        provider.bindToLifecycle(
                                            lifecycleOwner,
                                            CameraSelector.DEFAULT_BACK_CAMERA,
                                            preview
                                        )
                                    } catch (_: Exception) {
                                    }
                                }, ContextCompat.getMainExecutor(ctx))
                            }
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("Camera permission needed for live barcode preview")
                            Spacer(modifier = Modifier.height(8.dp))
                            Button(onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) }) {
                                Text("Grant Camera Permission")
                            }
                        }
                    }
                }
            }

            OutlinedTextField(
                value = manualCode,
                onValueChange = { manualCode = it },
                label = { Text("Enter or scan barcode / SKU") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = {
                    if (manualCode.isNotBlank()) {
                        viewModel.setScannedBarcode(manualCode.trim())
                        onResult(manualCode.trim())
                    }
                },
                modifier = Modifier.fillMaxWidth().height(50.dp)
            ) {
                Text("Use Barcode")
            }
            OutlinedButton(
                onClick = {
                    val sample = viewModel.products.value.firstOrNull { it.barcode.isNotBlank() }?.barcode
                        ?: SecurityUtils.generateEan13Barcode()
                    manualCode = sample
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Fill From Catalog / Generate EAN-13")
            }
        }
    }
}
