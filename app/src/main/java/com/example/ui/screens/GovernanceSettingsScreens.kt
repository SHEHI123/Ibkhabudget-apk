package com.example.ui.screens

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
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
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CloudSync
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Receipt
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.LaunchedEffect
import com.example.core.auth.GoogleAuthHelper
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.SubcomposeAsyncImage
import com.example.BuildConfig
import com.example.core.export.ReportExporter
import com.example.core.finance.FinanceEngine
import com.example.core.media.MediaStorageHelper
import com.example.core.notifications.LocalNotificationHelper
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.core.security.SecurityUtils
import com.example.core.security.SubscriptionEntitlements
import com.example.data.local.entity.BusinessMemberEntity
import com.example.ui.components.EmptyStateView
import com.example.ui.components.HeroBannerCard
import com.example.ui.components.IbkhaLogoAvatar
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
import com.example.ui.viewmodel.PayVesselAccountUi
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.coroutines.resume

@Composable
fun ProfileScreen(
    viewModel: MainViewModel,
    onNavigate: (AppRoute) -> Unit
) {
    val context = LocalContext.current
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val pendingSync by viewModel.pendingSyncCount.collectAsStateWithLifecycle()
    val isLoggingOut by viewModel.isLoggingOut.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val isBusinessOwner by viewModel.isBusinessOwner.collectAsStateWithLifecycle()
    val activeOperator by viewModel.activeOperator.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()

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
                        val avatarModel = remember(user?.avatarUri) { MediaStorageHelper.resolveCoilModel(user?.avatarUri) }
                        if (avatarModel != null) {
                            SubcomposeAsyncImage(
                                model = avatarModel,
                                contentDescription = "Profile",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                                error = { Icon(Icons.Default.Person, contentDescription = null, tint = Color.White, modifier = Modifier.size(30.dp)) }
                            )
                        } else {
                            Icon(Icons.Default.Person, contentDescription = null, tint = Color.White, modifier = Modifier.size(30.dp))
                        }
                    }
                    Spacer(modifier = Modifier.width(14.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(activeOperatorName, style = MaterialTheme.typography.titleLarge, color = Color.White)
                        Text(user?.email ?: "", style = MaterialTheme.typography.bodyMedium, color = Color(0xFFD1FAE5))
                        Spacer(modifier = Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            StatusPill(
                                text = RolePermissionHelper.roleLabel(currentRoleCode),
                                containerColor = Color.White.copy(alpha = 0.2f),
                                contentColor = Color.White
                            )
                            if (isBusinessOwner) {
                                val planLabel = when {
                                    entitlements.downgradedToFree -> "${entitlements.rawPlanCode} EXPIRED → FREE"
                                    entitlements.isGracePeriod -> "${entitlements.rawPlanCode} (GRACE)"
                                    else -> "${entitlements.effectivePlanCode} PLAN"
                                }
                                val planColor = when {
                                    entitlements.downgradedToFree -> DangerRed
                                    entitlements.isGracePeriod -> WarningAmber
                                    else -> EmeraldGreen
                                }
                                StatusPill(
                                    text = planLabel,
                                    containerColor = planColor,
                                    contentColor = Color.White
                                )
                            }
                        }
                    }
                }
            }
        }

        if (activeOperator != null) {
            item {
                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = EmeraldContainer)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Active Staff Shift", style = MaterialTheme.typography.labelLarge, color = OnEmeraldContainer, fontWeight = FontWeight.Bold)
                            Text("Operating as $activeOperatorName (${RolePermissionHelper.roleLabel(currentRoleCode)})", style = MaterialTheme.typography.bodySmall, color = OnEmeraldContainer)
                        }
                        TextButton(onClick = { viewModel.switchOperator(null, "") }) {
                            Text("End Shift", color = OnEmeraldContainer, fontWeight = FontWeight.Bold)
                        }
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
            if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.SETTINGS)) {
                ProfileMenuItem("Business Settings & Branches", "Tax config, branches, receipt footer & audit log", Icons.Default.Settings) {
                    onNavigate(AppRoute.BusinessSettings)
                }
            }
            if (RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.STAFF)) {
                ProfileMenuItem("Staff & Role Permissions", "Invite team, switch operator shift & manage roles", Icons.Default.Badge) {
                    onNavigate(AppRoute.StaffManagement)
                }
            }
            if (isBusinessOwner) {
                ProfileMenuItem("Subscription & Billing", "Upgrade plan via PayVessel bank transfer", Icons.Default.CreditCard) {
                    onNavigate(AppRoute.Subscriptions)
                }
                ProfileMenuItem("Payment History", "Verify subscription invoices & PayVessel transfers", Icons.Default.Receipt) {
                    onNavigate(AppRoute.PaymentHistory)
                }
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
fun StaffManagementScreen(
    viewModel: MainViewModel,
    onUpgrade: () -> Unit = {},
    onBack: () -> Unit
) {
    val members by viewModel.staffMembers.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val currentRoleCode by viewModel.currentRoleCode.collectAsStateWithLifecycle()
    val activeOperator by viewModel.activeOperator.collectAsStateWithLifecycle()
    val activeOperatorName by viewModel.activeOperatorName.collectAsStateWithLifecycle()
    val maxStaff = SubscriptionEntitlements.toMaxLimitOrUnlimited(entitlements.limits.maxStaff)
    val canManageStaff = RolePermissionHelper.hasPermission(currentRoleCode, AppPermission.STAFF)

    var showStaffDialog by remember { mutableStateOf(false) }
    var editingMember by remember { mutableStateOf<BusinessMemberEntity?>(null) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var loginPassword by remember { mutableStateOf("") }
    var showLoginPassword by remember { mutableStateOf(false) }
    var phone by remember { mutableStateOf("") }
    var pinCode by remember { mutableStateOf("") }
    var clearPin by remember { mutableStateOf(false) }
    var roleCode by remember { mutableStateOf("CASHIER") }
    var savingStaff by remember { mutableStateOf(false) }

    // Ephemeral in-memory credentials shown once after creation (never stored in DB)
    var createdStaffName by remember { mutableStateOf<String?>(null) }
    var createdStaffEmail by remember { mutableStateOf("") }
    var createdStaffPassword by remember { mutableStateOf("") }
    var createdStaffRole by remember { mutableStateOf("") }

    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    var showShiftDialog by remember { mutableStateOf(false) }
    var pinPromptMember by remember { mutableStateOf<BusinessMemberEntity?>(null) }
    var shiftPinInput by remember { mutableStateOf("") }
    var shiftPinError by remember { mutableStateOf<String?>(null) }

    var confirmRemoveMember by remember { mutableStateOf<BusinessMemberEntity?>(null) }

    val assignableRoles = listOf("ADMIN", "MANAGER", "CASHIER", "INVENTORY_MANAGER", "ACCOUNTANT")
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = {
            IbkhaTopBar(
                title = "Staff & Roles",
                onBack = onBack,
                actions = {
                    TextButton(
                        onClick = { viewModel.refreshStaffClaims() },
                        modifier = Modifier.testTag("check_invites_button")
                    ) {
                        Text("Check Invites")
                    }
                }
            )
        },
        floatingActionButton = {
            if (canManageStaff) {
                FloatingActionButton(
                    onClick = {
                        editingMember = null
                        name = ""
                        email = ""
                        loginPassword = ""
                        showLoginPassword = false
                        phone = ""
                        pinCode = ""
                        clearPin = false
                        roleCode = "CASHIER"
                        showStaffDialog = true
                    },
                    containerColor = MaterialTheme.colorScheme.secondary,
                    contentColor = Color.White,
                    modifier = Modifier.testTag("add_staff_fab")
                ) {
                    Icon(Icons.Default.Add, contentDescription = "Add Staff")
                }
            }
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Operator Shift Mode", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    text = "Active: $activeOperatorName (${RolePermissionHelper.roleLabel(currentRoleCode)})",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            StatusPill(
                                text = if (activeOperator != null) "OPERATOR" else "PRIMARY",
                                containerColor = EmeraldContainer,
                                contentColor = OnEmeraldContainer
                            )
                        }
                        Text(
                            text = "Switch staff shifts on this shared device using a staff member's 4–6 digit Operator PIN, or invite staff by email so they sign in on their own phone.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = { showShiftDialog = true },
                                modifier = Modifier.weight(1f).testTag("switch_operator_button")
                            ) {
                                Icon(Icons.Default.SwapHoriz, contentDescription = null)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Switch Staff")
                            }
                            if (activeOperator != null) {
                                OutlinedButton(
                                    onClick = { viewModel.switchOperator(null, "") },
                                    modifier = Modifier.weight(1f).testTag("end_operator_shift_button")
                                ) {
                                    Text("End Shift")
                                }
                            }
                        }
                    }
                }
            }

            if (canManageStaff && maxStaff != Int.MAX_VALUE) {
                item {
                    Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("${entitlements.effectivePlan.name} Staff Quota", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                                Text("${members.size} / $maxStaff staff members used", style = MaterialTheme.typography.bodySmall)
                            }
                            if (currentRoleCode == "OWNER") {
                                TextButton(onClick = onUpgrade) { Text("Upgrade") }
                            }
                        }
                    }
                }
            }

            if (members.isEmpty()) {
                item {
                    EmptyStateView(
                        icon = Icons.Default.Badge,
                        title = "No Staff Members",
                        description = "Add team members with roles (Admin, Manager, Cashier, Inventory, Accountant) and optional 4–6 digit shift PINs."
                    )
                }
            } else {
                items(members, key = { it.id }) { m ->
                    val isOwnerMember = m.roleCode.equals("OWNER", ignoreCase = true)
                    Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                                Column(Modifier.weight(1f)) {
                                    Text(m.staffName, style = MaterialTheme.typography.titleMedium)
                                    val contact = listOfNotNull(
                                        m.staffEmail.takeIf { it.isNotBlank() },
                                        m.staffPhone.takeIf { it.isNotBlank() }
                                    ).joinToString(" • ").ifBlank { "No contact details" }
                                    Text(contact, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        RolePermissionHelper.roleSummary(m.roleCode),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                StatusPill(
                                    text = RolePermissionHelper.roleLabel(m.roleCode),
                                    containerColor = EmeraldContainer,
                                    contentColor = OnEmeraldContainer
                                )
                            }

                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                StatusPill(
                                    text = if (m.isActive) "ACTIVE" else "DISABLED",
                                    containerColor = if (m.isActive) EmeraldContainer else DangerRedContainer,
                                    contentColor = if (m.isActive) OnEmeraldContainer else DangerRed
                                )
                                if (!m.pinCodeHash.isNullOrBlank()) {
                                    StatusPill(
                                        text = "PIN SET",
                                        containerColor = MaterialTheme.colorScheme.secondaryContainer,
                                        contentColor = MaterialTheme.colorScheme.onSecondaryContainer
                                    )
                                }
                                StatusPill(
                                    text = if (!m.userId.isNullOrBlank()) "Cloud Linked" else "Pending Invite",
                                    containerColor = MaterialTheme.colorScheme.surfaceVariant,
                                    contentColor = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }

                            if (canManageStaff && !isOwnerMember) {
                                HorizontalDivider()
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    TextButton(
                                        onClick = {
                                            editingMember = m
                                            name = m.staffName
                                            email = m.staffEmail
                                            phone = m.staffPhone
                                            roleCode = m.roleCode
                                            pinCode = ""
                                            clearPin = false
                                            showStaffDialog = true
                                        },
                                        contentPadding = PaddingValues(horizontal = 8.dp)
                                    ) {
                                        Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("Edit")
                                    }
                                    TextButton(
                                        onClick = {
                                            val bizId = biz?.id ?: return@TextButton
                                            scope.launch {
                                                val res = viewModel.authRepo.toggleStaffActive(
                                                    businessId = bizId,
                                                    memberId = m.id,
                                                    active = !m.isActive,
                                                    actorName = activeOperatorName,
                                                    actorRole = currentRoleCode
                                                )
                                                withContext(Dispatchers.Main) {
                                                    res.onSuccess {
                                                        viewModel.showMessage(if (m.isActive) "${m.staffName} disabled" else "${m.staffName} enabled")
                                                    }.onFailure { err ->
                                                        viewModel.showMessage(err.message ?: "Failed to update staff status")
                                                    }
                                                }
                                            }
                                        },
                                        contentPadding = PaddingValues(horizontal = 8.dp)
                                    ) {
                                        Text(if (m.isActive) "Disable" else "Enable")
                                    }
                                    TextButton(
                                        onClick = { confirmRemoveMember = m },
                                        contentPadding = PaddingValues(horizontal = 8.dp)
                                    ) {
                                        Icon(Icons.Default.Delete, contentDescription = null, tint = DangerRed, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("Remove", color = DangerRed)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showStaffDialog) {
        val isEditing = editingMember != null
        AlertDialog(
            onDismissRequest = { showStaffDialog = false },
            title = { Text(if (isEditing) "Edit Staff Member" else "Add Staff Member") },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text("Full Name *") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = { Text(if (isEditing) "Login Email" else "Login Email *") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("staff_email_input")
                    )
                    if (!isEditing) {
                        OutlinedTextField(
                            value = loginPassword,
                            onValueChange = { loginPassword = it },
                            label = { Text("Login Password (min 6 chars, optional)") },
                            supportingText = {
                                Text("Creates an instant login so staff can sign in right away on phone or web. Leave blank for Google invite.")
                            },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                            visualTransformation = if (showLoginPassword) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                TextButton(
                                    onClick = { showLoginPassword = !showLoginPassword },
                                    modifier = Modifier.testTag("toggle_staff_password_visibility")
                                ) {
                                    Text(if (showLoginPassword) "Hide" else "Show")
                                }
                            },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("staff_password_input")
                        )
                    }
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Phone") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = pinCode,
                        onValueChange = { if (it.length <= 6 && it.all { c -> c.isDigit() }) pinCode = it },
                        label = {
                            Text(
                                if (isEditing) "New Operator PIN (leave blank to keep)"
                                else "Operator PIN (optional, 4–6 digits)"
                            )
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (isEditing && !editingMember?.pinCodeHash.isNullOrBlank()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Clear existing Operator PIN", style = MaterialTheme.typography.bodySmall)
                            Switch(checked = clearPin, onCheckedChange = { clearPin = it })
                        }
                    }
                    Text("Role", style = MaterialTheme.typography.labelLarge)
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        assignableRoles.forEach { r ->
                            FilterChip(
                                selected = roleCode == r,
                                onClick = { roleCode = r },
                                label = { Text(r.replace("_", " ")) }
                            )
                        }
                    }
                    Text(
                        text = RolePermissionHelper.roleSummary(roleCode),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            },
            confirmButton = {
                Button(
                    enabled = !savingStaff,
                    onClick = {
                        val bizId = biz?.id ?: return@Button
                        val target = editingMember
                        val rawPassword = loginPassword
                        val rawName = name.trim()
                        val rawEmail = email.trim().lowercase()
                        val rawRole = roleCode
                        if (target == null && rawPassword.isNotEmpty()) {
                            if (rawEmail.isBlank()) {
                                viewModel.showMessage("Enter the staff member's login email address.")
                                return@Button
                            }
                            if (rawPassword.length < 6) {
                                viewModel.showMessage("Staff password must be at least 6 characters.")
                                return@Button
                            }
                            if (members.size >= maxStaff) {
                                viewModel.showMessage("Staff limit ($maxStaff) reached on your ${entitlements.effectivePlan.name}. Upgrade to add more staff.")
                                return@Button
                            }
                        }
                        savingStaff = true
                        scope.launch {
                            var linkedUid: String? = null
                            if (target == null && rawPassword.isNotEmpty()) {
                                val authRes = GoogleAuthHelper.createStaffAuthAccount(
                                    context = context,
                                    fullName = rawName,
                                    email = rawEmail,
                                    password = rawPassword
                                )
                                if (authRes.isFailure) {
                                    withContext(Dispatchers.Main) {
                                        savingStaff = false
                                        viewModel.showMessage(authRes.exceptionOrNull()?.message ?: "Could not create staff login account")
                                    }
                                    return@launch
                                }
                                linkedUid = authRes.getOrNull()
                            }
                            val res = if (target == null) {
                                viewModel.authRepo.addStaffMember(
                                    businessId = bizId,
                                    staffName = rawName,
                                    staffEmail = rawEmail,
                                    staffPhone = phone,
                                    roleCode = rawRole,
                                    branchId = branches.firstOrNull()?.id,
                                    actorName = activeOperatorName,
                                    pinCode = pinCode,
                                    actorRole = currentRoleCode,
                                    linkedUserId = linkedUid
                                )
                            } else {
                                viewModel.authRepo.updateStaffMember(
                                    businessId = bizId,
                                    memberId = target.id,
                                    staffName = rawName,
                                    staffEmail = rawEmail,
                                    staffPhone = phone,
                                    roleCode = rawRole,
                                    branchId = target.branchId ?: branches.firstOrNull()?.id,
                                    pinCode = pinCode,
                                    clearPin = clearPin,
                                    actorName = activeOperatorName,
                                    actorRole = currentRoleCode
                                )
                            }
                            withContext(Dispatchers.Main) {
                                savingStaff = false
                                res.onSuccess {
                                    if (target == null && linkedUid != null) {
                                        createdStaffName = rawName
                                        createdStaffEmail = rawEmail
                                        createdStaffPassword = rawPassword
                                        createdStaffRole = rawRole
                                    }
                                    name = ""; email = ""; loginPassword = ""; showLoginPassword = false
                                    phone = ""; pinCode = ""; clearPin = false
                                    editingMember = null
                                    showStaffDialog = false
                                    viewModel.showMessage(
                                        when {
                                            target != null -> "Staff member updated"
                                            linkedUid != null -> "$rawName's login account is ready!"
                                            else -> "Staff member added"
                                        }
                                    )
                                }.onFailure { err ->
                                    viewModel.showMessage(err.message ?: "Failed to save staff member")
                                }
                            }
                        }
                    },
                    modifier = Modifier.testTag("save_staff_button")
                ) { Text(if (savingStaff) "Saving..." else if (isEditing) "Save" else "Add") }
            },
            dismissButton = { TextButton(enabled = !savingStaff, onClick = { showStaffDialog = false }) { Text("Cancel") } }
        )
    }

    if (createdStaffName != null) {
        val sName = createdStaffName.orEmpty()
        val clearCreated = {
            createdStaffName = null
            createdStaffEmail = ""
            createdStaffPassword = ""
            createdStaffRole = ""
        }
        AlertDialog(
            onDismissRequest = clearCreated,
            title = { Text("Staff Login Ready!") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        "Share these details with $sName so they can sign in right away on the Android app or website. For security, this password is not saved in the database and is shown only once.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Spacer(Modifier.height(4.dp))
                    Text("Name: $sName", fontWeight = FontWeight.SemiBold)
                    Text("Role: ${createdStaffRole.replace("_", " ")}", fontWeight = FontWeight.SemiBold)
                    Text("Email: $createdStaffEmail", fontWeight = FontWeight.SemiBold)
                    Text("Password: $createdStaffPassword", fontWeight = FontWeight.Bold)
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val shareText = buildString {
                            appendLine("IBKHABUDGET Staff Login (${biz?.name ?: "Workspace"})")
                            appendLine("Name: $sName")
                            appendLine("Role: ${createdStaffRole.replace("_", " ")}")
                            appendLine("Email: $createdStaffEmail")
                            appendLine("Password: $createdStaffPassword")
                            append("Website: https://www.ibkhabudget.com.ng/login")
                        }
                        clipboard.setText(AnnotatedString(shareText))
                        viewModel.showMessage("Staff login details copied!")
                    },
                    modifier = Modifier.testTag("copy_staff_login_button")
                ) {
                    Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Copy Details")
                }
            },
            dismissButton = {
                TextButton(onClick = clearCreated) { Text("Done") }
            }
        )
    }

    if (showShiftDialog) {
        val activeMembers = members.filter { it.isActive }
        AlertDialog(
            onDismissRequest = { showShiftDialog = false },
            title = { Text("Switch Operator Shift") },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("Select a staff member to operate POS/Inventory on this device:", style = MaterialTheme.typography.bodySmall)
                    activeMembers.forEach { m ->
                        Card(
                            modifier = Modifier.fillMaxWidth().clickable {
                                showShiftDialog = false
                                if (m.pinCodeHash.isNullOrBlank()) {
                                    viewModel.switchOperator(m, "")
                                } else {
                                    shiftPinInput = ""
                                    shiftPinError = null
                                    pinPromptMember = m
                                }
                            },
                            shape = RoundedCornerShape(12.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(m.staffName, style = MaterialTheme.typography.titleSmall)
                                    Text(RolePermissionHelper.roleLabel(m.roleCode), style = MaterialTheme.typography.labelSmall)
                                }
                                if (!m.pinCodeHash.isNullOrBlank()) {
                                    Icon(Icons.Default.Lock, contentDescription = "PIN protected", modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showShiftDialog = false }) { Text("Close") }
            }
        )
    }

    val pinTarget = pinPromptMember
    if (pinTarget != null) {
        AlertDialog(
            onDismissRequest = { pinPromptMember = null },
            title = { Text("Enter Operator PIN") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Verify PIN for ${pinTarget.staffName} (${RolePermissionHelper.roleLabel(pinTarget.roleCode)})")
                    OutlinedTextField(
                        value = shiftPinInput,
                        onValueChange = {
                            if (it.length <= 6 && it.all { c -> c.isDigit() }) {
                                shiftPinInput = it
                                shiftPinError = null
                            }
                        },
                        label = { Text("4–6 Digit PIN") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (shiftPinError != null) {
                        Text(shiftPinError!!, color = DangerRed, style = MaterialTheme.typography.bodySmall)
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    val res = viewModel.switchOperator(pinTarget, shiftPinInput)
                    res.onSuccess {
                        pinPromptMember = null
                        shiftPinInput = ""
                        shiftPinError = null
                    }.onFailure { err ->
                        shiftPinError = err.message ?: "Incorrect PIN"
                    }
                }) { Text("Start Shift") }
            },
            dismissButton = {
                TextButton(onClick = { pinPromptMember = null }) { Text("Cancel") }
            }
        )
    }

    val removeTarget = confirmRemoveMember
    if (removeTarget != null) {
        AlertDialog(
            onDismissRequest = { confirmRemoveMember = null },
            title = { Text("Remove Staff Member") },
            text = { Text("Remove ${removeTarget.staffName} from ${biz?.name ?: "this business"}? Their cloud access grant will also be revoked.") },
            confirmButton = {
                Button(onClick = {
                    val bizId = biz?.id ?: return@Button
                    scope.launch {
                        val res = viewModel.authRepo.deleteStaffMember(
                            businessId = bizId,
                            memberId = removeTarget.id,
                            actorName = activeOperatorName,
                            actorRole = currentRoleCode
                        )
                        withContext(Dispatchers.Main) {
                            confirmRemoveMember = null
                            res.onSuccess {
                                viewModel.showMessage("${removeTarget.staffName} removed")
                            }.onFailure { err ->
                                viewModel.showMessage(err.message ?: "Could not remove staff member")
                            }
                        }
                    }
                }) { Text("Remove") }
            },
            dismissButton = { TextButton(onClick = { confirmRemoveMember = null }) { Text("Cancel") } }
        )
    }
}

@Composable
fun NotificationsScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val notifications by viewModel.notifications.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val fmt = SimpleDateFormat("dd MMM, HH:mm", Locale.getDefault())
    var hasSysPermission by remember { mutableStateOf(LocalNotificationHelper.hasNotificationPermission(context)) }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        hasSysPermission = granted
        if (granted) {
            viewModel.syncPushRegistration()
            viewModel.showMessage("Push & transaction alerts enabled on this device")
        }
    }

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
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasSysPermission) {
                item {
                    Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = WarningAmberContainer)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Enable Device Alerts", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                Text("Allow Android notifications for transaction alerts and IBKHABUDGET broadcasts.", style = MaterialTheme.typography.bodySmall)
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Button(
                                onClick = { permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) },
                                modifier = Modifier.testTag("request_notification_permission_button")
                            ) {
                                Text("Allow")
                            }
                        }
                    }
                }
            }
            item {
                Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("Transaction Alerts", style = MaterialTheme.typography.bodyLarge)
                                Text("Sales, reversals, purchases, debt payments & expenses", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Switch(
                                checked = prefs.notifyTransactions,
                                onCheckedChange = {
                                    viewModel.setNotificationPrefs(prefs.notifyLowStock, prefs.notifyOverdueDebt, prefs.notifySyncStatus, it)
                                },
                                modifier = Modifier.testTag("switch_notify_transactions")
                            )
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Low & Out-of-Stock Alerts")
                            Switch(checked = prefs.notifyLowStock, onCheckedChange = { viewModel.setNotificationPrefs(it, prefs.notifyOverdueDebt, prefs.notifySyncStatus, prefs.notifyTransactions) })
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Overdue Debt Reminders")
                            Switch(checked = prefs.notifyOverdueDebt, onCheckedChange = { viewModel.setNotificationPrefs(prefs.notifyLowStock, it, prefs.notifySyncStatus, prefs.notifyTransactions) })
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Sync Status Notifications")
                            Switch(checked = prefs.notifySyncStatus, onCheckedChange = { viewModel.setNotificationPrefs(prefs.notifyLowStock, prefs.notifyOverdueDebt, it, prefs.notifyTransactions) })
                        }
                    }
                }
            }
            if (notifications.isEmpty()) {
                item {
                    EmptyStateView(icon = Icons.Default.Notifications, title = "All Caught Up", description = "Transactions, low stock, overdue debts, and cloud sync updates appear here.")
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
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val products by viewModel.products.collectAsStateWithLifecycle()
    val ownedBusinessesCount by viewModel.ownedBusinessesCount.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val staffMembers by viewModel.staffMembers.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val isBusinessOwner by viewModel.isBusinessOwner.collectAsStateWithLifecycle()
    var billingCycle by remember { mutableStateOf("MONTHLY") }

    val usedExports = prefs.currentMonthExportCount()
    val activeStaffCount = staffMembers.count { it.isActive }
    val displayPlans = remember(plans) {
        if (plans.isNotEmpty()) plans else SubscriptionEntitlements.defaultPlans()
    }

    Scaffold(topBar = { IbkhaTopBar(title = "IBKHABUDGET Plans", onBack = onBack) }) { innerPadding ->
        if (!isBusinessOwner) {
            Column(
                modifier = Modifier.fillMaxSize().padding(innerPadding).padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                EmptyStateView(
                    icon = Icons.Default.CreditCard,
                    title = "Owner Access Required",
                    description = "Only the business owner can manage or upgrade subscription plans via PayVessel.",
                    actionLabel = "Go Back",
                    onAction = onBack
                )
            }
            return@Scaffold
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (entitlements.isGracePeriod) {
                item {
                    Card(
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(containerColor = WarningAmberContainer),
                        modifier = Modifier.fillMaxWidth().testTag("subscription_grace_banner")
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(Icons.Default.Warning, contentDescription = null, tint = WarningAmber)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    "${entitlements.rawPlanCode} Plan in Grace Period",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = WarningAmber
                                )
                                Text(
                                    "${entitlements.graceDaysRemaining ?: 0} grace day(s) left before fallback to Free limits. Renew now to keep paid quotas uninterrupted.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                            }
                        }
                    }
                }
            } else if (entitlements.downgradedToFree) {
                item {
                    Card(
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(containerColor = DangerRedContainer),
                        modifier = Modifier.fillMaxWidth().testTag("subscription_expired_banner")
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(Icons.Default.Warning, contentDescription = null, tint = DangerRed)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    "${entitlements.rawPlanCode} Subscription Expired",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = DangerRed
                                )
                                Text(
                                    "Your account is currently limited to Free quotas (20 products, 1 shop, 1 branch, 2 staff, 5 exports/mo). Renew below to restore paid access.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                            }
                        }
                    }
                }
            }

            item {
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth().testTag("subscription_usage_card")
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text("Live Plan Usage & Quotas", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Text(
                                    "Effective Tier: ${entitlements.effectivePlan.name}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            StatusPill(
                                text = entitlements.effectiveStatus,
                                containerColor = when {
                                    entitlements.downgradedToFree -> DangerRedContainer
                                    entitlements.isGracePeriod -> WarningAmberContainer
                                    else -> EmeraldContainer
                                },
                                contentColor = when {
                                    entitlements.downgradedToFree -> DangerRed
                                    entitlements.isGracePeriod -> WarningAmber
                                    else -> OnEmeraldContainer
                                }
                            )
                        }
                        QuotaUsageMeterRow("Products", products.size, entitlements.limits.maxProducts)
                        QuotaUsageMeterRow("Businesses / Shops", ownedBusinessesCount, entitlements.limits.maxBusinesses)
                        QuotaUsageMeterRow("Branches (Current Shop)", branches.size, entitlements.limits.maxBranches)
                        QuotaUsageMeterRow("Active Staff", activeStaffCount, entitlements.limits.maxStaff)
                        QuotaUsageMeterRow("Monthly PDF/Excel Exports", usedExports, entitlements.limits.monthlyExportLimit)
                    }
                }
            }

            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = billingCycle == "MONTHLY",
                        onClick = { billingCycle = "MONTHLY" },
                        label = { Text("Monthly") }
                    )
                    FilterChip(
                        selected = billingCycle == "ANNUAL",
                        onClick = { billingCycle = "ANNUAL" },
                        label = { Text("Annual (Save 2 Months)") }
                    )
                }
            }

            items(displayPlans, key = { it.id }) { plan ->
                val isSameRawPlan = entitlements.rawPlanCode.equals(plan.code, ignoreCase = true)
                val isCurrentlyHealthyOnPlan = entitlements.effectivePlanCode.equals(plan.code, ignoreCase = true) &&
                    !entitlements.isGracePeriod &&
                    !entitlements.downgradedToFree
                val isRenewTarget = isSameRawPlan && (entitlements.isGracePeriod || entitlements.downgradedToFree)
                val priceMinor = if (billingCycle == "ANNUAL") plan.annualPriceMinor else plan.monthlyPriceMinor
                Card(
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = if (isCurrentlyHealthyOnPlan) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface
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
                        if (plan.featuresSummary.isNotBlank()) {
                            Text(plan.featuresSummary, style = MaterialTheme.typography.bodyMedium)
                        }
                        val caps = SubscriptionEntitlements.resolvePlanCapabilities(plan.code, plan)
                        val capLabels = buildList {
                            if (caps.featureBulkImport) add("CSV Bulk Import")
                            if (caps.featureQuotes) add("Proforma Quotes")
                            if (caps.featureWholesale) add("Wholesale Pricing")
                            if (caps.featureStarterReports) add("Aging, VAT & Expense Reports")
                            if (caps.featureCashShifts) add("Cash Shifts & Z-Reports")
                            if (caps.featureAutoReorder) add("Auto-Reorder Low Stock")
                            if (caps.featureDeepAnalytics) add("Deep Product & Staff Analytics")
                            if (caps.featureBranchTransfers) add("Branch Transfers & All-Branch View")
                            if (caps.featureAuditExport) add("Multi-Shop Rollup & Audit Pack")
                        }
                        Text(
                            "Products: ${SubscriptionEntitlements.formatQuotaValue(plan.maxProducts)} • " +
                                "Shops: ${SubscriptionEntitlements.formatQuotaValue(plan.maxBusinesses)} • " +
                                "Branches: ${SubscriptionEntitlements.formatQuotaValue(plan.maxBranches)}\n" +
                                "Staff: ${SubscriptionEntitlements.formatQuotaValue(plan.maxStaff)} • " +
                                "Monthly Exports: ${SubscriptionEntitlements.formatQuotaValue(plan.monthlyExportLimit)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        if (capLabels.isNotEmpty()) {
                            Text(
                                text = "Includes: ${capLabels.joinToString(" • ")}",
                                style = MaterialTheme.typography.bodySmall,
                                color = EmeraldGreen,
                                fontWeight = FontWeight.Medium
                            )
                        }
                        if (isCurrentlyHealthyOnPlan) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Verified, contentDescription = null, tint = EmeraldGreen, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Active Plan", color = EmeraldGreen, fontWeight = FontWeight.Bold)
                            }
                        } else if (priceMinor > 0L) {
                            Button(
                                onClick = { onSelectPlan(plan.code, billingCycle) },
                                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("select_plan_${plan.code}")
                            ) {
                                Text(if (isRenewTarget) "Renew ${plan.name} with PayVessel" else "Subscribe with PayVessel")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuotaUsageMeterRow(label: String, used: Int, rawLimit: Int) {
    val unlimited = SubscriptionEntitlements.isUnlimitedQuota(rawLimit)
    val safeLimit = rawLimit.coerceAtLeast(1)
    val ratio = if (unlimited) 0.15f else (used.toFloat() / safeLimit.toFloat()).coerceIn(0f, 1f)
    val atCap = !unlimited && used >= rawLimit
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
            Text(
                text = if (unlimited) "$used / Unlimited" else "$used / $rawLimit",
                style = MaterialTheme.typography.labelMedium,
                fontFamily = MonoFontFamily,
                color = if (atCap) DangerRed else MaterialTheme.colorScheme.onSurface
            )
        }
        LinearProgressIndicator(
            progress = { ratio },
            modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(4.dp)),
            color = if (atCap) DangerRed else EmeraldGreen
        )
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
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val plans by viewModel.subscriptionPlans.collectAsStateWithLifecycle()
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val activeSub by viewModel.activeSubscription.collectAsStateWithLifecycle()
    val prefs by viewModel.preferences.collectAsStateWithLifecycle()
    val payVesselAccount by viewModel.payVesselAccount.collectAsStateWithLifecycle()
    val publicPaymentBaseUrl by viewModel.publicPaymentBaseUrl.collectAsStateWithLifecycle()
    val pendingReturn by viewModel.pendingPayVesselReturn.collectAsStateWithLifecycle()

    val plan = plans.firstOrNull { it.code == planCode }
    val amountMinor = if (billingCycle == "ANNUAL") plan?.annualPriceMinor ?: 0L else plan?.monthlyPriceMinor ?: 0L
    var reference by remember { mutableStateOf(SecurityUtils.generateInvoiceNumber("PV")) }
    val resolvedPaymentBaseUrl = remember(publicPaymentBaseUrl, prefs.paymentApiBaseUrl) {
        normalizePaymentServerUrl(publicPaymentBaseUrl.orEmpty())
            ?: normalizePaymentServerUrl(prefs.paymentApiBaseUrl)
            ?: DEFAULT_PAYMENT_WEBSITE_URL
    }
    var phoneNumber by remember(user?.phone, biz?.phone) {
        mutableStateOf((user?.phone?.ifBlank { biz?.phone.orEmpty() }) ?: "")
    }
    var isInitializing by remember { mutableStateOf(false) }
    var isVerifying by remember { mutableStateOf(false) }
    var openedExternalCheckout by remember { mutableStateOf(false) }
    var serverMessage by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val httpClient = remember { OkHttpClient() }

    val activeAccount = payVesselAccount?.takeIf {
        it.planCode == planCode && it.billingCycle == billingCycle
    }
    val activeRef = activeAccount?.reference ?: reference
    val isVerifiedActive = activeSub?.planCode == planCode && activeSub?.status == "ACTIVE"

    fun runVerifyNow(targetRef: String) {
        isVerifying = true
        scope.launch {
            try {
                val res = withContext(Dispatchers.IO) {
                    verifyPayVesselReference(
                        client = httpClient,
                        baseUrl = resolvedPaymentBaseUrl,
                        reference = targetRef
                    )
                }
                if (res.verified) {
                    viewModel.refreshCloudBillingStatus()
                    viewModel.setPayVesselAccount(null)
                    openedExternalCheckout = false
                    serverMessage = res.message ?: "Payment confirmed and subscription activated."
                } else {
                    serverMessage = res.message ?: res.error
                        ?: "Transfer not yet settled. Complete payment and tap Verify Payment."
                }
            } finally {
                isVerifying = false
            }
        }
    }

    LaunchedEffect(pendingReturn) {
        val payload = pendingReturn ?: return@LaunchedEffect
        viewModel.consumePayVesselReturn()
        if (payload.status == "cancelled") {
            openedExternalCheckout = false
            serverMessage = "PayVessel checkout (${payload.reference}) was returned. Tap Verify Payment if you already paid."
        } else {
            runVerifyNow(payload.reference)
        }
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        if (openedExternalCheckout && !isVerifiedActive && !isVerifying) {
            openedExternalCheckout = false
            runVerifyNow(activeRef)
        }
    }

    Scaffold(topBar = { IbkhaTopBar(title = "PayVessel Checkout", onBack = onBack) }) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("${plan?.name ?: planCode} ($billingCycle)", style = MaterialTheme.typography.titleLarge)
                    Text(FinanceEngine.formatMoney(amountMinor, "NGN"), fontFamily = MonoFontFamily, style = MaterialTheme.typography.headlineSmall, color = EmeraldGreen)
                    Text("Reference: $activeRef", style = MaterialTheme.typography.labelSmall)
                    Text(
                        "Tap Pay with PayVessel to open PayVessel Checkout (9PSB / PalmPay Bank Transfer or Card) and automatically return here once complete.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            OutlinedTextField(
                value = phoneNumber,
                onValueChange = { phoneNumber = it },
                label = { Text("Phone Number for Virtual Account") },
                placeholder = { Text("08012345678") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Button(
                onClick = {
                    val uid = user?.id ?: return@Button
                    isInitializing = true
                    serverMessage = null
                    scope.launch {
                        try {
                            val newRef = SecurityUtils.generateInvoiceNumber("PV")
                            reference = newRef
                            val initResult = withContext(Dispatchers.IO) {
                                initializePayVesselCheckout(
                                    client = httpClient,
                                    baseUrl = resolvedPaymentBaseUrl,
                                    planCode = planCode,
                                    billingCycle = billingCycle,
                                    businessId = biz?.id,
                                    reference = newRef,
                                    phoneNumber = phoneNumber.trim(),
                                    returnUrl = "ibkhabudget://payment-callback"
                                )
                            }
                            if (initResult.account != null) {
                                val pv = initResult.account
                                viewModel.setPayVesselAccount(pv)
                                viewModel.authRepo.initiateSubscriptionCheckout(
                                    userId = uid,
                                    businessId = biz?.id,
                                    planCode = planCode,
                                    billingCycle = billingCycle,
                                    amountMinor = pv.amountMinor.takeIf { it > 0L } ?: amountMinor,
                                    provider = "PAYVESSEL",
                                    reference = pv.reference,
                                    trackingReference = pv.trackingReference,
                                    virtualAccountNumber = pv.accountNumber,
                                    virtualBankName = pv.bankName,
                                    virtualAccountName = pv.accountName,
                                    accountExpiresAt = pv.expireDate,
                                    enqueuePaymentSync = false
                                )

                                val checkoutTarget = pv.checkoutUrl
                                if (checkoutTarget.startsWith("https://") || checkoutTarget.startsWith("http://")) {
                                    val launched = runCatching {
                                        openedExternalCheckout = true
                                        context.startActivity(
                                            Intent(Intent.ACTION_VIEW, Uri.parse(checkoutTarget))
                                        )
                                        true
                                    }.getOrElse { false }
                                    serverMessage = if (launched) {
                                        "Redirected to PayVessel Checkout. Returning automatically after payment..."
                                    } else {
                                        "Transfer ${FinanceEngine.formatMoney(pv.amountMinor, "NGN")} to the PayVessel account below, then tap Verify Payment."
                                    }
                                } else {
                                    serverMessage = "Transfer ${FinanceEngine.formatMoney(pv.amountMinor, "NGN")} to the PayVessel account below, then tap Verify Payment."
                                }
                            } else {
                                serverMessage = initResult.error ?: "Could not start PayVessel checkout. Please try again."
                            }
                        } finally {
                            isInitializing = false
                        }
                    }
                },
                enabled = !isInitializing && !isVerifiedActive,
                modifier = Modifier.fillMaxWidth().height(50.dp).testTag("proceed_payment_button")
            ) {
                if (isInitializing) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Connecting to PayVessel...")
                } else {
                    Icon(Icons.Default.CreditCard, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(if (activeAccount == null) "Pay with PayVessel" else "Open PayVessel Checkout Again")
                }
            }

            if (activeAccount != null && activeAccount.accountNumber.isNotBlank() && !isVerifiedActive) {
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = EmeraldContainer)
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("PayVessel Bank Transfer Details", style = MaterialTheme.typography.titleMedium, color = OnEmeraldContainer, fontWeight = FontWeight.Bold)
                        Text("Bank: ${activeAccount.bankName}", style = MaterialTheme.typography.bodyMedium, color = OnEmeraldContainer)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Account Number", style = MaterialTheme.typography.labelSmall, color = OnEmeraldContainer)
                                Text(
                                    text = activeAccount.accountNumber,
                                    fontFamily = MonoFontFamily,
                                    style = MaterialTheme.typography.headlineSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = OnEmeraldContainer
                                )
                            }
                            OutlinedButton(
                                onClick = {
                                    clipboard.setText(AnnotatedString(activeAccount.accountNumber))
                                    viewModel.showMessage("Account number copied")
                                }
                            ) {
                                Icon(Icons.Default.ContentCopy, contentDescription = "Copy account number", modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Copy")
                            }
                        }
                        if (activeAccount.accountName.isNotBlank()) {
                            Text("Account Name: ${activeAccount.accountName}", style = MaterialTheme.typography.bodySmall, color = OnEmeraldContainer)
                        }
                        Text("Exact Amount: ${FinanceEngine.formatMoney(activeAccount.amountMinor, "NGN")}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = OnEmeraldContainer)
                        if (activeAccount.expireDate.isNotBlank()) {
                            Text("Expires: ${activeAccount.expireDate}", style = MaterialTheme.typography.labelSmall, color = OnEmeraldContainer)
                        }
                    }
                }
            }

            if (!serverMessage.isNullOrBlank()) {
                Text(serverMessage!!, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            if (isVerifiedActive) {
                StatusPill("Subscription Verified & Active ($activeRef)", EmeraldContainer, OnEmeraldContainer)
                Button(
                    onClick = {
                        viewModel.setPayVesselAccount(null)
                        onCompleted()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Return to Plans")
                }
            } else if (activeAccount != null) {
                StatusPill("Awaiting Payment ($activeRef)", WarningAmberContainer, WarningAmber)
                Button(
                    onClick = { runVerifyNow(activeAccount.reference) },
                    enabled = !isVerifying,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("verify_payvessel_button")
                ) {
                    if (isVerifying) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Verifying with PayVessel...")
                    } else {
                        Icon(Icons.Default.Verified, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("I Have Paid — Verify Payment")
                    }
                }
                OutlinedButton(
                    onClick = { viewModel.refreshCloudBillingStatus() },
                    modifier = Modifier.fillMaxWidth().testTag("check_verification_button")
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Refresh Cloud Billing Status")
                }
            }
        }
    }
}

private const val DEFAULT_PAYMENT_WEBSITE_URL = "https://ibkhabudget.com.ng"

private fun normalizePaymentServerUrl(raw: String): String? {
    var clean = raw.trim().trimEnd('/')
    if (clean.isBlank()) return null
    if (!clean.startsWith("http://", ignoreCase = true) && !clean.startsWith("https://", ignoreCase = true)) {
        val isLocal = clean.startsWith("localhost", ignoreCase = true) || clean.startsWith("127.0.0.1")
        clean = "${if (isLocal) "http" else "https"}://$clean"
    }
    return clean.takeIf { it.contains('.') || it.contains("localhost", ignoreCase = true) }
}

private data class PayVesselInitResponse(
    val account: PayVesselAccountUi? = null,
    val error: String? = null
)

private data class PayVesselVerifyResponse(
    val verified: Boolean = false,
    val message: String? = null,
    val error: String? = null
)

private suspend fun fetchFirebaseIdToken(): String? = suspendCancellableCoroutine { cont ->
    val current = Firebase.auth.currentUser
    if (current == null) {
        if (cont.isActive) cont.resume(null)
        return@suspendCancellableCoroutine
    }
    current.getIdToken(false)
        .addOnSuccessListener { result -> if (cont.isActive) cont.resume(result.token) }
        .addOnFailureListener { if (cont.isActive) cont.resume(null) }
}

private suspend fun initializePayVesselCheckout(
    client: OkHttpClient,
    baseUrl: String,
    planCode: String,
    billingCycle: String,
    businessId: String?,
    reference: String,
    phoneNumber: String,
    returnUrl: String
): PayVesselInitResponse {
    val token = fetchFirebaseIdToken()
        ?: return PayVesselInitResponse(error = "Sign in first to initialize payment")
    val bodyJson = JSONObject().apply {
        put("planCode", planCode)
        put("billingCycle", billingCycle)
        put("businessId", businessId ?: "")
        put("reference", reference)
        put("returnUrl", returnUrl)
        if (phoneNumber.isNotBlank()) put("phoneNumber", phoneNumber)
    }.toString()

    return runCatching {
        val request = Request.Builder()
            .url("$baseUrl/api/payments/initialize")
            .addHeader("Authorization", "Bearer $token")
            .addHeader("Content-Type", "application/json")
            .post(bodyJson.toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(request).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull()
            if (resp.isSuccessful && json != null) {
                val primary = json.optJSONObject("primaryBank")
                val acctNum = primary?.optString("accountNumber").orEmpty()
                val checkoutUrl = json.optString("checkoutUrl").orEmpty()
                if (acctNum.isNotBlank() || checkoutUrl.isNotBlank()) {
                    PayVesselInitResponse(
                        account = PayVesselAccountUi(
                            reference = json.optString("reference").ifBlank { reference },
                            trackingReference = json.optString("trackingReference")
                                .ifBlank { primary?.optString("trackingReference").orEmpty() },
                            bankName = primary?.optString("bankName").orEmpty().ifBlank { "PayVessel Bank" },
                            accountNumber = acctNum,
                            accountName = primary?.optString("accountName").orEmpty(),
                            expireDate = primary?.optString("expireDate").orEmpty(),
                            amountMinor = json.optLong("amountMinor", 0L),
                            planCode = planCode,
                            billingCycle = billingCycle,
                            checkoutUrl = checkoutUrl
                        )
                    )
                } else {
                    PayVesselInitResponse(
                        error = json.optString("error").ifBlank { "PayVessel did not return checkout details" }
                    )
                }
            } else {
                PayVesselInitResponse(
                    error = json?.optString("error")?.ifBlank { "HTTP ${resp.code}" } ?: "HTTP ${resp.code}"
                )
            }
        }
    }.getOrElse { err ->
        PayVesselInitResponse(error = err.message ?: "Network error")
    }
}

private suspend fun verifyPayVesselReference(
    client: OkHttpClient,
    baseUrl: String,
    reference: String
): PayVesselVerifyResponse {
    val token = fetchFirebaseIdToken()
        ?: return PayVesselVerifyResponse(error = "Sign in with Google first")
    val bodyJson = JSONObject().apply {
        put("reference", reference)
    }.toString()

    return runCatching {
        val request = Request.Builder()
            .url("$baseUrl/api/payments/verify-reference")
            .addHeader("Authorization", "Bearer $token")
            .addHeader("Content-Type", "application/json")
            .post(bodyJson.toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(request).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw) }.getOrNull()
            if (resp.isSuccessful && json != null) {
                PayVesselVerifyResponse(
                    verified = json.optBoolean("verified", false),
                    message = json.optString("message").ifBlank { null }
                )
            } else {
                PayVesselVerifyResponse(
                    verified = false,
                    error = json?.optString("error")?.ifBlank { "HTTP ${resp.code}" } ?: "HTTP ${resp.code}"
                )
            }
        }
    }.getOrElse { err ->
        PayVesselVerifyResponse(verified = false, error = err.message ?: "Network error")
    }
}

@Composable
fun PaymentHistoryScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val payments by viewModel.subscriptionPayments.collectAsStateWithLifecycle()
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val biz by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val fmt = remember { SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault()) }

    Scaffold(topBar = { IbkhaTopBar(title = "Subscription Payments", onBack = onBack) }) { innerPadding ->
        if (payments.isEmpty()) {
            Column(
                modifier = Modifier.fillMaxSize().padding(innerPadding).padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                EmptyStateView(
                    icon = Icons.Default.Receipt,
                    title = "No Subscription Payments",
                    description = "Verified PayVessel transfers and receipts will appear here after your first plan upgrade."
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(innerPadding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(payments, key = { it.id }) { p ->
                    val isVerified = p.verificationStatus.equals("VERIFIED", ignoreCase = true)
                    Card(shape = RoundedCornerShape(14.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("${p.planCode} (${p.billingCycle}) • ${p.provider}", style = MaterialTheme.typography.titleMedium)
                                    Text("${p.reference} • ${fmt.format(Date(p.createdAt))}", style = MaterialTheme.typography.labelSmall)
                                    Spacer(modifier = Modifier.height(4.dp))
                                    StatusPill(
                                        p.verificationStatus,
                                        if (isVerified) EmeraldContainer else WarningAmberContainer,
                                        if (isVerified) OnEmeraldContainer else WarningAmber
                                    )
                                }
                                Text(FinanceEngine.formatMoney(p.amountMinor, "NGN"), fontFamily = MonoFontFamily, fontWeight = FontWeight.Bold)
                            }
                            if (isVerified) {
                                OutlinedButton(
                                    onClick = {
                                        val file = ReportExporter.exportSubscriptionReceiptPdf(
                                            context = context,
                                            payment = p,
                                            customerName = user?.fullName ?: biz?.ownerName ?: "Customer",
                                            customerEmail = user?.email ?: biz?.email ?: "",
                                            business = biz
                                        )
                                        ReportExporter.shareFile(
                                            context = context,
                                            file = file,
                                            mimeType = ReportExporter.MIME_PDF,
                                            title = "IBKHABUDGET Subscription Receipt ${p.reference}"
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("download_receipt_${p.id}")
                                ) {
                                    Icon(Icons.Default.PictureAsPdf, contentDescription = "Download PDF receipt")
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text("PDF Receipt")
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
fun BusinessSettingsScreen(viewModel: MainViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val business by viewModel.activeBusiness.collectAsStateWithLifecycle()
    val settings by viewModel.activeBusinessSettings.collectAsStateWithLifecycle()
    val branches by viewModel.branches.collectAsStateWithLifecycle()
    val entitlements by viewModel.effectiveEntitlements.collectAsStateWithLifecycle()
    val logs by viewModel.auditLogs.collectAsStateWithLifecycle()

    val biz = business ?: return
    val set = settings ?: return

    var logoUriPath by remember(biz.id, biz.logoUri) { mutableStateOf(biz.logoUri) }
    var bizName by remember(biz) { mutableStateOf(biz.name) }
    var category by remember(biz) { mutableStateOf(biz.category) }
    var phone by remember(biz) { mutableStateOf(biz.phone) }
    var email by remember(biz) { mutableStateOf(biz.email) }
    var address by remember(biz) { mutableStateOf(biz.address) }
    var taxEnabled by remember(biz) { mutableStateOf(biz.taxEnabled) }
    var taxRateText by remember(biz) { mutableStateOf(if (biz.taxRatePercent > 0.0) biz.taxRatePercent.toString() else "7.5") }

    var receiptFooter by remember(set) { mutableStateOf(set.receiptFooter) }
    var lowStockAlert by remember(set) { mutableStateOf(set.lowStockAlertEnabled) }
    var allowNegativeStock by remember(set) { mutableStateOf(set.allowNegativeStock) }
    var dailyTargetText by remember(set) { mutableStateOf(FinanceEngine.minorToEditableString(set.dailySalesTargetMinor)) }
    var monthlyTargetText by remember(set) { mutableStateOf(FinanceEngine.minorToEditableString(set.monthlySalesTargetMinor)) }
    var newBranchName by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    val logoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val persisted = MediaStorageHelper.persistImage(context, uri, "logos")
                if (persisted != null) {
                    logoUriPath = persisted
                } else {
                    viewModel.showMessage("Could not compress logo image. Choose another file.")
                }
            }
        }
    }

    Scaffold(topBar = { IbkhaTopBar(title = "Business Profile & Settings", onBack = onBack) }) { innerPadding ->
        LazyColumn(modifier = Modifier.fillMaxSize().padding(innerPadding), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Business Logo & Identity", style = MaterialTheme.typography.titleMedium)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            IbkhaLogoAvatar(
                                logoUri = logoUriPath,
                                businessName = bizName.ifBlank { "Business" },
                                size = 64.dp,
                                cornerRadius = 14.dp
                            )
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                OutlinedButton(
                                    onClick = { logoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                                    modifier = Modifier.testTag("business_logo_pick_button")
                                ) {
                                    Text(if (logoUriPath.isNullOrBlank()) "Upload Business Logo" else "Change Logo")
                                }
                                if (!logoUriPath.isNullOrBlank()) {
                                    TextButton(onClick = { logoUriPath = null }) {
                                        Text("Remove Logo", color = DangerRed)
                                    }
                                }
                            }
                        }

                        OutlinedTextField(
                            value = bizName,
                            onValueChange = { bizName = it },
                            label = { Text("Business Name *") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("settings_business_name_input")
                        )
                        OutlinedTextField(
                            value = category,
                            onValueChange = { category = it },
                            label = { Text("Business Category") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = phone,
                            onValueChange = { phone = it },
                            label = { Text("Phone Number (shown on receipts)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("settings_business_phone_input")
                        )
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it },
                            label = { Text("Business Email") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = address,
                            onValueChange = { address = it },
                            label = { Text("Business Address (shown on receipts)") },
                            minLines = 2,
                            modifier = Modifier.fillMaxWidth().testTag("settings_business_address_input")
                        )

                        HorizontalDivider()
                        Text("Receipt & POS Controls", style = MaterialTheme.typography.titleMedium)
                        OutlinedTextField(
                            value = receiptFooter,
                            onValueChange = { receiptFooter = it },
                            label = { Text("Digital Receipt Footer") },
                            modifier = Modifier.fillMaxWidth().testTag("settings_receipt_footer_input")
                        )
                        OutlinedTextField(
                            value = dailyTargetText,
                            onValueChange = { dailyTargetText = it },
                            label = { Text("Daily Sales Target (${biz.currencyCode}, 0 to disable)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("settings_daily_target_input")
                        )
                        OutlinedTextField(
                            value = monthlyTargetText,
                            onValueChange = { monthlyTargetText = it },
                            label = { Text("Monthly Sales Target (${biz.currencyCode}, 0 to disable)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("settings_monthly_target_input")
                        )
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Charge Sales Tax / VAT")
                            Switch(checked = taxEnabled, onCheckedChange = { taxEnabled = it })
                        }
                        if (taxEnabled) {
                            OutlinedTextField(
                                value = taxRateText,
                                onValueChange = { taxRateText = it },
                                label = { Text("Tax Rate (%)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Low Stock Notifications"); Switch(checked = lowStockAlert, onCheckedChange = { lowStockAlert = it })
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Allow Negative Stock on POS"); Switch(checked = allowNegativeStock, onCheckedChange = { allowNegativeStock = it })
                        }

                        Button(
                            onClick = {
                                val parsedTax = taxRateText.toDoubleOrNull()?.coerceIn(0.0, 100.0) ?: biz.taxRatePercent
                                val parsedDailyTarget = FinanceEngine.parseMajorToMinor(dailyTargetText).coerceAtLeast(0L)
                                val parsedMonthlyTarget = FinanceEngine.parseMajorToMinor(monthlyTargetText).coerceAtLeast(0L)
                                scope.launch {
                                    viewModel.authRepo.updateBusinessSettings(
                                        biz.copy(
                                            name = bizName,
                                            category = category,
                                            logoUri = logoUriPath,
                                            phone = phone,
                                            email = email,
                                            address = address,
                                            taxEnabled = taxEnabled,
                                            taxRatePercent = if (taxEnabled) parsedTax else 0.0
                                        ),
                                        set.copy(
                                            receiptFooter = receiptFooter,
                                            lowStockAlertEnabled = lowStockAlert,
                                            allowNegativeStock = allowNegativeStock,
                                            dailySalesTargetMinor = parsedDailyTarget,
                                            monthlySalesTargetMinor = parsedMonthlyTarget
                                        )
                                    )
                                    viewModel.showMessage("Business profile & settings saved")
                                }
                            },
                            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("save_business_settings_button")
                        ) { Text("Save Business Profile & Settings") }
                    }
                }
            }

            item {
                val maxBranches = entitlements.limits.maxBranches
                val branchQuotaLabel = SubscriptionEntitlements.formatQuotaValue(maxBranches)
                val branchAtCap = !SubscriptionEntitlements.isUnlimitedQuota(maxBranches) && branches.size >= maxBranches
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        "Branches (${branches.size} / $branchQuotaLabel)",
                        style = MaterialTheme.typography.titleMedium
                    )
                    StatusPill(
                        text = if (branchAtCap) "LIMIT REACHED" else "${entitlements.effectivePlanCode} QUOTA",
                        containerColor = if (branchAtCap) WarningAmberContainer else EmeraldContainer,
                        contentColor = if (branchAtCap) WarningAmber else OnEmeraldContainer,
                        modifier = Modifier.testTag("branch_quota_pill")
                    )
                }
                Spacer(modifier = Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(value = newBranchName, onValueChange = { newBranchName = it }, label = { Text("New Branch Name") }, modifier = Modifier.weight(1f))
                    Button(
                        onClick = {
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
                        },
                        modifier = Modifier.height(48.dp)
                    ) { Text("Add") }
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
    val context = LocalContext.current
    val user by viewModel.currentUser.collectAsStateWithLifecycle()
    val u = user ?: return
    var fullName by remember(u) { mutableStateOf(u.fullName) }
    var phone by remember(u) { mutableStateOf(u.phone) }
    var avatarPath by remember(u.id, u.avatarUri) { mutableStateOf(u.avatarUri) }
    var pinCode by remember { mutableStateOf("") }
    var biometricEnabled by remember(u) { mutableStateOf(u.biometricEnabled) }
    val scope = rememberCoroutineScope()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val persisted = MediaStorageHelper.persistImage(context, uri, "avatars")
                if (persisted != null) {
                    avatarPath = persisted
                } else {
                    viewModel.showMessage("Could not compress profile photo. Choose another image.")
                }
            }
        }
    }

    Scaffold(topBar = { IbkhaTopBar(title = "Account & Security", onBack = onBack) }) { innerPadding ->
        Column(modifier = Modifier.fillMaxSize().padding(innerPadding).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }) {
                Box(modifier = Modifier.size(64.dp).clip(CircleShape).background(MaterialTheme.colorScheme.secondaryContainer), contentAlignment = Alignment.Center) {
                    val model = remember(avatarPath) { MediaStorageHelper.resolveCoilModel(avatarPath) }
                    if (model != null) {
                        SubcomposeAsyncImage(model = model, contentDescription = "Avatar", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    } else {
                        Icon(Icons.Default.Person, contentDescription = null)
                    }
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
                    viewModel.authRepo.updateUserProfile(u.id, fullName, phone, avatarPath)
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
