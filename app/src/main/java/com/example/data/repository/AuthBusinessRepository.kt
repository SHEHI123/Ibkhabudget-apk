package com.example.data.repository

import androidx.room.withTransaction
import com.example.core.security.SecurityUtils
import com.example.data.local.IbKhaDatabase
import com.example.data.local.UserPreferencesStore
import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.ExpenseCategoryEntity
import com.example.data.local.entity.NotificationEntity
import com.example.data.local.entity.PermissionEntity
import com.example.data.local.entity.RoleEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import com.example.data.local.entity.SyncQueueEntity
import com.example.data.local.entity.UserEntity
import com.example.data.remote.SupabaseCloudRestore
import com.example.data.remote.SupabaseSyncClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class AuthBusinessRepository(
    private val db: IbKhaDatabase,
    private val prefs: UserPreferencesStore,
    private val syncClient: SupabaseSyncClient = SupabaseSyncClient(),
    private val onScheduleSync: () -> Unit = {}
) {
    private val authDao = db.authBusinessDao()
    private val govDao = db.governanceSyncDao()
    private val invDao = db.inventorySalesDao()
    private val debtDao = db.debtFinanceDao()
    private var lastSyncTs = 0L

    private fun nextSyncTs(): Long = synchronized(this) {
        lastSyncTs = maxOf(System.currentTimeMillis(), lastSyncTs + 1L)
        lastSyncTs
    }

    private suspend fun enqueue(businessId: String, tableName: String, recordId: String, operation: String, payloadJson: String) {
        val ts = nextSyncTs()
        govDao.enqueueSync(
            SyncQueueEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                tableName = tableName,
                recordId = recordId,
                operation = operation,
                payloadJson = payloadJson,
                createdAt = ts,
                updatedAt = ts
            )
        )
    }

    suspend fun seedReferenceDataIfNeeded() {
        val roles = listOf(
            RoleEntity("role_owner", "OWNER", "Owner", "Full business, financial, staff, and billing control"),
            RoleEntity("role_admin", "ADMIN", "Administrator", "Manage operations, staff, inventory, and reports"),
            RoleEntity("role_manager", "MANAGER", "Manager", "Manage sales, inventory, purchases, and expenses"),
            RoleEntity("role_cashier", "CASHIER", "Cashier", "POS checkout, customer lookup, and receipts"),
            RoleEntity("role_inventory", "INVENTORY_MANAGER", "Inventory Manager", "Products, stock adjustments, and purchases"),
            RoleEntity("role_accountant", "ACCOUNTANT", "Accountant", "Financial reports, expenses, debts, and exports")
        )
        authDao.insertRoles(roles)

        val rolePermissions = listOf(
            "OWNER" to listOf("POS", "INVENTORY", "PURCHASES", "EXPENSES", "REPORTS", "CUSTOMERS", "SUPPLIERS", "STAFF", "SETTINGS", "BILLING", "REVERSE_SALE"),
            "ADMIN" to listOf("POS", "INVENTORY", "PURCHASES", "EXPENSES", "REPORTS", "CUSTOMERS", "SUPPLIERS", "STAFF", "SETTINGS", "REVERSE_SALE"),
            "MANAGER" to listOf("POS", "INVENTORY", "PURCHASES", "EXPENSES", "REPORTS", "CUSTOMERS", "SUPPLIERS", "REVERSE_SALE"),
            "CASHIER" to listOf("POS", "CUSTOMERS"),
            "INVENTORY_MANAGER" to listOf("INVENTORY", "PURCHASES", "SUPPLIERS"),
            "ACCOUNTANT" to listOf("REPORTS", "EXPENSES", "CUSTOMERS", "SUPPLIERS")
        )
        val perms = rolePermissions.flatMap { (roleCode, keys) ->
            val roleId = roles.first { it.code == roleCode }.id
            keys.map { key -> PermissionEntity("${roleId}_$key", roleId, key) }
        }
        authDao.insertPermissions(perms)

        val plans = listOf(
            SubscriptionPlanEntity(
                id = "plan_free",
                code = "FREE",
                name = "Free Plan",
                monthlyPriceMinor = 0L,
                annualPriceMinor = 0L,
                maxProducts = 30,
                maxBusinesses = 1,
                featuresSummary = "Up to 30 products, basic dashboard, POS sales, and expenses"
            ),
            SubscriptionPlanEntity(
                id = "plan_starter",
                code = "STARTER",
                name = "Starter Plan",
                monthlyPriceMinor = 200_000L, // ₦2,000
                annualPriceMinor = 2_000_000L, // ₦20,000 (2 months free)
                maxProducts = 500,
                maxBusinesses = 1,
                featuresSummary = "Up to 500 products, debt management, PDF reports, cloud sync"
            ),
            SubscriptionPlanEntity(
                id = "plan_pro",
                code = "PROFESSIONAL",
                name = "Professional Plan",
                monthlyPriceMinor = 500_000L, // ₦5,000
                annualPriceMinor = 5_000_000L, // ₦50,000
                maxProducts = -1,
                maxBusinesses = 3,
                featuresSummary = "Unlimited products, barcode scanner, staff roles, supplier ledger, advanced analytics"
            ),
            SubscriptionPlanEntity(
                id = "plan_biz_plus",
                code = "BUSINESS_PLUS",
                name = "Business Plus",
                monthlyPriceMinor = 1_000_000L, // ₦10,000
                annualPriceMinor = 10_000_000L, // ₦100,000
                maxProducts = -1,
                maxBusinesses = 10,
                featuresSummary = "Multi-branch transfers, advanced permissions, business-wide reports, priority support"
            )
        )
        govDao.insertSubscriptionPlans(plans)
    }

    suspend fun registerUser(
        fullName: String,
        email: String,
        phone: String,
        password: String
    ): Result<UserEntity> {
        val normalizedEmail = email.trim().lowercase()
        if (fullName.isBlank()) return Result.failure(IllegalArgumentException("Full name is required"))
        if (!SecurityUtils.isValidEmail(normalizedEmail)) return Result.failure(IllegalArgumentException("Enter a valid email address"))
        if (password.length < 6) return Result.failure(IllegalArgumentException("Password must be at least 6 characters"))

        val existing = authDao.getUserByEmail(normalizedEmail)
        if (existing != null) return Result.failure(IllegalStateException("An account with this email already exists"))

        val remoteSession = runCatching {
            if (syncClient.isConfigured()) {
                syncClient.signUpAuth(normalizedEmail, password, fullName.trim(), phone.trim()).getOrNull()
            } else null
        }.getOrNull()

        val userId = remoteSession?.userId?.takeIf { it.isNotBlank() } ?: SecurityUtils.newUuid()
        val user = UserEntity(
            id = userId,
            fullName = fullName.trim(),
            email = normalizedEmail,
            phone = phone.trim(),
            passwordHash = SecurityUtils.hashSecret(password),
            emailVerified = remoteSession?.emailVerified == true
        )

        val now = System.currentTimeMillis()
        val renewsAt = now + 365L * 24 * 60 * 60 * 1000
        val freeSub = SubscriptionEntity(
            id = SecurityUtils.newUuid(),
            userId = user.id,
            planCode = "FREE",
            billingCycle = "MONTHLY",
            status = "ACTIVE",
            startedAt = now,
            renewsAt = renewsAt
        )

        db.withTransaction {
            seedReferenceDataIfNeeded()
            authDao.insertUser(user)
            govDao.insertSubscription(freeSub)
        }
        prefs.setSession(user.id, remoteSession?.accessToken)

        val token = remoteSession?.accessToken
        if (!token.isNullOrBlank()) {
            runCatching {
                syncClient.upsertUserProfile(
                    userId = user.id,
                    fullName = user.fullName,
                    email = user.email,
                    phone = user.phone,
                    emailVerified = user.emailVerified,
                    accessToken = token
                )
                syncClient.upsertFreeSubscription(
                    subscriptionId = freeSub.id,
                    userId = user.id,
                    renewsAtMillis = renewsAt,
                    accessToken = token
                )
            }
        }
        return Result.success(user)
    }

    suspend fun loginUser(email: String, password: String): Result<UserEntity> {
        val normalizedEmail = email.trim().lowercase()
        var user = authDao.getUserByEmail(normalizedEmail)
        var accessToken: String? = null

        if (user == null) {
            if (syncClient.isConfigured()) {
                val remote = runCatching { syncClient.signInAuth(normalizedEmail, password).getOrNull() }.getOrNull()
                    ?: return Result.failure(IllegalArgumentException("No account found for $normalizedEmail"))
                val now = System.currentTimeMillis()
                val hydrated = UserEntity(
                    id = remote.userId,
                    fullName = normalizedEmail.substringBefore("@"),
                    email = normalizedEmail,
                    phone = "",
                    passwordHash = SecurityUtils.hashSecret(password),
                    emailVerified = remote.emailVerified
                )
                db.withTransaction {
                    seedReferenceDataIfNeeded()
                    authDao.insertUser(hydrated)
                    if (govDao.getSubscriptionForUser(hydrated.id) == null) {
                        govDao.insertSubscription(
                            SubscriptionEntity(
                                id = SecurityUtils.newUuid(),
                                userId = hydrated.id,
                                planCode = "FREE",
                                billingCycle = "MONTHLY",
                                status = "ACTIVE",
                                startedAt = now,
                                renewsAt = now + 365L * 24 * 60 * 60 * 1000
                            )
                        )
                    }
                }
                user = hydrated
                accessToken = remote.accessToken
            } else {
                return Result.failure(IllegalArgumentException("No account found for $normalizedEmail"))
            }
        } else {
            if (!SecurityUtils.verifySecret(password, user.passwordHash)) {
                return Result.failure(IllegalArgumentException("Incorrect password"))
            }
            if (syncClient.isConfigured()) {
                val remote = runCatching {
                    syncClient.signInAuth(normalizedEmail, password).getOrNull()
                        ?: syncClient.signUpAuth(normalizedEmail, password, user.fullName, user.phone).getOrNull()
                }.getOrNull()
                val remoteToken = remote?.accessToken
                accessToken = remoteToken
                if (remote != null && !remoteToken.isNullOrBlank()) {
                    runCatching {
                        syncClient.upsertUserProfile(
                            userId = remote.userId,
                            fullName = user.fullName,
                            email = user.email,
                            phone = user.phone,
                            emailVerified = user.emailVerified || remote.emailVerified,
                            accessToken = remoteToken
                        )
                    }
                }
            }
        }

        val activeUser = user
        prefs.setSession(activeUser.id, accessToken)
        if (!accessToken.isNullOrBlank() && syncClient.isConfigured()) {
            runCatching {
                SupabaseCloudRestore(db, syncClient).pullAllForUser(activeUser.id, accessToken)
            }
        }
        val refreshedUser = authDao.getUserById(activeUser.id) ?: activeUser
        val businesses = authDao.getBusinessesForOwner(refreshedUser.id)
        if (businesses.isNotEmpty()) {
            val first = businesses.first()
            val branch = authDao.getDefaultBranch(first.id)
            prefs.setActiveBusiness(first.id, branch?.id)
        }
        return Result.success(refreshedUser)
    }

    suspend fun hasBusinessesForUser(userId: String): Boolean {
        return authDao.getBusinessesForOwner(userId).isNotEmpty()
    }

    suspend fun resetPassword(email: String, newPassword: String): Result<Unit> {
        val normalized = email.trim().lowercase()
        if (newPassword.length < 6) return Result.failure(IllegalArgumentException("Password must be at least 6 characters"))
        val user = authDao.getUserByEmail(normalized)
            ?: return Result.failure(IllegalArgumentException("No account found for $normalized"))
        authDao.updateUser(
            user.copy(
                passwordHash = SecurityUtils.hashSecret(newPassword),
                updatedAt = System.currentTimeMillis(),
                syncStatus = "PENDING"
            )
        )
        runCatching {
            if (syncClient.isConfigured()) syncClient.recoverPasswordAuth(normalized)
        }
        return Result.success(Unit)
    }

    suspend fun updateUserProfile(
        userId: String,
        fullName: String,
        phone: String,
        avatarUri: String?
    ): Result<Unit> {
        val user = authDao.getUserById(userId) ?: return Result.failure(IllegalStateException("User not found"))
        val updated = user.copy(
            fullName = fullName.trim().ifBlank { user.fullName },
            phone = phone.trim(),
            avatarUri = avatarUri ?: user.avatarUri,
            emailVerified = true,
            updatedAt = System.currentTimeMillis(),
            syncStatus = "PENDING"
        )
        authDao.updateUser(updated)
        val token = prefs.preferencesFlow.first().supabaseAccessToken
        if (!token.isNullOrBlank() && syncClient.isConfigured()) {
            runCatching {
                syncClient.upsertUserProfile(
                    userId = updated.id,
                    fullName = updated.fullName,
                    email = updated.email,
                    phone = updated.phone,
                    emailVerified = updated.emailVerified,
                    accessToken = token
                )
            }
        }
        return Result.success(Unit)
    }

    suspend fun changePassword(userId: String, currentPassword: String, newPassword: String): Result<Unit> {
        val user = authDao.getUserById(userId) ?: return Result.failure(IllegalStateException("User not found"))
        if (!SecurityUtils.verifySecret(currentPassword, user.passwordHash)) {
            return Result.failure(IllegalArgumentException("Current password is incorrect"))
        }
        if (newPassword.length < 6) return Result.failure(IllegalArgumentException("New password must be at least 6 characters"))
        authDao.updateUser(
            user.copy(
                passwordHash = SecurityUtils.hashSecret(newPassword),
                updatedAt = System.currentTimeMillis()
            )
        )
        return Result.success(Unit)
    }

    suspend fun setUserPin(userId: String, pin: String, enableBiometric: Boolean): Result<Unit> {
        if (pin.length !in 4..6 || !pin.all { it.isDigit() }) {
            return Result.failure(IllegalArgumentException("PIN must be 4 to 6 digits"))
        }
        val user = authDao.getUserById(userId) ?: return Result.failure(IllegalStateException("User not found"))
        authDao.updateUser(
            user.copy(
                pinHash = SecurityUtils.hashSecret(pin),
                biometricEnabled = enableBiometric,
                updatedAt = System.currentTimeMillis()
            )
        )
        prefs.setSecurityLocks(pinEnabled = true, biometricEnabled = enableBiometric)
        return Result.success(Unit)
    }

    suspend fun verifyUserPin(userId: String, pin: String): Boolean {
        val user = authDao.getUserById(userId) ?: return false
        val hash = user.pinHash ?: return false
        return SecurityUtils.verifySecret(pin, hash)
    }

    suspend fun logout() {
        prefs.setSession(null)
    }

    suspend fun registerBusiness(
        ownerUserId: String,
        name: String,
        category: String,
        ownerName: String,
        phone: String,
        email: String,
        address: String,
        country: String,
        currencyCode: String,
        taxRatePercent: Double,
        logoUri: String?
    ): Result<BusinessEntity> {
        if (ownerUserId.isBlank()) return Result.failure(IllegalStateException("User session not active. Please sign in again."))
        if (name.isBlank()) return Result.failure(IllegalArgumentException("Business name is required"))
        val existing = authDao.getBusinessesForOwner(ownerUserId)
        val sub = govDao.getSubscriptionForUser(ownerUserId)
        val maxBiz = when (sub?.planCode) {
            "BUSINESS_PLUS" -> 10
            "PROFESSIONAL" -> 3
            else -> 1
        }
        if (existing.size >= maxBiz) {
            return Result.failure(IllegalStateException("Your current ${sub?.planCode ?: "FREE"} plan allows up to $maxBiz business(es). Upgrade to add more."))
        }

        val businessId = SecurityUtils.newUuid()
        val branchId = SecurityUtils.newUuid()
        val now = System.currentTimeMillis()

        val business = BusinessEntity(
            id = businessId,
            ownerUserId = ownerUserId,
            name = name.trim(),
            category = category,
            logoUri = logoUri,
            ownerName = ownerName.trim(),
            phone = phone.trim(),
            email = email.trim(),
            address = address.trim(),
            country = country.trim().ifBlank { "Nigeria" },
            currencyCode = currencyCode,
            openingDate = now,
            taxRatePercent = taxRatePercent,
            taxEnabled = taxRatePercent > 0.0
        )

        val mainBranch = BranchEntity(
            id = branchId,
            businessId = businessId,
            name = "Main Branch",
            address = address.trim(),
            phone = phone.trim(),
            isDefault = true
        )

        val settings = BusinessSettingsEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId
        )

        val ownerMember = BusinessMemberEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            userId = ownerUserId,
            staffName = ownerName.trim().ifBlank { "Owner" },
            staffEmail = email.trim(),
            staffPhone = phone.trim(),
            roleCode = "OWNER",
            branchId = branchId
        )

        val defaultCategories = listOf("Beverages", "Provisions", "Groceries", "Electronics", "Pharmacy", "General")
            .map { cat -> CategoryEntity(SecurityUtils.newUuid(), businessId, cat) }

        val defaultExpenseCats = listOf(
            "Transportation", "Electricity", "Rent", "Staff Salaries",
            "Internet", "Maintenance", "Packaging", "Marketing", "Water Bills", "Fuel", "Other"
        ).map { nameCat -> ExpenseCategoryEntity(SecurityUtils.newUuid(), businessId, nameCat) }

        val syncPayload = buildJsonObject {
            put("id", business.id)
            put("owner_user_id", business.ownerUserId)
            put("name", business.name)
            put("category", business.category)
            put("owner_name", business.ownerName.ifBlank { "Owner" })
            put("phone", business.phone)
            put("email", business.email)
            put("address", business.address)
            put("country", business.country)
            put("currency_code", business.currencyCode)
            put("opening_date", com.example.data.remote.SupabaseSyncClient.isoTimestamp(business.openingDate))
            put("tax_rate_percent", business.taxRatePercent)
            put("tax_enabled", business.taxEnabled)
        }.toString()

        val branchPayload = buildJsonObject {
            put("id", mainBranch.id)
            put("business_id", businessId)
            put("name", mainBranch.name)
            put("address", mainBranch.address)
            put("phone", mainBranch.phone)
            put("is_default", mainBranch.isDefault)
        }.toString()

        val settingsPayload = buildJsonObject {
            put("id", settings.id)
            put("business_id", businessId)
            put("low_stock_alert_enabled", settings.lowStockAlertEnabled)
            put("expiry_alert_days", settings.expiryAlertDays)
            put("overdue_debt_alert_enabled", settings.overdueDebtAlertEnabled)
            put("receipt_footer", settings.receiptFooter)
            put("enable_wholesale_pricing", settings.enableWholesalePricing)
            put("allow_negative_stock", settings.allowNegativeStock)
        }.toString()

        val auditLog = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = ownerMember.staffName,
            actorRole = "OWNER",
            action = "BUSINESS_CREATED",
            entityType = "businesses",
            entityId = businessId,
            details = "Registered ${business.name} ($currencyCode)",
            createdAt = now
        )

        db.withTransaction {
            authDao.insertBusiness(business)
            authDao.insertBranch(mainBranch)
            authDao.insertBusinessSettings(settings)
            authDao.insertMember(ownerMember)
            defaultCategories.forEach { invDao.insertCategory(it) }
            debtDao.insertExpenseCategories(defaultExpenseCats)
            govDao.insertAuditLog(auditLog)

            enqueue(businessId, "businesses", businessId, "UPSERT", syncPayload)
            enqueue(businessId, "branches", mainBranch.id, "UPSERT", branchPayload)
            enqueue(businessId, "business_settings", settings.id, "UPSERT", settingsPayload)
            enqueue(businessId, "business_members", ownerMember.id, "UPSERT", buildJsonObject {
                put("id", ownerMember.id)
                put("business_id", businessId)
                put("user_id", ownerUserId)
                put("staff_name", ownerMember.staffName)
                put("staff_email", ownerMember.staffEmail)
                put("staff_phone", ownerMember.staffPhone)
                put("role_code", ownerMember.roleCode)
                put("branch_id", branchId)
                put("is_active", ownerMember.isActive)
            }.toString())
            defaultCategories.forEach { cat ->
                enqueue(businessId, "categories", cat.id, "UPSERT", buildJsonObject {
                    put("id", cat.id)
                    put("business_id", businessId)
                    put("name", cat.name)
                    put("description", cat.description)
                }.toString())
            }
            defaultExpenseCats.forEach { expCat ->
                enqueue(businessId, "expense_categories", expCat.id, "UPSERT", buildJsonObject {
                    put("id", expCat.id)
                    put("business_id", businessId)
                    put("name", expCat.name)
                    put("icon_key", expCat.iconKey)
                }.toString())
            }
            enqueue(businessId, "audit_logs", auditLog.id, "UPSERT", buildJsonObject {
                put("id", auditLog.id)
                put("business_id", businessId)
                put("actor_name", auditLog.actorName)
                put("actor_role", auditLog.actorRole)
                put("action", auditLog.action)
                put("entity_type", auditLog.entityType)
                put("entity_id", auditLog.entityId)
                put("details", auditLog.details)
                put("created_at", SupabaseSyncClient.isoTimestamp(auditLog.createdAt))
            }.toString())
        }

        prefs.setActiveBusiness(businessId, branchId)
        onScheduleSync()
        return Result.success(business)
    }

    suspend fun switchBusiness(businessId: String) {
        val branch = authDao.getDefaultBranch(businessId)
        prefs.setActiveBusiness(businessId, branch?.id)
    }

    suspend fun updateBusinessSettings(
        business: BusinessEntity,
        settings: BusinessSettingsEntity
    ) {
        val now = System.currentTimeMillis()
        val updatedBiz = business.copy(updatedAt = now, syncStatus = "PENDING")
        val updatedSet = settings.copy(updatedAt = now, syncStatus = "PENDING")
        db.withTransaction {
            authDao.updateBusiness(updatedBiz)
            authDao.insertBusinessSettings(updatedSet)
            govDao.enqueueSync(
                SyncQueueEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = updatedBiz.id,
                    tableName = "businesses",
                    recordId = updatedBiz.id,
                    operation = "UPSERT",
                    payloadJson = buildJsonObject {
                        put("id", updatedBiz.id)
                        put("owner_user_id", updatedBiz.ownerUserId)
                        put("name", updatedBiz.name)
                        put("category", updatedBiz.category)
                        put("owner_name", updatedBiz.ownerName.ifBlank { "Owner" })
                        put("currency_code", updatedBiz.currencyCode)
                        put("tax_rate_percent", updatedBiz.taxRatePercent)
                        put("tax_enabled", updatedBiz.taxEnabled)
                    }.toString()
                )
            )
            govDao.enqueueSync(
                SyncQueueEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = updatedBiz.id,
                    tableName = "business_settings",
                    recordId = updatedSet.id,
                    operation = "UPSERT",
                    payloadJson = buildJsonObject {
                        put("id", updatedSet.id)
                        put("business_id", updatedSet.businessId)
                        put("low_stock_alert_enabled", updatedSet.lowStockAlertEnabled)
                        put("expiry_alert_days", updatedSet.expiryAlertDays)
                        put("overdue_debt_alert_enabled", updatedSet.overdueDebtAlertEnabled)
                        put("receipt_footer", updatedSet.receiptFooter)
                        put("enable_wholesale_pricing", updatedSet.enableWholesalePricing)
                        put("allow_negative_stock", updatedSet.allowNegativeStock)
                    }.toString()
                )
            )
        }
        onScheduleSync()
    }

    suspend fun addBranch(businessId: String, name: String, address: String, phone: String): Result<Unit> {
        if (name.isBlank()) return Result.failure(IllegalArgumentException("Branch name is required"))
        val branch = BranchEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            name = name.trim(),
            address = address.trim(),
            phone = phone.trim(),
            isDefault = false
        )
        db.withTransaction {
            authDao.insertBranch(branch)
            enqueue(
                businessId = businessId,
                tableName = "branches",
                recordId = branch.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("id", branch.id)
                    put("business_id", businessId)
                    put("name", branch.name)
                    put("address", branch.address)
                    put("phone", branch.phone)
                    put("is_default", branch.isDefault)
                }.toString()
            )
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    suspend fun addStaffMember(
        businessId: String,
        staffName: String,
        staffEmail: String,
        staffPhone: String,
        roleCode: String,
        branchId: String?,
        actorName: String
    ): Result<Unit> {
        if (staffName.isBlank()) return Result.failure(IllegalArgumentException("Staff name is required"))
        val member = BusinessMemberEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            staffName = staffName.trim(),
            staffEmail = staffEmail.trim(),
            staffPhone = staffPhone.trim(),
            roleCode = roleCode,
            branchId = branchId
        )
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = actorName,
            actorRole = "OWNER",
            action = "STAFF_ADDED",
            entityType = "business_members",
            entityId = member.id,
            details = "Added ${member.staffName} as $roleCode"
        )
        db.withTransaction {
            authDao.insertMember(member)
            govDao.insertAuditLog(audit)
            enqueue(
                businessId = businessId,
                tableName = "business_members",
                recordId = member.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("id", member.id)
                    put("business_id", businessId)
                    put("staff_name", member.staffName)
                    put("staff_email", member.staffEmail)
                    put("staff_phone", member.staffPhone)
                    put("role_code", member.roleCode)
                    if (branchId != null) put("branch_id", branchId)
                    put("is_active", member.isActive)
                }.toString()
            )
            enqueue(
                businessId = businessId,
                tableName = "audit_logs",
                recordId = audit.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("id", audit.id)
                    put("business_id", businessId)
                    put("actor_name", audit.actorName)
                    put("actor_role", audit.actorRole)
                    put("action", audit.action)
                    put("entity_type", audit.entityType)
                    put("entity_id", audit.entityId)
                    put("details", audit.details)
                    put("created_at", SupabaseSyncClient.isoTimestamp(audit.createdAt))
                }.toString()
            )
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    suspend fun initiateSubscriptionCheckout(
        userId: String,
        businessId: String?,
        planCode: String,
        billingCycle: String,
        amountMinor: Long,
        provider: String,
        reference: String
    ): SubscriptionPaymentEntity {
        val existingSub = govDao.getSubscriptionForUser(userId)
        val subId = existingSub?.id ?: SecurityUtils.newUuid()
        val now = System.currentTimeMillis()
        val durationDays = if (billingCycle == "ANNUAL") 365L else 30L
        val payment = SubscriptionPaymentEntity(
            id = SecurityUtils.newUuid(),
            userId = userId,
            subscriptionId = subId,
            planCode = planCode,
            billingCycle = billingCycle,
            amountMinor = amountMinor,
            provider = provider,
            reference = reference,
            verificationStatus = "PENDING_WEBHOOK",
            createdAt = now
        )
        db.withTransaction {
            govDao.insertSubscriptionPayment(payment)
            // Keep verification honest: status remains PENDING_WEBHOOK until backend webhook confirms,
            // or user enters verified server confirmation in test/preview mode.
            if (existingSub == null) {
                govDao.insertSubscription(
                    SubscriptionEntity(
                        id = subId,
                        userId = userId,
                        planCode = "FREE",
                        billingCycle = billingCycle,
                        status = "PENDING_VERIFICATION",
                        startedAt = now,
                        renewsAt = now + durationDays * 24 * 60 * 60 * 1000
                    )
                )
            }
            if (businessId != null) {
                val notif = NotificationEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    type = "SUBSCRIPTION",
                    title = "Payment Reference Created",
                    message = "Reference $reference submitted for $planCode ($billingCycle). Awaiting Paystack webhook verification.",
                    referenceId = reference
                )
                govDao.insertNotification(notif)
                enqueue(
                    businessId = businessId,
                    tableName = "notifications",
                    recordId = notif.id,
                    operation = "UPSERT",
                    payloadJson = buildJsonObject {
                        put("id", notif.id)
                        put("business_id", businessId)
                        put("type", notif.type)
                        put("title", notif.title)
                        put("message", notif.message)
                        put("is_read", notif.isRead)
                        put("created_at", SupabaseSyncClient.isoTimestamp(notif.createdAt))
                    }.toString()
                )
            }
        }
        val token = prefs.preferencesFlow.first().supabaseAccessToken
        if (!token.isNullOrBlank() && syncClient.isConfigured()) {
            runCatching {
                syncClient.upsertSubscriptionPaymentPending(
                    paymentId = payment.id,
                    userId = userId,
                    subscriptionId = subId,
                    planCode = planCode,
                    billingCycle = billingCycle,
                    amountMinor = amountMinor,
                    provider = provider,
                    reference = reference,
                    accessToken = token
                )
            }
        }
        onScheduleSync()
        return payment
    }

    suspend fun confirmServerVerifiedSubscription(
        userId: String,
        businessId: String?,
        reference: String,
        planCode: String,
        billingCycle: String,
        amountMinor: Long,
        provider: String
    ) {
        val now = System.currentTimeMillis()
        val durationMs = (if (billingCycle == "ANNUAL") 365L else 30L) * 24L * 60L * 60L * 1000L
        val subId = govDao.getSubscriptionForUser(userId)?.id ?: SecurityUtils.newUuid()
        db.withTransaction {
            govDao.insertSubscription(
                SubscriptionEntity(
                    id = subId,
                    userId = userId,
                    planCode = planCode,
                    billingCycle = billingCycle,
                    status = "ACTIVE",
                    startedAt = now,
                    renewsAt = now + durationMs,
                    graceEndsAt = now + durationMs + 5L * 24L * 60L * 60L * 1000L,
                    updatedAt = now
                )
            )
            govDao.insertSubscriptionPayment(
                SubscriptionPaymentEntity(
                    id = SecurityUtils.newUuid(),
                    userId = userId,
                    subscriptionId = subId,
                    planCode = planCode,
                    billingCycle = billingCycle,
                    amountMinor = amountMinor,
                    provider = provider,
                    reference = reference,
                    verificationStatus = "VERIFIED",
                    createdAt = now
                )
            )
            if (businessId != null) {
                govDao.insertNotification(
                    NotificationEntity(
                        id = SecurityUtils.newUuid(),
                        businessId = businessId,
                        type = "SUBSCRIPTION",
                        title = "Subscription Activated",
                        message = "$planCode ($billingCycle) is now active.",
                        referenceId = reference
                    )
                )
            }
        }
    }

    fun observeUser(userId: String): Flow<UserEntity?> = authDao.observeUserById(userId)
    fun observeBusinesses(userId: String): Flow<List<BusinessEntity>> = authDao.observeBusinessesForOwner(userId)
    fun observeBusiness(businessId: String): Flow<BusinessEntity?> = authDao.observeBusiness(businessId)
    fun observeBranches(businessId: String): Flow<List<BranchEntity>> = authDao.observeBranches(businessId)
    fun observeSettings(businessId: String): Flow<BusinessSettingsEntity?> = authDao.observeBusinessSettings(businessId)
    fun observeMembers(businessId: String): Flow<List<BusinessMemberEntity>> = authDao.observeMembers(businessId)
    fun observeRoles(): Flow<List<RoleEntity>> = authDao.observeRoles()
    fun observePlans(): Flow<List<SubscriptionPlanEntity>> = govDao.observeSubscriptionPlans()
    fun observeSubscription(userId: String): Flow<SubscriptionEntity?> = govDao.observeSubscriptionForUser(userId)
    fun observeSubscriptionPayments(userId: String): Flow<List<SubscriptionPaymentEntity>> = govDao.observeSubscriptionPayments(userId)
    fun observeNotifications(businessId: String): Flow<List<NotificationEntity>> = govDao.observeNotifications(businessId)
    fun observeUnreadCount(businessId: String): Flow<Int> = govDao.observeUnreadNotificationCount(businessId)
    fun observeAuditLogs(businessId: String): Flow<List<AuditLogEntity>> = govDao.observeAuditLogs(businessId)
    fun observePendingSyncCount(businessId: String): Flow<Int> = govDao.observePendingSyncCount(businessId)

    suspend fun markNotificationRead(id: String, businessId: String) = govDao.markNotificationRead(id, businessId)
    suspend fun markAllNotificationsRead(businessId: String) = govDao.markAllNotificationsRead(businessId)
}
