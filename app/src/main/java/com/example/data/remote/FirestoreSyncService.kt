package com.example.data.remote

import androidx.room.withTransaction
import com.example.core.firebase.FirebaseErrorHandler
import com.example.core.firebase.OperationType
import com.example.core.security.SecurityUtils
import com.example.data.local.IbKhaDatabase
import com.example.data.local.entity.NotificationEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SyncQueueEntity
import com.example.data.local.entity.UserEntity
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull

sealed class SyncOutcome {
    data class Success(val syncedCount: Int) : SyncOutcome()
    data object NotAuthenticatedOfflineMode : SyncOutcome()
    data class Failure(val reason: String) : SyncOutcome()
}

data class AccountCloudState(
    val suspended: Boolean = false,
    val announcementCount: Int = 0
)

class FirestoreSyncService(
    private val db: IbKhaDatabase,
    private val firestore: FirebaseFirestore
) {
    private val authDao = db.authBusinessDao()
    private val invDao = db.inventorySalesDao()
    private val debtDao = db.debtFinanceDao()
    private val govDao = db.governanceSyncDao()
    private val jsonParser = Json { ignoreUnknownKeys = true }

    private fun unwrapFirestoreException(e: Throwable): FirebaseFirestoreException? =
        generateSequence(e) { it.cause }.filterIsInstance<FirebaseFirestoreException>().firstOrNull()

    suspend fun syncUserProfileAndEnsureFreeSub(firebaseUser: FirebaseUser): Result<Boolean> =
        withContext(Dispatchers.IO) {
            val uid = firebaseUser.uid
            val email = firebaseUser.email?.trim()?.lowercase()
                ?: return@withContext Result.failure(IllegalStateException("Google account has no email address"))
            val displayName = (firebaseUser.displayName?.trim()?.takeIf { it.isNotBlank() }
                ?: email.substringBefore("@")).take(120)
            val phone = firebaseUser.phoneNumber?.trim().orEmpty().take(40)
            val photoUrl = firebaseUser.photoUrl?.toString()?.takeIf { it.isNotBlank() }?.take(500)

            try {
                val userRef = firestore.collection("users").document(uid)
                val userSnap = userRef.get().await()
                val existingLocal = authDao.getUserById(uid)
                val effectivePhone = (existingLocal?.phone?.takeIf { it.isNotBlank() } ?: phone).take(40)
                val effectiveName = (existingLocal?.fullName?.takeIf { it.isNotBlank() } ?: displayName).take(120).ifBlank { "Owner" }
                val effectiveAvatar = (existingLocal?.avatarUri?.takeIf { it.isNotBlank() } ?: photoUrl)?.take(500)
                var isSuspended = false

                if (!userSnap.exists()) {
                    val createPayload = mutableMapOf<String, Any?>(
                        "userId" to uid,
                        "fullName" to effectiveName,
                        "email" to email.take(200),
                        "phone" to effectivePhone,
                        "avatarUri" to effectiveAvatar,
                        "emailVerified" to firebaseUser.isEmailVerified,
                        "suspended" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    ).filterValues { it != null }
                    userRef.set(createPayload).await()
                } else {
                    isSuspended = userSnap.getBoolean("suspended") == true
                    val updatePayload = mutableMapOf<String, Any?>(
                        "fullName" to (userSnap.getString("fullName")?.takeIf { it.isNotBlank() } ?: effectiveName).take(120),
                        "phone" to (userSnap.getString("phone")?.takeIf { it.isNotBlank() } ?: effectivePhone).take(40),
                        "avatarUri" to (userSnap.getString("avatarUri")?.takeIf { it.isNotBlank() } ?: effectiveAvatar)?.take(500),
                        "emailVerified" to (firebaseUser.isEmailVerified || userSnap.getBoolean("emailVerified") == true),
                        "updatedAt" to FieldValue.serverTimestamp()
                    ).filterValues { it != null }
                    userRef.update(updatePayload).await()
                }

                // Ensure subscription document exists for user
                val subQuery = firestore.collection("subscriptions")
                    .whereEqualTo("userId", uid)
                    .limit(1)
                    .get()
                    .await()
                if (subQuery.isEmpty) {
                    val now = System.currentTimeMillis()
                    val renewsAt = now + 365L * 24 * 60 * 60 * 1000
                    val subPayload = mapOf(
                        "userId" to uid,
                        "planCode" to "FREE",
                        "billingCycle" to "MONTHLY",
                        "status" to "ACTIVE",
                        "startedAt" to now,
                        "renewsAt" to renewsAt,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                    firestore.collection("subscriptions").document(uid).set(subPayload).await()
                    govDao.insertSubscription(
                        SubscriptionEntity(
                            id = uid,
                            userId = uid,
                            planCode = "FREE",
                            billingCycle = "MONTHLY",
                            status = "ACTIVE",
                            startedAt = now,
                            renewsAt = renewsAt,
                            syncStatus = "SYNCED"
                        )
                    )
                } else {
                    val subDoc = subQuery.documents.first()
                    govDao.insertSubscription(FirestoreMappers.toSubscription(subDoc, uid))
                }
                Result.success(isSuspended)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                FirebaseErrorHandler.handleFirestoreError(e, OperationType.WRITE, "users/$uid")
                Result.failure(e)
            }
        }

    suspend fun pushUserProfileUpdate(user: UserEntity): Result<Unit> = withContext(Dispatchers.IO) {
        try {
            val userRef = firestore.collection("users").document(user.id)
            val snap = userRef.get().await()
            val safeName = user.fullName.trim().ifBlank { "Owner" }.take(120)
            val safePhone = user.phone.trim().take(40)
            val safeAvatar = user.avatarUri?.takeIf { it.isNotBlank() }?.take(500)
            if (!snap.exists()) {
                val createMap = mutableMapOf<String, Any?>(
                    "userId" to user.id,
                    "fullName" to safeName,
                    "email" to user.email.trim().take(200),
                    "phone" to safePhone,
                    "avatarUri" to safeAvatar,
                    "emailVerified" to user.emailVerified,
                    "suspended" to false,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                userRef.set(createMap).await()
            } else {
                val updateMap = mutableMapOf<String, Any?>(
                    "fullName" to safeName,
                    "phone" to safePhone,
                    "avatarUri" to safeAvatar,
                    "emailVerified" to user.emailVerified,
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                userRef.update(updateMap).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            FirebaseErrorHandler.handleFirestoreError(e, OperationType.UPDATE, "users/${user.id}")
            Result.failure(e)
        }
    }

    suspend fun pushSyncQueueItem(item: SyncQueueEntity, ownerUserId: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            val path = "${item.tableName}/${item.recordId}"
            try {
                val docRef = firestore.collection(item.tableName).document(item.recordId)
                if (item.operation == "DELETE") {
                    docRef.delete().await()
                    return@withContext Result.success(Unit)
                }

                val json = runCatching {
                    jsonParser.parseToJsonElement(item.payloadJson).jsonObject
                }.getOrElse {
                    return@withContext Result.failure(IllegalArgumentException("Invalid sync payload for $path"))
                }

                val createMap = buildCreatePayload(item.tableName, json, ownerUserId)
                    ?: return@withContext Result.failure(IllegalArgumentException("Unsupported collection ${item.tableName}"))

                val snap = docRef.get().await()
                if (!snap.exists()) {
                    docRef.set(createMap).await()
                } else {
                    val updateMap = buildUpdatePayload(item.tableName, json, snap)
                    if (updateMap != null) {
                        docRef.update(updateMap).await()
                    }
                }
                Result.success(Unit)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val op = if (item.operation == "DELETE") OperationType.DELETE else OperationType.WRITE
                FirebaseErrorHandler.handleFirestoreError(e, op, path)
                Result.failure(e)
            }
        }

    suspend fun submitSupportTicket(
        userId: String,
        businessId: String?,
        userEmail: String,
        subject: String,
        message: String,
        priority: String = "NORMAL"
    ): Result<Unit> = withContext(Dispatchers.IO) {
        val ticketId = SecurityUtils.newUuid()
        val path = "support_tickets/$ticketId"
        try {
            val cleanSubject = subject.trim()
            val cleanMessage = message.trim()
            if (cleanSubject.length < 2) return@withContext Result.failure(IllegalArgumentException("Subject must be at least 2 characters"))
            if (cleanMessage.length < 2) return@withContext Result.failure(IllegalArgumentException("Message must be at least 2 characters"))
            val payload = mutableMapOf<String, Any?>(
                "userId" to userId,
                "businessId" to businessId?.takeIf { it.isNotBlank() },
                "userEmail" to userEmail.trim().ifBlank { "$userId@user.local" },
                "subject" to cleanSubject.take(160),
                "message" to cleanMessage.take(2000),
                "priority" to if (priority in setOf("LOW", "NORMAL", "HIGH", "URGENT")) priority else "NORMAL",
                "status" to "OPEN",
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            firestore.collection("support_tickets").document(ticketId).set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            FirebaseErrorHandler.handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun pullAllForUser(userId: String): Result<Int> = withContext(Dispatchers.IO) {
        if (userId.isBlank()) return@withContext Result.success(0)
        var restored = 0
        try {
            val userDoc = firestore.collection("users").document(userId).get().await()
            if (userDoc.exists()) {
                val localUser = authDao.getUserById(userId)
                if (localUser != null) {
                    authDao.updateUser(
                        localUser.copy(
                            fullName = userDoc.getString("fullName") ?: localUser.fullName,
                            phone = userDoc.getString("phone") ?: localUser.phone,
                            avatarUri = userDoc.getString("avatarUri") ?: localUser.avatarUri,
                            emailVerified = userDoc.getBoolean("emailVerified") ?: localUser.emailVerified,
                            syncStatus = "SYNCED"
                        )
                    )
                    restored++
                } else {
                    val hydrated = UserEntity(
                        id = userId,
                        fullName = userDoc.getString("fullName") ?: "Owner",
                        email = userDoc.getString("email") ?: "",
                        phone = userDoc.getString("phone") ?: "",
                        passwordHash = "",
                        avatarUri = userDoc.getString("avatarUri"),
                        emailVerified = userDoc.getBoolean("emailVerified") ?: false,
                        syncStatus = "SYNCED"
                    )
                    authDao.insertUser(hydrated)
                    restored++
                }
            }

            val planDocs = firestore.collection("subscription_plans").get().await().documents
            val mappedPlans = planDocs.mapNotNull { FirestoreMappers.toSubscriptionPlan(it) }
            if (mappedPlans.isNotEmpty()) {
                govDao.insertSubscriptionPlans(mappedPlans)
                restored += mappedPlans.size
            }

            val subDocs = firestore.collection("subscriptions")
                .whereEqualTo("userId", userId)
                .get().await().documents
            subDocs.firstOrNull()?.let { doc ->
                govDao.insertSubscription(FirestoreMappers.toSubscription(doc, userId))
                restored++
            }

            val subPayDocs = firestore.collection("subscription_payments")
                .whereEqualTo("userId", userId)
                .get().await().documents
            subPayDocs.forEach { doc ->
                govDao.insertSubscriptionPayment(FirestoreMappers.toSubscriptionPayment(doc, userId))
                restored++
            }

            val bizDocs = firestore.collection("businesses")
                .whereEqualTo("ownerUserId", userId)
                .get().await().documents

            val branches = firestore.collection("branches").whereEqualTo("ownerUserId", userId).get().await().documents
            val settings = firestore.collection("business_settings").whereEqualTo("ownerUserId", userId).get().await().documents
            val members = firestore.collection("business_members").whereEqualTo("ownerUserId", userId).get().await().documents
            val categories = firestore.collection("categories").whereEqualTo("ownerUserId", userId).get().await().documents
            val expCats = firestore.collection("expense_categories").whereEqualTo("ownerUserId", userId).get().await().documents
            val products = firestore.collection("products").whereEqualTo("ownerUserId", userId).get().await().documents
            val customers = firestore.collection("customers").whereEqualTo("ownerUserId", userId).get().await().documents
            val suppliers = firestore.collection("suppliers").whereEqualTo("ownerUserId", userId).get().await().documents
            val sales = firestore.collection("sales").whereEqualTo("ownerUserId", userId).get().await().documents
            val saleItems = firestore.collection("sale_items").whereEqualTo("ownerUserId", userId).get().await().documents
            val salePayments = firestore.collection("sale_payments").whereEqualTo("ownerUserId", userId).get().await().documents
            val purchases = firestore.collection("purchases").whereEqualTo("ownerUserId", userId).get().await().documents
            val purchaseItems = firestore.collection("purchase_items").whereEqualTo("ownerUserId", userId).get().await().documents
            val supPayments = firestore.collection("supplier_payments").whereEqualTo("ownerUserId", userId).get().await().documents
            val debts = firestore.collection("customer_debts").whereEqualTo("ownerUserId", userId).get().await().documents
            val debtPayments = firestore.collection("debt_payments").whereEqualTo("ownerUserId", userId).get().await().documents
            val movements = firestore.collection("stock_movements").whereEqualTo("ownerUserId", userId).get().await().documents
            val expenses = firestore.collection("expenses").whereEqualTo("ownerUserId", userId).get().await().documents
            val cashTx = firestore.collection("cash_transactions").whereEqualTo("ownerUserId", userId).get().await().documents
            val returns = firestore.collection("returns").whereEqualTo("ownerUserId", userId).get().await().documents
            val notifications = firestore.collection("notifications").whereEqualTo("ownerUserId", userId).get().await().documents
            val audits = firestore.collection("audit_logs").whereEqualTo("ownerUserId", userId).get().await().documents

            val pendingBiz = govDao.getPendingRecordIdsForTable("businesses").toSet()
            val pendingBranches = govDao.getPendingRecordIdsForTable("branches").toSet()
            val pendingSettings = govDao.getPendingRecordIdsForTable("business_settings").toSet()
            val pendingMembers = govDao.getPendingRecordIdsForTable("business_members").toSet()
            val pendingCats = govDao.getPendingRecordIdsForTable("categories").toSet()
            val pendingProducts = govDao.getPendingRecordIdsForTable("products").toSet()
            val pendingCustomers = govDao.getPendingRecordIdsForTable("customers").toSet()
            val pendingSuppliers = govDao.getPendingRecordIdsForTable("suppliers").toSet()
            val pendingSales = govDao.getPendingRecordIdsForTable("sales").toSet()
            val pendingPurchases = govDao.getPendingRecordIdsForTable("purchases").toSet()
            val pendingDebts = govDao.getPendingRecordIdsForTable("customer_debts").toSet()
            val pendingExpenses = govDao.getPendingRecordIdsForTable("expenses").toSet()

            db.withTransaction {
                bizDocs.forEach { d ->
                    if (d.id !in pendingBiz) {
                        authDao.insertBusiness(FirestoreMappers.toBusiness(d, userId))
                        restored++
                    }
                }
                branches.forEach { d ->
                    if (d.id !in pendingBranches) {
                        authDao.insertBranch(FirestoreMappers.toBranch(d))
                        restored++
                    }
                }
                settings.forEach { d ->
                    if (d.id !in pendingSettings) {
                        authDao.insertBusinessSettings(FirestoreMappers.toBusinessSettings(d))
                        restored++
                    }
                }
                members.forEach { d ->
                    if (d.id !in pendingMembers) {
                        authDao.insertMember(FirestoreMappers.toBusinessMember(d))
                        restored++
                    }
                }
                categories.forEach { d ->
                    if (d.id !in pendingCats) {
                        invDao.insertCategory(FirestoreMappers.toCategory(d))
                        restored++
                    }
                }
                if (expCats.isNotEmpty()) {
                    debtDao.insertExpenseCategories(expCats.map { FirestoreMappers.toExpenseCategory(it) })
                    restored += expCats.size
                }
                products.forEach { d ->
                    if (d.id !in pendingProducts) {
                        invDao.insertProduct(FirestoreMappers.toProduct(d))
                        restored++
                    }
                }
                customers.forEach { d ->
                    if (d.id !in pendingCustomers) {
                        debtDao.insertCustomer(FirestoreMappers.toCustomer(d))
                        restored++
                    }
                }
                suppliers.forEach { d ->
                    if (d.id !in pendingSuppliers) {
                        debtDao.insertSupplier(FirestoreMappers.toSupplier(d))
                        restored++
                    }
                }
                sales.forEach { d ->
                    if (d.id !in pendingSales) {
                        invDao.insertSale(FirestoreMappers.toSale(d))
                        restored++
                    }
                }
                if (saleItems.isNotEmpty()) {
                    invDao.insertSaleItems(saleItems.map { FirestoreMappers.toSaleItem(it) })
                    restored += saleItems.size
                }
                salePayments.forEach { d ->
                    invDao.insertSalePayment(FirestoreMappers.toSalePayment(d))
                    restored++
                }
                purchases.forEach { d ->
                    if (d.id !in pendingPurchases) {
                        debtDao.insertPurchase(FirestoreMappers.toPurchase(d))
                        restored++
                    }
                }
                if (purchaseItems.isNotEmpty()) {
                    debtDao.insertPurchaseItems(purchaseItems.map { FirestoreMappers.toPurchaseItem(it) })
                    restored += purchaseItems.size
                }
                supPayments.forEach { d ->
                    debtDao.insertSupplierPayment(FirestoreMappers.toSupplierPayment(d))
                    restored++
                }
                debts.forEach { d ->
                    if (d.id !in pendingDebts) {
                        debtDao.insertCustomerDebt(FirestoreMappers.toCustomerDebt(d))
                        restored++
                    }
                }
                debtPayments.forEach { d ->
                    debtDao.insertDebtPayment(FirestoreMappers.toDebtPayment(d))
                    restored++
                }
                movements.forEach { d ->
                    invDao.insertStockMovement(FirestoreMappers.toStockMovement(d))
                    restored++
                }
                expenses.forEach { d ->
                    if (d.id !in pendingExpenses) {
                        debtDao.insertExpense(FirestoreMappers.toExpense(d))
                        restored++
                    }
                }
                cashTx.forEach { d ->
                    debtDao.insertCashTransaction(FirestoreMappers.toCashTransaction(d))
                    restored++
                }
                returns.forEach { d ->
                    invDao.insertReturn(FirestoreMappers.toReturn(d))
                    restored++
                }
                notifications.forEach { d ->
                    govDao.insertNotification(FirestoreMappers.toNotification(d))
                    restored++
                }
                audits.forEach { d ->
                    govDao.insertAuditLog(FirestoreMappers.toAuditLog(d))
                    restored++
                }
            }
            Result.success(restored)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            FirebaseErrorHandler.handleFirestoreError(e, OperationType.LIST, "users/$userId")
            Result.failure(e)
        }
    }

    fun observeAccountAndBilling(
        userId: String,
        activeBusinessIdProvider: () -> String?
    ): Flow<AccountCloudState> = callbackFlow {
        var latestSuspended = false
        var latestAnnouncements = 0

        val userReg = firestore.collection("users").document(userId)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    val fsErr = unwrapFirestoreException(err)
                    FirebaseErrorHandler.handleFirestoreError(fsErr ?: err, OperationType.GET, "users/$userId")
                    return@addSnapshotListener
                }
                if (snap != null && snap.exists()) {
                    latestSuspended = snap.getBoolean("suspended") == true
                    trySend(AccountCloudState(latestSuspended, latestAnnouncements))
                }
            }

        val subReg = firestore.collection("subscriptions")
            .whereEqualTo("userId", userId)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    val fsErr = unwrapFirestoreException(err)
                    FirebaseErrorHandler.handleFirestoreError(fsErr ?: err, OperationType.LIST, "subscriptions")
                    return@addSnapshotListener
                }
                val docs = snap?.documents ?: return@addSnapshotListener
                docs.firstOrNull()?.let { doc ->
                    val entity = FirestoreMappers.toSubscription(doc, userId)
                    launch(Dispatchers.IO) {
                        govDao.insertSubscription(entity)
                    }
                }
            }

        val payReg = firestore.collection("subscription_payments")
            .whereEqualTo("userId", userId)
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    val fsErr = unwrapFirestoreException(err)
                    FirebaseErrorHandler.handleFirestoreError(fsErr ?: err, OperationType.LIST, "subscription_payments")
                    return@addSnapshotListener
                }
                val docs = snap?.documents ?: return@addSnapshotListener
                if (docs.isNotEmpty()) {
                    launch(Dispatchers.IO) {
                        docs.forEach { govDao.insertSubscriptionPayment(FirestoreMappers.toSubscriptionPayment(it, userId)) }
                    }
                }
            }

        val annReg = firestore.collection("admin_announcements")
            .addSnapshotListener { snap, err ->
                if (err != null) {
                    val fsErr = unwrapFirestoreException(err)
                    FirebaseErrorHandler.handleFirestoreError(fsErr ?: err, OperationType.LIST, "admin_announcements")
                    return@addSnapshotListener
                }
                val docs = snap?.documents ?: return@addSnapshotListener
                latestAnnouncements = docs.size
                val bid = activeBusinessIdProvider()
                if (!bid.isNullOrBlank() && docs.isNotEmpty()) {
                    launch(Dispatchers.IO) {
                        docs.forEach { d ->
                            val title = d.getString("title") ?: return@forEach
                            val body = d.getString("body") ?: ""
                            govDao.insertNotification(
                                NotificationEntity(
                                    id = "ann_${d.id}",
                                    businessId = bid,
                                    type = "ADMIN_ANNOUNCEMENT",
                                    title = title,
                                    message = body,
                                    referenceId = d.id,
                                    isRead = false
                                )
                            )
                        }
                    }
                }
                trySend(AccountCloudState(latestSuspended, latestAnnouncements))
            }

        awaitClose {
            userReg.remove()
            subReg.remove()
            payReg.remove()
            annReg.remove()
        }
    }

    private fun buildCreatePayload(
        collection: String,
        json: JsonObject,
        ownerUserId: String
    ): Map<String, Any>? {
        val bid = json.strOrNull("businessId").orEmpty()
        val raw: Map<String, Any?> = when (collection) {
            "businesses" -> mapOf(
                "ownerUserId" to (json.strOrNull("ownerUserId") ?: ownerUserId),
                "name" to json.str("name", "Business"),
                "category" to json.str("category", "General"),
                "logoUri" to json.strOrNull("logoUri"),
                "ownerName" to json.str("ownerName", "Owner"),
                "phone" to json.str("phone"),
                "email" to json.str("email"),
                "address" to json.str("address"),
                "country" to json.str("country", "Nigeria"),
                "currencyCode" to json.str("currencyCode", "NGN"),
                "openingDate" to json.longVal("openingDate", System.currentTimeMillis()),
                "taxRatePercent" to json.doubleVal("taxRatePercent", 0.0),
                "taxEnabled" to json.boolVal("taxEnabled", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "branches" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.str("name", "Main Branch"),
                "address" to json.str("address"),
                "phone" to json.str("phone"),
                "defaultBranch" to json.boolVal("defaultBranch", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_settings" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "lowStockAlertEnabled" to json.boolVal("lowStockAlertEnabled", true),
                "expiryAlertDays" to json.intVal("expiryAlertDays", 30),
                "overdueDebtAlertEnabled" to json.boolVal("overdueDebtAlertEnabled", true),
                "receiptFooter" to json.str("receiptFooter", "Thank you for your patronage!"),
                "enableWholesalePricing" to json.boolVal("enableWholesalePricing", true),
                "allowNegativeStock" to json.boolVal("allowNegativeStock", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_members" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "userId" to json.strOrNull("userId"),
                "staffName" to json.str("staffName", "Staff"),
                "staffEmail" to json.str("staffEmail"),
                "staffPhone" to json.str("staffPhone"),
                "roleCode" to json.str("roleCode", "CASHIER"),
                "branchId" to json.strOrNull("branchId"),
                "active" to json.boolVal("active", true),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "categories" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.str("name", "General"),
                "description" to json.str("description"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expense_categories" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.str("name", "Other"),
                "iconKey" to json.str("iconKey", "receipt"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "products" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId"),
                "categoryId" to json.strOrNull("categoryId"),
                "categoryName" to json.str("categoryName", "General"),
                "name" to json.str("name", "Product"),
                "sku" to json.str("sku"),
                "barcode" to json.str("barcode"),
                "imageUri" to json.strOrNull("imageUri"),
                "purchasePriceMinor" to json.longVal("purchasePriceMinor", 0L).coerceAtLeast(0L),
                "sellingPriceMinor" to json.longVal("sellingPriceMinor", 0L).coerceAtLeast(0L),
                "wholesalePriceMinor" to json.longVal("wholesalePriceMinor", 0L).coerceAtLeast(0L),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "minStockLevel" to json.doubleVal("minStockLevel", 5.0).coerceAtLeast(0.0),
                "unit" to json.str("unit", "pcs"),
                "expiryDate" to json.longOrNull("expiryDate"),
                "archived" to json.boolVal("archived", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "stock_movements" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId"),
                "productId" to json.str("productId"),
                "productName" to json.str("productName", "Product"),
                "movementType" to json.str("movementType", "ADJUSTMENT"),
                "quantityDelta" to json.doubleVal("quantityDelta", 0.0),
                "quantityAfter" to json.doubleVal("quantityAfter", 0.0),
                "unitCostMinor" to json.longVal("unitCostMinor", 0L).coerceAtLeast(0L),
                "reason" to json.str("reason"),
                "referenceId" to json.strOrNull("referenceId"),
                "performedBy" to json.str("performedBy", "Staff"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sales" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId"),
                "invoiceNumber" to json.str("invoiceNumber", "INV"),
                "customerId" to json.strOrNull("customerId"),
                "customerName" to json.str("customerName", "Walk-in Customer"),
                "subtotalMinor" to json.longVal("subtotalMinor", 0L).coerceAtLeast(0L),
                "discountMinor" to json.longVal("discountMinor", 0L).coerceAtLeast(0L),
                "taxMinor" to json.longVal("taxMinor", 0L).coerceAtLeast(0L),
                "totalMinor" to json.longVal("totalMinor", 0L).coerceAtLeast(0L),
                "totalCostMinor" to json.longVal("totalCostMinor", 0L).coerceAtLeast(0L),
                "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "status" to json.str("status", "COMPLETED"),
                "notes" to json.str("notes"),
                "cashierName" to json.str("cashierName", "Staff"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sale_items" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "saleId" to json.str("saleId"),
                "productId" to json.str("productId"),
                "productName" to json.str("productName", "Product"),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "unitSellingPriceMinor" to json.longVal("unitSellingPriceMinor", 0L).coerceAtLeast(0L),
                "unitPurchaseCostMinor" to json.longVal("unitPurchaseCostMinor", 0L).coerceAtLeast(0L),
                "lineTotalMinor" to json.longVal("lineTotalMinor", 0L).coerceAtLeast(0L),
                "lineCostMinor" to json.longVal("lineCostMinor", 0L).coerceAtLeast(0L),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sale_payments" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "saleId" to json.str("saleId"),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "reference" to json.str("reference"),
                "receivedBy" to json.str("receivedBy", "Staff"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "purchases" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId"),
                "supplierId" to json.strOrNull("supplierId"),
                "supplierName" to json.str("supplierName", "General Supplier"),
                "invoiceNumber" to json.str("invoiceNumber", "PO"),
                "subtotalMinor" to json.longVal("subtotalMinor", 0L).coerceAtLeast(0L),
                "discountMinor" to json.longVal("discountMinor", 0L).coerceAtLeast(0L),
                "taxMinor" to json.longVal("taxMinor", 0L).coerceAtLeast(0L),
                "totalMinor" to json.longVal("totalMinor", 0L).coerceAtLeast(0L),
                "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                "status" to json.str("status", "CONFIRMED"),
                "notes" to json.str("notes"),
                "recordedBy" to json.str("recordedBy", "Staff"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "purchase_items" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "purchaseId" to json.str("purchaseId"),
                "productId" to json.str("productId"),
                "productName" to json.str("productName", "Product"),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "unitPurchasePriceMinor" to json.longVal("unitPurchasePriceMinor", 0L).coerceAtLeast(0L),
                "lineTotalMinor" to json.longVal("lineTotalMinor", 0L).coerceAtLeast(0L),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "suppliers" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.str("name", "Supplier"),
                "contactPerson" to json.str("contactPerson"),
                "phone" to json.str("phone"),
                "email" to json.str("email"),
                "address" to json.str("address"),
                "notes" to json.str("notes"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "supplier_payments" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "supplierId" to json.str("supplierId"),
                "purchaseId" to json.strOrNull("purchaseId"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "reference" to json.str("reference"),
                "notes" to json.str("notes"),
                "recordedBy" to json.str("recordedBy", "Staff"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customers" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "fullName" to json.str("fullName", "Customer"),
                "phone" to json.str("phone"),
                "address" to json.str("address"),
                "email" to json.str("email"),
                "notes" to json.str("notes"),
                "registeredAt" to json.longVal("registeredAt", System.currentTimeMillis()),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customer_debts" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "customerId" to json.str("customerId"),
                "customerName" to json.str("customerName", "Customer"),
                "saleId" to json.strOrNull("saleId"),
                "invoiceNumber" to json.str("invoiceNumber"),
                "originalAmountMinor" to json.longVal("originalAmountMinor", 0L).coerceAtLeast(0L),
                "adjustmentsMinor" to json.longVal("adjustmentsMinor", 0L).coerceAtLeast(0L),
                "dueDate" to json.longOrNull("dueDate"),
                "notes" to json.str("notes"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "debt_payments" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "debtId" to json.str("debtId"),
                "customerId" to json.str("customerId"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "receiptNumber" to json.str("receiptNumber"),
                "notes" to json.str("notes"),
                "recordedBy" to json.str("recordedBy", "Staff"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expenses" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId"),
                "title" to json.str("title", "Expense"),
                "categoryName" to json.str("categoryName", "Other"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "description" to json.str("description"),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "transactionDate" to json.longVal("transactionDate", System.currentTimeMillis()),
                "receiptImageUri" to json.strOrNull("receiptImageUri"),
                "recordedBy" to json.str("recordedBy", "Staff"),
                "editHistoryJson" to json.str("editHistoryJson", "[]"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "cash_transactions" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId"),
                "direction" to json.str("direction", "INFLOW"),
                "sourceType" to json.str("sourceType", "SALE_PAYMENT"),
                "referenceId" to json.str("referenceId"),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "description" to json.str("description"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "returns" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "saleId" to json.strOrNull("saleId"),
                "purchaseId" to json.strOrNull("purchaseId"),
                "returnType" to json.str("returnType", "SALE_REVERSAL"),
                "totalAmountMinor" to json.longVal("totalAmountMinor", 0L).coerceAtLeast(0L),
                "reason" to json.str("reason"),
                "authorizedBy" to json.str("authorizedBy", "Owner"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "notifications" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "type" to json.str("type", "SUMMARY"),
                "title" to json.str("title", "Alert"),
                "message" to json.str("message"),
                "referenceId" to json.strOrNull("referenceId"),
                "read" to json.boolVal("read", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "audit_logs" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "actorName" to json.str("actorName", "Staff"),
                "actorRole" to json.str("actorRole", "STAFF"),
                "action" to json.str("action", "EVENT"),
                "entityType" to json.str("entityType", "system"),
                "entityId" to json.str("entityId", "none"),
                "details" to json.str("details"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "subscription_payments" -> mapOf(
                "userId" to (json.strOrNull("userId") ?: ownerUserId),
                "subscriptionId" to json.str("subscriptionId", ownerUserId),
                "planCode" to json.str("planCode", "STARTER"),
                "billingCycle" to json.str("billingCycle", "MONTHLY"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "provider" to json.str("provider", "PAYSTACK"),
                "reference" to json.str("reference", "SUB"),
                "verificationStatus" to "PENDING_WEBHOOK",
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            else -> return null
        }

        @Suppress("UNCHECKED_CAST")
        return raw.filterValues { it != null } as Map<String, Any>
    }

    private fun buildUpdatePayload(
        collection: String,
        json: JsonObject,
        existingSnap: DocumentSnapshot
    ): Map<String, Any>? {
        val raw: Map<String, Any?> = when (collection) {
            "businesses" -> mapOf(
                "name" to json.str("name", existingSnap.getString("name") ?: "Business"),
                "category" to json.str("category", existingSnap.getString("category") ?: "General"),
                "logoUri" to json.strOrNull("logoUri"),
                "ownerName" to json.str("ownerName", existingSnap.getString("ownerName") ?: "Owner"),
                "phone" to json.str("phone"),
                "email" to json.str("email"),
                "address" to json.str("address"),
                "country" to json.str("country", "Nigeria"),
                "currencyCode" to json.str("currencyCode", "NGN"),
                "taxRatePercent" to json.doubleVal("taxRatePercent", 0.0),
                "taxEnabled" to json.boolVal("taxEnabled", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "branches" -> mapOf(
                "name" to json.str("name", "Branch"),
                "address" to json.str("address"),
                "phone" to json.str("phone"),
                "defaultBranch" to json.boolVal("defaultBranch", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_settings" -> mapOf(
                "lowStockAlertEnabled" to json.boolVal("lowStockAlertEnabled", true),
                "expiryAlertDays" to json.intVal("expiryAlertDays", 30),
                "overdueDebtAlertEnabled" to json.boolVal("overdueDebtAlertEnabled", true),
                "receiptFooter" to json.str("receiptFooter", "Thank you for your patronage!"),
                "enableWholesalePricing" to json.boolVal("enableWholesalePricing", true),
                "allowNegativeStock" to json.boolVal("allowNegativeStock", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_members" -> mapOf(
                "userId" to json.strOrNull("userId"),
                "staffName" to json.str("staffName", "Staff"),
                "staffEmail" to json.str("staffEmail"),
                "staffPhone" to json.str("staffPhone"),
                "roleCode" to json.str("roleCode", "CASHIER"),
                "branchId" to json.strOrNull("branchId"),
                "active" to json.boolVal("active", true),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "categories" -> mapOf(
                "name" to json.str("name", "General"),
                "description" to json.str("description"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expense_categories" -> mapOf(
                "name" to json.str("name", "Other"),
                "iconKey" to json.str("iconKey", "receipt"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "products" -> mapOf(
                "branchId" to json.str("branchId"),
                "categoryId" to json.strOrNull("categoryId"),
                "categoryName" to json.str("categoryName", "General"),
                "name" to json.str("name", "Product"),
                "sku" to json.str("sku"),
                "barcode" to json.str("barcode"),
                "imageUri" to json.strOrNull("imageUri"),
                "purchasePriceMinor" to json.longVal("purchasePriceMinor", 0L).coerceAtLeast(0L),
                "sellingPriceMinor" to json.longVal("sellingPriceMinor", 0L).coerceAtLeast(0L),
                "wholesalePriceMinor" to json.longVal("wholesalePriceMinor", 0L).coerceAtLeast(0L),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "minStockLevel" to json.doubleVal("minStockLevel", 5.0).coerceAtLeast(0.0),
                "unit" to json.str("unit", "pcs"),
                "expiryDate" to json.longOrNull("expiryDate"),
                "archived" to json.boolVal("archived", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sales" -> {
                if (existingSnap.getString("status") == "REVERSED") return null
                mapOf(
                    "status" to json.str("status", "COMPLETED"),
                    "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                    "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                    "notes" to json.str("notes"),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }
            "purchases" -> {
                if (existingSnap.getString("status") == "RETURNED") return null
                mapOf(
                    "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                    "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                    "status" to json.str("status", "CONFIRMED"),
                    "notes" to json.str("notes"),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }
            "suppliers" -> mapOf(
                "name" to json.str("name", "Supplier"),
                "contactPerson" to json.str("contactPerson"),
                "phone" to json.str("phone"),
                "email" to json.str("email"),
                "address" to json.str("address"),
                "notes" to json.str("notes"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customers" -> mapOf(
                "fullName" to json.str("fullName", "Customer"),
                "phone" to json.str("phone"),
                "address" to json.str("address"),
                "email" to json.str("email"),
                "notes" to json.str("notes"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customer_debts" -> mapOf(
                "adjustmentsMinor" to json.longVal("adjustmentsMinor", 0L).coerceAtLeast(0L),
                "dueDate" to json.longOrNull("dueDate"),
                "notes" to json.str("notes"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expenses" -> mapOf(
                "title" to json.str("title", "Expense"),
                "categoryName" to json.str("categoryName", "Other"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "description" to json.str("description"),
                "paymentMethod" to json.str("paymentMethod", "CASH"),
                "transactionDate" to json.longVal("transactionDate", System.currentTimeMillis()),
                "receiptImageUri" to json.strOrNull("receiptImageUri"),
                "editHistoryJson" to json.str("editHistoryJson", "[]"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "notifications" -> mapOf(
                "read" to json.boolVal("read", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            else -> return null // Immutable ledger collections (stock_movements, sale_items, audit_logs, etc.)
        }

        @Suppress("UNCHECKED_CAST")
        return raw.filterValues { it != null } as Map<String, Any>
    }

    private fun JsonObject.str(key: String, fallback: String = ""): String {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        return (el as? JsonPrimitive)?.content ?: fallback
    }

    private fun JsonObject.strOrNull(key: String): String? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return (el as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() }
    }

    private fun JsonObject.longVal(key: String, fallback: Long = 0L): Long {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.longOrNull ?: prim.content.toLongOrNull() ?: fallback
    }

    private fun JsonObject.longOrNull(key: String): Long? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        val prim = el as? JsonPrimitive ?: return null
        return prim.longOrNull ?: prim.content.toLongOrNull()
    }

    private fun JsonObject.intVal(key: String, fallback: Int = 0): Int {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.intOrNull ?: prim.content.toIntOrNull() ?: fallback
    }

    private fun JsonObject.doubleVal(key: String, fallback: Double = 0.0): Double {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.doubleOrNull ?: prim.content.toDoubleOrNull() ?: fallback
    }

    private fun JsonObject.boolVal(key: String, fallback: Boolean = false): Boolean {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.booleanOrNull ?: (prim.content == "true")
    }
}
