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
import com.example.data.remote.AccountCloudState
import com.example.data.remote.FirestoreSyncService
import com.google.firebase.auth.FirebaseUser
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class AuthBusinessRepository(
    private val db: IbKhaDatabase,
    private val prefs: UserPreferencesStore,
    private val firestoreSync: FirestoreSyncService? = null,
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

    private suspend fun enqueue(
        businessId: String,
        tableName: String,
        recordId: String,
        operation: String,
        payloadJson: String
    ) {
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

        govDao.insertSubscriptionPlans(com.example.core.security.SubscriptionEntitlements.defaultPlans())
    }

    suspend fun upsertLocalUserAccount(
        userId: String,
        fullName: String,
        email: String,
        phone: String = "",
        avatarUri: String? = null,
        emailVerified: Boolean = true
    ): Result<UserEntity> {
        val normalizedEmail = email.trim().lowercase()
        if (userId.isBlank()) return Result.failure(IllegalArgumentException("User ID is required"))
        if (!SecurityUtils.isValidEmail(normalizedEmail)) return Result.failure(IllegalArgumentException("Enter a valid email address"))
        val cleanName = fullName.trim().ifBlank { normalizedEmail.substringBefore("@") }

        val existing = authDao.getUserById(userId)
        val user = if (existing == null) {
            UserEntity(
                id = userId,
                fullName = cleanName,
                email = normalizedEmail,
                phone = phone.trim(),
                passwordHash = "",
                avatarUri = avatarUri,
                emailVerified = emailVerified,
                syncStatus = "SYNCED"
            )
        } else {
            existing.copy(
                fullName = existing.fullName.ifBlank { cleanName },
                email = normalizedEmail,
                phone = existing.phone.ifBlank { phone.trim() },
                avatarUri = existing.avatarUri ?: avatarUri,
                emailVerified = existing.emailVerified || emailVerified,
                updatedAt = System.currentTimeMillis()
            )
        }

        val now = System.currentTimeMillis()
        db.withTransaction {
            seedReferenceDataIfNeeded()
            authDao.insertUser(user)
            if (govDao.getSubscriptionForUser(user.id) == null) {
                govDao.insertSubscription(
                    SubscriptionEntity(
                        id = user.id,
                        userId = user.id,
                        planCode = "FREE",
                        billingCycle = "MONTHLY",
                        status = "ACTIVE",
                        startedAt = now,
                        renewsAt = now + 365L * 24 * 60 * 60 * 1000,
                        syncStatus = "SYNCED"
                    )
                )
            }
        }
        prefs.setSession(user.id, suspended = false)
        return Result.success(user)
    }

    suspend fun syncFirebaseGoogleUser(
        firebaseUser: FirebaseUser,
        onCloudError: (String) -> Unit = {}
    ): Result<UserEntity> {
        val email = firebaseUser.email?.trim()?.lowercase()
            ?: return Result.failure(IllegalStateException("Account has no email address"))
        val pendingName = com.example.core.auth.GoogleAuthHelper.peekPendingFullName(email)
        val displayName = firebaseUser.displayName?.trim()?.takeIf { it.isNotBlank() }
            ?: pendingName
            ?: email.substringBefore("@")

        val localRes = upsertLocalUserAccount(
            userId = firebaseUser.uid,
            fullName = displayName,
            email = email,
            phone = firebaseUser.phoneNumber.orEmpty(),
            avatarUri = firebaseUser.photoUrl?.toString(),
            emailVerified = firebaseUser.isEmailVerified
        )
        if (localRes.isFailure) return localRes

        firestoreSync?.syncUserProfileAndEnsureFreeSub(firebaseUser)
            ?.onSuccess { suspended ->
                prefs.setAccountSuspended(suspended)
                com.example.core.auth.GoogleAuthHelper.clearPendingFullName()
            }
            ?.onFailure { err -> onCloudError(err.message ?: "Could not sync account to Firebase") }
        firestoreSync?.pullAllForUser(firebaseUser.uid, firebaseUser)
            ?.onFailure { err -> onCloudError(err.message ?: "Could not restore cloud data from Firebase") }

        val refreshed = authDao.getUserById(firebaseUser.uid) ?: localRes.getOrThrow()
        ensureActiveBusinessSelected(refreshed.id)
        return Result.success(refreshed)
    }

    suspend fun resolveCloudBusinessesFast(
        firebaseUser: FirebaseUser
    ): Result<Pair<Int, Int>> {
        val email = firebaseUser.email?.trim()?.lowercase()
            ?: return Result.success(0 to 0)
        val pendingName = com.example.core.auth.GoogleAuthHelper.peekPendingFullName(email)
        val displayName = firebaseUser.displayName?.trim()?.takeIf { it.isNotBlank() }
            ?: pendingName
            ?: email.substringBefore("@")
        val localRes = upsertLocalUserAccount(
            userId = firebaseUser.uid,
            fullName = displayName,
            email = email,
            phone = firebaseUser.phoneNumber.orEmpty(),
            avatarUri = firebaseUser.photoUrl?.toString(),
            emailVerified = firebaseUser.isEmailVerified
        )
        if (localRes.isFailure) return Result.failure(localRes.exceptionOrNull()!!)

        val fastRes = firestoreSync?.resolveAccessibleBusinessesFast(firebaseUser)
            ?: Result.success(0 to 0)
        ensureActiveBusinessSelected(firebaseUser.uid)
        return fastRes
    }

    suspend fun refreshStaffClaims(firebaseUser: FirebaseUser?): Result<Int> {
        if (firebaseUser == null) return Result.success(0)
        val claimRes = firestoreSync?.claimStaffInvites(firebaseUser) ?: Result.success(0)
        firestoreSync?.pullAllForUser(firebaseUser.uid, firebaseUser)
        ensureActiveBusinessSelected(firebaseUser.uid)
        return claimRes
    }

    suspend fun ensureActiveBusinessSelected(userId: String): String? {
        val email = authDao.getUserById(userId)?.email.orEmpty()
        val businesses = authDao.getAccessibleBusinesses(userId, email)
        if (businesses.isEmpty()) return null
        val currentPrefBiz = prefs.preferencesFlow.first().activeBusinessId
        val chosen = businesses.firstOrNull { it.id == currentPrefBiz } ?: businesses.first()
        val branch = authDao.getDefaultBranch(chosen.id)
        if (currentPrefBiz != chosen.id || branch != null) {
            prefs.setActiveBusiness(chosen.id, branch?.id)
        }
        return chosen.id
    }

    suspend fun hasBusinessesForUser(userId: String): Boolean {
        val email = authDao.getUserById(userId)?.email.orEmpty()
        return authDao.getAccessibleBusinesses(userId, email).isNotEmpty()
    }

    suspend fun hasPinConfigured(userId: String): Boolean {
        return !authDao.getUserById(userId)?.pinHash.isNullOrBlank()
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
        firestoreSync?.pushUserProfileUpdate(updated)?.onSuccess {
            authDao.updateUser(updated.copy(syncStatus = "SYNCED"))
        }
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
        prefs.setSession(null, suspended = false)
    }

    suspend fun touchUserPresence(userId: String) {
        firestoreSync?.touchUserPresence(userId)
    }

    suspend fun setAccountSuspended(suspended: Boolean) {
        prefs.setAccountSuspended(suspended)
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
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        val maxBiz = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(ent.limits.maxBusinesses)
        if (existing.size >= maxBiz) {
            val message = if (ent.downgradedToFree) {
                "Your ${ent.rawPlanCode} plan expired and reverted to Free limits ($maxBiz business). Renew your subscription to add more businesses."
            } else {
                "Your ${ent.effectivePlan.name} allows up to $maxBiz business(es). Upgrade to add more."
            }
            return Result.failure(IllegalStateException(message))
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
            ownerName = ownerName.trim().ifBlank { "Owner" },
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
            staffName = business.ownerName,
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

        val businessPayload = buildJsonObject {
            put("ownerUserId", business.ownerUserId)
            put("name", business.name)
            put("category", business.category)
            if (!business.logoUri.isNullOrBlank()) put("logoUri", business.logoUri)
            put("ownerName", business.ownerName)
            put("phone", business.phone)
            put("email", business.email)
            put("address", business.address)
            put("country", business.country)
            put("currencyCode", business.currencyCode)
            put("openingDate", business.openingDate)
            put("taxRatePercent", business.taxRatePercent)
            put("taxEnabled", business.taxEnabled)
        }.toString()

        val branchPayload = buildJsonObject {
            put("businessId", businessId)
            put("name", mainBranch.name)
            put("address", mainBranch.address)
            put("phone", mainBranch.phone)
            put("defaultBranch", mainBranch.isDefault)
        }.toString()

        val settingsPayload = buildJsonObject {
            put("businessId", businessId)
            put("lowStockAlertEnabled", settings.lowStockAlertEnabled)
            put("expiryAlertDays", settings.expiryAlertDays)
            put("overdueDebtAlertEnabled", settings.overdueDebtAlertEnabled)
            put("receiptFooter", settings.receiptFooter)
            put("enableWholesalePricing", settings.enableWholesalePricing)
            put("allowNegativeStock", settings.allowNegativeStock)
            put("dailySalesTargetMinor", settings.dailySalesTargetMinor.coerceAtLeast(0L))
            put("monthlySalesTargetMinor", settings.monthlySalesTargetMinor.coerceAtLeast(0L))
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

            enqueue(businessId, "businesses", businessId, "UPSERT", businessPayload)
            enqueue(businessId, "branches", mainBranch.id, "UPSERT", branchPayload)
            enqueue(businessId, "business_settings", settings.id, "UPSERT", settingsPayload)
            enqueue(businessId, "business_members", ownerMember.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("userId", ownerUserId)
                put("staffName", ownerMember.staffName)
                put("staffEmail", ownerMember.staffEmail)
                put("staffPhone", ownerMember.staffPhone)
                put("roleCode", ownerMember.roleCode)
                put("branchId", branchId)
                put("active", ownerMember.isActive)
            }.toString())
            defaultCategories.forEach { cat ->
                enqueue(businessId, "categories", cat.id, "UPSERT", buildJsonObject {
                    put("businessId", businessId)
                    put("name", cat.name)
                    put("description", cat.description)
                }.toString())
            }
            defaultExpenseCats.forEach { expCat ->
                enqueue(businessId, "expense_categories", expCat.id, "UPSERT", buildJsonObject {
                    put("businessId", businessId)
                    put("name", expCat.name)
                    put("iconKey", expCat.iconKey)
                }.toString())
            }
            enqueue(businessId, "audit_logs", auditLog.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("actorName", auditLog.actorName)
                put("actorRole", auditLog.actorRole)
                put("action", auditLog.action)
                put("entityType", auditLog.entityType)
                put("entityId", auditLog.entityId)
                put("details", auditLog.details)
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

    suspend fun switchBranch(businessId: String, branchId: String) {
        prefs.setActiveBusiness(businessId, branchId)
    }

    suspend fun updateBusinessSettings(
        business: BusinessEntity,
        settings: BusinessSettingsEntity
    ) {
        val now = System.currentTimeMillis()
        val updatedBiz = business.copy(
            name = business.name.trim().ifBlank { "My Business" },
            category = business.category.trim().ifBlank { "General" },
            phone = business.phone.trim(),
            email = business.email.trim(),
            address = business.address.trim(),
            taxRatePercent = business.taxRatePercent.coerceIn(0.0, 100.0),
            updatedAt = now,
            syncStatus = "PENDING"
        )
        val updatedSet = settings.copy(
            receiptFooter = settings.receiptFooter.trim().take(300),
            dailySalesTargetMinor = settings.dailySalesTargetMinor.coerceAtLeast(0L),
            monthlySalesTargetMinor = settings.monthlySalesTargetMinor.coerceAtLeast(0L),
            updatedAt = now,
            syncStatus = "PENDING"
        )
        db.withTransaction {
            authDao.updateBusiness(updatedBiz)
            authDao.insertBusinessSettings(updatedSet)
            enqueue(
                businessId = updatedBiz.id,
                tableName = "businesses",
                recordId = updatedBiz.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("ownerUserId", updatedBiz.ownerUserId)
                    put("name", updatedBiz.name)
                    put("category", updatedBiz.category)
                    put("logoUri", updatedBiz.logoUri ?: "")
                    put("ownerName", updatedBiz.ownerName.ifBlank { "Owner" })
                    put("phone", updatedBiz.phone)
                    put("email", updatedBiz.email)
                    put("address", updatedBiz.address)
                    put("country", updatedBiz.country)
                    put("currencyCode", updatedBiz.currencyCode)
                    put("openingDate", updatedBiz.openingDate)
                    put("taxRatePercent", updatedBiz.taxRatePercent)
                    put("taxEnabled", updatedBiz.taxEnabled)
                }.toString()
            )
            enqueue(
                businessId = updatedBiz.id,
                tableName = "business_settings",
                recordId = updatedSet.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", updatedSet.businessId)
                    put("lowStockAlertEnabled", updatedSet.lowStockAlertEnabled)
                    put("expiryAlertDays", updatedSet.expiryAlertDays)
                    put("overdueDebtAlertEnabled", updatedSet.overdueDebtAlertEnabled)
                    put("receiptFooter", updatedSet.receiptFooter)
                    put("enableWholesalePricing", updatedSet.enableWholesalePricing)
                    put("allowNegativeStock", updatedSet.allowNegativeStock)
                    put("dailySalesTargetMinor", updatedSet.dailySalesTargetMinor)
                    put("monthlySalesTargetMinor", updatedSet.monthlySalesTargetMinor)
                }.toString()
            )
        }
        onScheduleSync()
    }

    suspend fun addBranch(businessId: String, name: String, address: String, phone: String): Result<Unit> {
        if (name.isBlank()) return Result.failure(IllegalArgumentException("Branch name is required"))
        val biz = authDao.getBusiness(businessId)
        val sub = biz?.let { govDao.getSubscriptionForUser(it.ownerUserId) }
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        val maxBranches = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(ent.limits.maxBranches)
        val currentBranches = authDao.countBranches(businessId)
        if (currentBranches >= maxBranches) {
            val message = if (ent.downgradedToFree) {
                "Your ${ent.rawPlanCode} plan expired and reverted to Free limits ($maxBranches branch). Renew your subscription to add more branches."
            } else {
                "Branch limit ($maxBranches) reached on your ${ent.effectivePlan.name}. Upgrade to add more branches."
            }
            return Result.failure(IllegalStateException(message))
        }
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
                    put("businessId", businessId)
                    put("name", branch.name)
                    put("address", branch.address)
                    put("phone", branch.phone)
                    put("defaultBranch", branch.isDefault)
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
        actorName: String,
        pinCode: String = "",
        actorRole: String = "OWNER",
        linkedUserId: String? = null
    ): Result<Unit> {
        if (staffName.isBlank()) return Result.failure(IllegalArgumentException("Staff name is required"))
        val normalizedEmail = staffEmail.trim().lowercase()
        if (normalizedEmail.isNotBlank() && !SecurityUtils.isValidEmail(normalizedEmail)) {
            return Result.failure(IllegalArgumentException("Enter a valid staff email address"))
        }
        val cleanPin = pinCode.trim()
        if (cleanPin.isNotEmpty() && (cleanPin.length !in 4..6 || !cleanPin.all { it.isDigit() })) {
            return Result.failure(IllegalArgumentException("Operator PIN must be 4 to 6 digits"))
        }
        val pinHash = if (cleanPin.isNotEmpty()) SecurityUtils.sha256Hex(cleanPin) else null
        val cleanLinkedUid = linkedUserId?.trim()?.takeIf { it.isNotEmpty() }

        val biz = authDao.getBusiness(businessId)
        val sub = biz?.let { govDao.getSubscriptionForUser(it.ownerUserId) }
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        val maxStaff = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(ent.limits.maxStaff)
        val currentStaff = authDao.countMembers(businessId)
        if (currentStaff >= maxStaff) {
            val message = if (ent.downgradedToFree) {
                "Your ${ent.rawPlanCode} plan expired and reverted to Free limits ($maxStaff staff). Renew your subscription to add more team members."
            } else {
                "Staff limit ($maxStaff) reached on your ${ent.effectivePlan.name}. Upgrade to add more staff."
            }
            return Result.failure(IllegalStateException(message))
        }
        val member = BusinessMemberEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            userId = cleanLinkedUid,
            staffName = staffName.trim(),
            staffEmail = normalizedEmail,
            staffPhone = staffPhone.trim(),
            roleCode = roleCode,
            branchId = branchId,
            pinCodeHash = pinHash
        )
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = actorName,
            actorRole = actorRole,
            action = "STAFF_ADDED",
            entityType = "business_members",
            entityId = member.id,
            details = if (cleanLinkedUid != null) {
                "Added ${member.staffName} as $roleCode with login account"
            } else {
                "Added ${member.staffName} as $roleCode"
            }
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
                    put("businessId", businessId)
                    if (cleanLinkedUid != null) put("userId", cleanLinkedUid)
                    put("staffName", member.staffName)
                    put("staffEmail", member.staffEmail)
                    put("staffPhone", member.staffPhone)
                    put("roleCode", member.roleCode)
                    if (!branchId.isNullOrBlank()) put("branchId", branchId)
                    if (!pinHash.isNullOrBlank()) put("operatorPinHash", pinHash)
                    put("active", member.isActive)
                }.toString()
            )
            enqueue(
                businessId = businessId,
                tableName = "audit_logs",
                recordId = audit.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", businessId)
                    put("actorName", audit.actorName)
                    put("actorRole", audit.actorRole)
                    put("action", audit.action)
                    put("entityType", audit.entityType)
                    put("entityId", audit.entityId)
                    put("details", audit.details)
                }.toString()
            )
        }
        if (cleanLinkedUid != null && biz != null) {
            firestoreSync?.syncStaffAccessGrant(
                businessId = businessId,
                ownerUserId = biz.ownerUserId,
                staffUid = cleanLinkedUid,
                memberId = member.id,
                roleCode = roleCode,
                branchId = branchId,
                active = true
            )
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    suspend fun updateStaffMember(
        businessId: String,
        memberId: String,
        staffName: String,
        staffEmail: String,
        staffPhone: String,
        roleCode: String,
        branchId: String?,
        pinCode: String = "",
        clearPin: Boolean = false,
        actorName: String,
        actorRole: String = "OWNER"
    ): Result<Unit> {
        if (staffName.isBlank()) return Result.failure(IllegalArgumentException("Staff name is required"))
        val existing = authDao.getMember(memberId, businessId)
            ?: return Result.failure(IllegalStateException("Staff member not found"))
        val normalizedEmail = staffEmail.trim().lowercase()
        if (normalizedEmail.isNotBlank() && !SecurityUtils.isValidEmail(normalizedEmail)) {
            return Result.failure(IllegalArgumentException("Enter a valid staff email address"))
        }
        val cleanPin = pinCode.trim()
        if (cleanPin.isNotEmpty() && (cleanPin.length !in 4..6 || !cleanPin.all { it.isDigit() })) {
            return Result.failure(IllegalArgumentException("Operator PIN must be 4 to 6 digits"))
        }
        val nextPinHash = when {
            cleanPin.isNotEmpty() -> SecurityUtils.sha256Hex(cleanPin)
            clearPin -> null
            else -> existing.pinCodeHash
        }
        val emailChanged = !normalizedEmail.equals(existing.staffEmail, ignoreCase = true)
        val nextLinkedUid = if (emailChanged) null else existing.userId

        val updated = existing.copy(
            userId = nextLinkedUid,
            staffName = staffName.trim(),
            staffEmail = normalizedEmail,
            staffPhone = staffPhone.trim(),
            roleCode = roleCode,
            branchId = branchId,
            pinCodeHash = nextPinHash,
            updatedAt = System.currentTimeMillis(),
            syncStatus = "PENDING"
        )
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = actorName,
            actorRole = actorRole,
            action = "STAFF_UPDATED",
            entityType = "business_members",
            entityId = memberId,
            details = "Updated ${updated.staffName} ($roleCode)"
        )
        db.withTransaction {
            authDao.updateMember(updated)
            govDao.insertAuditLog(audit)
            enqueue(
                businessId = businessId,
                tableName = "business_members",
                recordId = memberId,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", businessId)
                    if (!nextLinkedUid.isNullOrBlank()) put("userId", nextLinkedUid)
                    put("staffName", updated.staffName)
                    put("staffEmail", updated.staffEmail)
                    put("staffPhone", updated.staffPhone)
                    put("roleCode", updated.roleCode)
                    if (!branchId.isNullOrBlank()) put("branchId", branchId)
                    if (clearPin || !nextPinHash.isNullOrBlank()) {
                        put("operatorPinHash", nextPinHash ?: "")
                    }
                    put("active", updated.isActive)
                }.toString()
            )
            enqueue(
                businessId = businessId,
                tableName = "audit_logs",
                recordId = audit.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", businessId)
                    put("actorName", audit.actorName)
                    put("actorRole", audit.actorRole)
                    put("action", audit.action)
                    put("entityType", audit.entityType)
                    put("entityId", audit.entityId)
                    put("details", audit.details)
                }.toString()
            )
        }
        val biz = authDao.getBusiness(businessId)
        if (biz != null) {
            if (emailChanged && !existing.userId.isNullOrBlank()) {
                firestoreSync?.deleteStaffAccessGrant(businessId, existing.userId)
            } else if (!updated.userId.isNullOrBlank()) {
                firestoreSync?.syncStaffAccessGrant(
                    businessId = businessId,
                    ownerUserId = biz.ownerUserId,
                    staffUid = updated.userId,
                    memberId = memberId,
                    roleCode = updated.roleCode,
                    branchId = updated.branchId,
                    active = updated.isActive
                )
            }
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    suspend fun toggleStaffActive(
        businessId: String,
        memberId: String,
        active: Boolean,
        actorName: String,
        actorRole: String = "OWNER"
    ): Result<Unit> {
        val existing = authDao.getMember(memberId, businessId)
            ?: return Result.failure(IllegalStateException("Staff member not found"))
        if (existing.roleCode == "OWNER" && !active) {
            return Result.failure(IllegalArgumentException("The business owner cannot be disabled"))
        }
        val updated = existing.copy(
            isActive = active,
            updatedAt = System.currentTimeMillis(),
            syncStatus = "PENDING"
        )
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = actorName,
            actorRole = actorRole,
            action = "STAFF_STATUS_CHANGED",
            entityType = "business_members",
            entityId = memberId,
            details = "${if (active) "Enabled" else "Disabled"} ${updated.staffName}"
        )
        db.withTransaction {
            authDao.updateMember(updated)
            govDao.insertAuditLog(audit)
            enqueue(
                businessId = businessId,
                tableName = "business_members",
                recordId = memberId,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", businessId)
                    if (!updated.userId.isNullOrBlank()) put("userId", updated.userId)
                    put("staffName", updated.staffName)
                    put("staffEmail", updated.staffEmail)
                    put("staffPhone", updated.staffPhone)
                    put("roleCode", updated.roleCode)
                    if (!updated.branchId.isNullOrBlank()) put("branchId", updated.branchId)
                    if (!updated.pinCodeHash.isNullOrBlank()) put("operatorPinHash", updated.pinCodeHash)
                    put("active", active)
                }.toString()
            )
            enqueue(
                businessId = businessId,
                tableName = "audit_logs",
                recordId = audit.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", businessId)
                    put("actorName", audit.actorName)
                    put("actorRole", audit.actorRole)
                    put("action", audit.action)
                    put("entityType", audit.entityType)
                    put("entityId", audit.entityId)
                    put("details", audit.details)
                }.toString()
            )
        }
        val biz = authDao.getBusiness(businessId)
        if (biz != null && !updated.userId.isNullOrBlank()) {
            firestoreSync?.syncStaffAccessGrant(
                businessId = businessId,
                ownerUserId = biz.ownerUserId,
                staffUid = updated.userId,
                memberId = memberId,
                roleCode = updated.roleCode,
                branchId = updated.branchId,
                active = active
            )
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    suspend fun deleteStaffMember(
        businessId: String,
        memberId: String,
        actorName: String,
        actorRole: String = "OWNER"
    ): Result<Unit> {
        val existing = authDao.getMember(memberId, businessId)
            ?: return Result.failure(IllegalStateException("Staff member not found"))
        if (existing.roleCode == "OWNER") {
            return Result.failure(IllegalArgumentException("The business owner cannot be removed"))
        }
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = actorName,
            actorRole = actorRole,
            action = "STAFF_REMOVED",
            entityType = "business_members",
            entityId = memberId,
            details = "Removed ${existing.staffName} (${existing.roleCode})"
        )
        db.withTransaction {
            authDao.deleteMember(memberId, businessId)
            govDao.insertAuditLog(audit)
            enqueue(
                businessId = businessId,
                tableName = "business_members",
                recordId = memberId,
                operation = "DELETE",
                payloadJson = "{}"
            )
            enqueue(
                businessId = businessId,
                tableName = "audit_logs",
                recordId = audit.id,
                operation = "UPSERT",
                payloadJson = buildJsonObject {
                    put("businessId", businessId)
                    put("actorName", audit.actorName)
                    put("actorRole", audit.actorRole)
                    put("action", audit.action)
                    put("entityType", audit.entityType)
                    put("entityId", audit.entityId)
                    put("details", audit.details)
                }.toString()
            )
        }
        if (!existing.userId.isNullOrBlank()) {
            firestoreSync?.deleteStaffAccessGrant(businessId, existing.userId)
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
        provider: String = "PAYVESSEL",
        reference: String,
        trackingReference: String? = null,
        virtualAccountNumber: String? = null,
        virtualBankName: String? = null,
        virtualAccountName: String? = null,
        accountExpiresAt: String? = null,
        enqueuePaymentSync: Boolean = true
    ): SubscriptionPaymentEntity {
        val existingSub = govDao.getSubscriptionForUser(userId)
        val subId = existingSub?.id ?: userId
        val now = System.currentTimeMillis()
        val durationDays = if (billingCycle == "ANNUAL") 365L else 30L
        val normalizedProvider = if (provider.equals("MANUAL", ignoreCase = true)) "MANUAL" else "PAYVESSEL"
        val canonicalPaymentId = "pay_${reference.replace(Regex("[^a-zA-Z0-9_-]"), "_").take(100)}"
        val payment = SubscriptionPaymentEntity(
            id = canonicalPaymentId,
            userId = userId,
            subscriptionId = subId,
            planCode = planCode,
            billingCycle = billingCycle,
            amountMinor = amountMinor,
            provider = normalizedProvider,
            reference = reference,
            verificationStatus = "PENDING_WEBHOOK",
            createdAt = now
        )
        db.withTransaction {
            govDao.insertSubscriptionPayment(payment)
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
            if (enqueuePaymentSync) {
                enqueue(
                    businessId = businessId ?: userId,
                    tableName = "subscription_payments",
                    recordId = payment.id,
                    operation = "UPSERT",
                    payloadJson = buildJsonObject {
                        put("userId", userId)
                        put("subscriptionId", subId)
                        put("planCode", planCode)
                        put("billingCycle", billingCycle)
                        put("amountMinor", amountMinor)
                        put("provider", normalizedProvider)
                        put("reference", reference)
                        if (!trackingReference.isNullOrBlank()) put("trackingReference", trackingReference)
                        if (!virtualAccountNumber.isNullOrBlank()) put("virtualAccountNumber", virtualAccountNumber)
                        if (!virtualBankName.isNullOrBlank()) put("virtualBankName", virtualBankName)
                        if (!virtualAccountName.isNullOrBlank()) put("virtualAccountName", virtualAccountName)
                        if (!accountExpiresAt.isNullOrBlank()) put("accountExpiresAt", accountExpiresAt)
                        put("verificationStatus", "PENDING_WEBHOOK")
                    }.toString()
                )
            }
            if (businessId != null) {
                val notif = NotificationEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    type = "SUBSCRIPTION",
                    title = "PayVessel Payment Initiated",
                    message = "PayVessel reference $reference submitted for $planCode ($billingCycle). Complete bank transfer and verify payment.",
                    referenceId = reference
                )
                govDao.insertNotification(notif)
                enqueue(
                    businessId = businessId,
                    tableName = "notifications",
                    recordId = notif.id,
                    operation = "UPSERT",
                    payloadJson = buildJsonObject {
                        put("businessId", businessId)
                        put("type", notif.type)
                        put("title", notif.title)
                        put("message", notif.message)
                        put("referenceId", reference)
                        put("read", notif.isRead)
                    }.toString()
                )
            }
        }
        onScheduleSync()
        return payment
    }

    suspend fun refreshCloudBillingStatus(userId: String, firebaseUser: FirebaseUser? = null): Result<Int> {
        return firestoreSync?.pullAllForUser(userId, firebaseUser) ?: Result.success(0)
    }

    suspend fun activateSubscriptionLocalForTesting(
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
        val subId = govDao.getSubscriptionForUser(userId)?.id ?: userId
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

    suspend fun submitSupportTicket(
        userId: String,
        businessId: String?,
        userEmail: String,
        subject: String,
        message: String,
        priority: String
    ): Result<Unit> {
        return firestoreSync?.submitSupportTicket(userId, businessId, userEmail, subject, message, priority)
            ?: Result.failure(IllegalStateException("Cloud service unavailable offline"))
    }

    fun observeCloudAccountState(
        userId: String,
        activeBusinessIdProvider: () -> String?
    ): Flow<AccountCloudState> {
        return firestoreSync?.observeAccountAndBilling(userId, activeBusinessIdProvider) ?: emptyFlow()
    }

    fun observeUser(userId: String): Flow<UserEntity?> = authDao.observeUserById(userId)

    @OptIn(ExperimentalCoroutinesApi::class)
    fun observeBusinesses(userId: String): Flow<List<BusinessEntity>> =
        authDao.observeUserById(userId).flatMapLatest { user ->
            authDao.observeAccessibleBusinesses(userId, user?.email.orEmpty())
        }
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
