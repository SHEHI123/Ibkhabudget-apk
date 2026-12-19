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
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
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

    private fun fitJsonArrayString(
        rawJson: String,
        maxLen: Int,
        trimFromEnd: Boolean = true
    ): String {
        val trimmed = rawJson.trim()
        if (trimmed.isEmpty()) return "[]"
        val parsed = runCatching { jsonParser.parseToJsonElement(trimmed).jsonArray }.getOrNull()
            ?: return "[]"
        if (trimmed.length <= maxLen) return trimmed
        val items = parsed.toMutableList()
        var encoded = JsonArray(items).toString()
        while (encoded.length > maxLen && items.isNotEmpty()) {
            if (trimFromEnd) {
                items.removeAt(items.lastIndex)
            } else {
                items.removeAt(0)
            }
            encoded = JsonArray(items).toString()
        }
        return if (encoded.length <= maxLen) encoded else "[]"
    }

    private fun sanitizeSyncedImageUri(raw: String?, allowEmpty: Boolean = true): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return if (allowEmpty) "" else null
        return if (com.example.core.media.MediaStorageHelper.isValidSyncedImageUri(trimmed)) {
            trimmed
        } else {
            if (allowEmpty) "" else null
        }
    }

    suspend fun syncUserProfileAndEnsureFreeSub(firebaseUser: FirebaseUser): Result<Boolean> =
        withContext(Dispatchers.IO) {
            val uid = firebaseUser.uid
            val email = firebaseUser.email?.trim()?.lowercase()
                ?: return@withContext Result.failure(IllegalStateException("Account has no email address"))
            val pendingName = com.example.core.auth.GoogleAuthHelper.peekPendingFullName(email)
            val displayName = (firebaseUser.displayName?.trim()?.takeIf { it.isNotBlank() }
                ?: pendingName
                ?: email.substringBefore("@")).take(120)
            val phone = firebaseUser.phoneNumber?.trim().orEmpty().take(40)
            val photoUrl = sanitizeSyncedImageUri(firebaseUser.photoUrl?.toString(), allowEmpty = false)

            try {
                val userRef = firestore.collection("users").document(uid)
                val userSnap = userRef.get().await()
                val existingLocal = authDao.getUserById(uid)
                val effectivePhone = (existingLocal?.phone?.takeIf { it.isNotBlank() } ?: phone).take(40)
                val effectiveName = (existingLocal?.fullName?.takeIf { it.isNotBlank() } ?: displayName).take(120).ifBlank { "Owner" }
                val effectiveAvatar = sanitizeSyncedImageUri(existingLocal?.avatarUri, allowEmpty = false) ?: photoUrl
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
                        "lastLoginAt" to FieldValue.serverTimestamp(),
                        "lastSeenAt" to FieldValue.serverTimestamp(),
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    ).filterValues { it != null }
                    userRef.set(createPayload).await()
                } else {
                    isSuspended = userSnap.getBoolean("suspended") == true
                    val updatePayload = mutableMapOf<String, Any?>(
                        "fullName" to (userSnap.getString("fullName")?.takeIf { it.isNotBlank() } ?: effectiveName).take(120),
                        "phone" to (userSnap.getString("phone")?.takeIf { it.isNotBlank() } ?: effectivePhone).take(40),
                        "avatarUri" to (sanitizeSyncedImageUri(userSnap.getString("avatarUri"), allowEmpty = false) ?: effectiveAvatar),
                        "emailVerified" to (firebaseUser.isEmailVerified || userSnap.getBoolean("emailVerified") == true),
                        "lastLoginAt" to FieldValue.serverTimestamp(),
                        "lastSeenAt" to FieldValue.serverTimestamp(),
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
            val safeAvatar = sanitizeSyncedImageUri(user.avatarUri, allowEmpty = true)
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

    suspend fun touchUserPresence(userId: String) = withContext(Dispatchers.IO) {
        if (userId.isBlank()) return@withContext
        runCatching {
            firestore.collection("users").document(userId).update(
                mapOf(
                    "lastSeenAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
    }

    private val immutableCollections = setOf(
        "stock_movements",
        "sale_items",
        "sale_payments",
        "purchase_items",
        "supplier_payments",
        "debt_payments",
        "cash_transactions",
        "returns",
        "audit_logs",
        "branch_transfers",
        "subscription_payments"
    )

    suspend fun pushSyncQueueItem(item: SyncQueueEntity, ownerUserId: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            val path = "${item.tableName}/${item.recordId}"
            try {
                val docRef = firestore.collection(item.tableName).document(item.recordId)
                if (item.operation == "DELETE") {
                    runCatching { docRef.delete().await() }.onFailure { err ->
                        val fsErr = unwrapFirestoreException(err)
                        if (fsErr?.code != FirebaseFirestoreException.Code.NOT_FOUND) throw err
                    }
                    return@withContext Result.success(Unit)
                }

                val json = runCatching {
                    jsonParser.parseToJsonElement(item.payloadJson).jsonObject
                }.getOrElse {
                    return@withContext Result.failure(IllegalArgumentException("Invalid sync payload for $path"))
                }

                val createMap = buildCreatePayload(item.tableName, json, ownerUserId)
                    ?: return@withContext Result.failure(IllegalArgumentException("Unsupported collection ${item.tableName}"))

                try {
                    // Create directly so Firestore rules never evaluate `existing().ownerUserId` on a missing document.
                    docRef.set(createMap).await()
                } catch (createErr: Exception) {
                    val fsErr = unwrapFirestoreException(createErr)
                    val mightAlreadyExist = fsErr?.code == FirebaseFirestoreException.Code.ALREADY_EXISTS ||
                        fsErr?.code == FirebaseFirestoreException.Code.PERMISSION_DENIED
                    if (!mightAlreadyExist) throw createErr

                    val existingSnap = runCatching { docRef.get().await() }.getOrNull()
                    if (existingSnap != null && existingSnap.exists()) {
                        if (item.tableName !in immutableCollections) {
                            val updateMap = buildUpdatePayload(item.tableName, json, existingSnap)
                            if (updateMap != null) {
                                docRef.update(updateMap).await()
                            }
                        }
                    } else {
                        throw createErr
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

    suspend fun claimStaffInvites(firebaseUser: FirebaseUser): Result<Int> = withContext(Dispatchers.IO) {
        val email = firebaseUser.email?.trim()?.lowercase()?.takeIf { it.isNotBlank() }
            ?: return@withContext Result.success(0)
        if (!firebaseUser.isEmailVerified) return@withContext Result.success(0)
        val uid = firebaseUser.uid
        var claimed = 0
        try {
            val inviteDocs = firestore.collection("business_members")
                .whereEqualTo("staffEmail", email)
                .whereEqualTo("active", true)
                .get()
                .await()
                .documents
            for (doc in inviteDocs) {
                val businessId = doc.getString("businessId")?.takeIf { it.isNotBlank() } ?: continue
                val ownerUserId = doc.getString("ownerUserId")?.takeIf { it.isNotBlank() } ?: continue
                val roleCode = doc.getString("roleCode")?.takeIf { it.isNotBlank() } ?: "CASHIER"
                val branchId = doc.getString("branchId")?.takeIf { it.isNotBlank() }
                val grantId = "${businessId}_$uid"
                val grantRef = firestore.collection("staff_access").document(grantId)
                val existingGrant = runCatching { grantRef.get().await() }.getOrNull()
                if (existingGrant == null || !existingGrant.exists()) {
                    val createGrant = mutableMapOf<String, Any>(
                        "businessId" to businessId,
                        "ownerUserId" to ownerUserId,
                        "staffUid" to uid,
                        "memberId" to doc.id,
                        "roleCode" to roleCode,
                        "active" to true,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                    if (branchId != null) createGrant["branchId"] = branchId
                    grantRef.set(createGrant).await()
                    claimed++
                } else {
                    val updateGrant = mutableMapOf<String, Any>(
                        "memberId" to doc.id,
                        "roleCode" to roleCode,
                        "branchId" to (branchId ?: FieldValue.delete()),
                        "active" to true,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                    grantRef.update(updateGrant).await()
                }
                if (doc.getString("userId") != uid) {
                    runCatching {
                        doc.reference.update(
                            mapOf(
                                "userId" to uid,
                                "updatedAt" to FieldValue.serverTimestamp()
                            )
                        ).await()
                    }
                }
            }
            Result.success(claimed)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            FirebaseErrorHandler.handleFirestoreError(e, OperationType.WRITE, "staff_access/$uid")
            Result.failure(e)
        }
    }

    suspend fun syncStaffAccessGrant(
        businessId: String,
        ownerUserId: String,
        staffUid: String?,
        memberId: String,
        roleCode: String,
        branchId: String?,
        active: Boolean
    ) = withContext(Dispatchers.IO) {
        if (staffUid.isNullOrBlank() || businessId.isBlank()) return@withContext
        val grantRef = firestore.collection("staff_access").document("${businessId}_$staffUid")
        runCatching {
            val snap = grantRef.get().await()
            if (!snap.exists()) {
                val payload = mutableMapOf<String, Any>(
                    "businessId" to businessId,
                    "ownerUserId" to ownerUserId,
                    "staffUid" to staffUid,
                    "memberId" to memberId,
                    "roleCode" to roleCode,
                    "active" to active,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (!branchId.isNullOrBlank()) payload["branchId"] = branchId
                grantRef.set(payload).await()
            } else {
                val update = mutableMapOf<String, Any>(
                    "memberId" to memberId,
                    "roleCode" to roleCode,
                    "branchId" to if (!branchId.isNullOrBlank()) branchId else FieldValue.delete(),
                    "active" to active,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                grantRef.update(update).await()
            }
        }
    }

    suspend fun deleteStaffAccessGrant(businessId: String, staffUid: String?) = withContext(Dispatchers.IO) {
        if (staffUid.isNullOrBlank() || businessId.isBlank()) return@withContext
        runCatching {
            firestore.collection("staff_access").document("${businessId}_$staffUid").delete().await()
        }
    }

    private suspend fun pullForBusinesses(
        collection: String,
        businessOwnerMap: Map<String, String>
    ): List<DocumentSnapshot> {
        if (businessOwnerMap.isEmpty()) return emptyList()
        val dedup = LinkedHashMap<String, DocumentSnapshot>()
        for ((bid, ownerId) in businessOwnerMap) {
            val docs = runCatching {
                val baseQuery = firestore.collection(collection)
                    .whereEqualTo("businessId", bid)
                val scopedQuery = if (ownerId.isNotBlank()) {
                    baseQuery.whereEqualTo("ownerUserId", ownerId)
                } else {
                    baseQuery
                }
                scopedQuery.get().await().documents
            }.onFailure { err ->
                FirebaseErrorHandler.handleFirestoreError(err, OperationType.LIST, "$collection/$bid")
            }.getOrDefault(emptyList())
            docs.forEach { dedup[it.id] = it }
        }
        return dedup.values.toList()
    }

    /**
     * Fast login gate helper: auto-accepts active staff invitations for verified emails
     * and persists accessible businesses + core metadata into Room so the app can route
     * directly to Dashboard without flashing BusinessRegisterScreen.
     *
     * Returns Pair(accessibleBusinessCount, newlyClaimedInviteCount).
     */
    suspend fun resolveAccessibleBusinessesFast(
        firebaseUser: FirebaseUser
    ): Result<Pair<Int, Int>> = withContext(Dispatchers.IO) {
        val userId = firebaseUser.uid
        if (userId.isBlank()) return@withContext Result.success(0 to 0)
        try {
            val claimedCount = runCatching { claimStaffInvites(firebaseUser).getOrDefault(0) }
                .getOrDefault(0)

            val ownedBizDocs = firestore.collection("businesses")
                .whereEqualTo("ownerUserId", userId)
                .get().await().documents
            val staffGrants = runCatching {
                firestore.collection("staff_access")
                    .whereEqualTo("staffUid", userId)
                    .whereEqualTo("active", true)
                    .get().await().documents
            }.getOrDefault(emptyList())

            val bizMap = LinkedHashMap<String, DocumentSnapshot>()
            ownedBizDocs.forEach { bizMap[it.id] = it }
            staffGrants.mapNotNull { it.getString("businessId")?.takeIf { id -> id.isNotBlank() } }
                .filter { it !in bizMap }
                .forEach { grantedBid ->
                    val doc = runCatching {
                        firestore.collection("businesses").document(grantedBid).get().await()
                    }.getOrNull()
                    if (doc != null && doc.exists()) {
                        bizMap[doc.id] = doc
                    }
                }

            val bizDocs = bizMap.values.toList()
            val businessOwnerMap = bizDocs.associate { d ->
                d.id to (d.getString("ownerUserId")?.takeIf { it.isNotBlank() } ?: userId)
            }

            if (businessOwnerMap.isNotEmpty()) {
                val branches = pullForBusinesses("branches", businessOwnerMap)
                val settings = pullForBusinesses("business_settings", businessOwnerMap)
                val members = pullForBusinesses("business_members", businessOwnerMap)

                val pendingBiz = govDao.getPendingRecordIdsForTable("businesses").toSet()
                val pendingBranches = govDao.getPendingRecordIdsForTable("branches").toSet()
                val pendingSettings = govDao.getPendingRecordIdsForTable("business_settings").toSet()
                val pendingMembers = govDao.getPendingRecordIdsForTable("business_members").toSet()

                db.withTransaction {
                    bizDocs.forEach { d ->
                        if (d.id !in pendingBiz) {
                            authDao.insertBusiness(FirestoreMappers.toBusiness(d, userId))
                        }
                    }
                    branches.forEach { d ->
                        if (d.id !in pendingBranches) {
                            authDao.insertBranch(FirestoreMappers.toBranch(d))
                        }
                    }
                    settings.forEach { d ->
                        if (d.id !in pendingSettings) {
                            authDao.insertBusinessSettings(FirestoreMappers.toBusinessSettings(d))
                        }
                    }
                    members.forEach { d ->
                        if (d.id !in pendingMembers) {
                            authDao.insertMember(FirestoreMappers.toBusinessMember(d))
                        }
                    }
                }
            }

            Result.success(bizDocs.size to claimedCount)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            FirebaseErrorHandler.handleFirestoreError(e, OperationType.GET, "businesses/$userId")
            Result.failure(e)
        }
    }

    suspend fun pullAllForUser(userId: String, firebaseUser: FirebaseUser? = null): Result<Int> = withContext(Dispatchers.IO) {
        if (userId.isBlank()) return@withContext Result.success(0)
        var restored = 0
        try {
            if (firebaseUser != null) {
                runCatching { claimStaffInvites(firebaseUser) }
            }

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

            val ownedBizDocs = firestore.collection("businesses")
                .whereEqualTo("ownerUserId", userId)
                .get().await().documents
            val staffGrants = runCatching {
                firestore.collection("staff_access")
                    .whereEqualTo("staffUid", userId)
                    .whereEqualTo("active", true)
                    .get().await().documents
            }.getOrDefault(emptyList())

            val bizMap = LinkedHashMap<String, DocumentSnapshot>()
            ownedBizDocs.forEach { bizMap[it.id] = it }
            staffGrants.mapNotNull { it.getString("businessId")?.takeIf { id -> id.isNotBlank() } }
                .filter { it !in bizMap }
                .forEach { grantedBid ->
                    val doc = runCatching { firestore.collection("businesses").document(grantedBid).get().await() }.getOrNull()
                    if (doc != null && doc.exists()) {
                        bizMap[doc.id] = doc
                    }
                }

            val bizDocs = bizMap.values.toList()
            val businessOwnerMap = bizDocs.associate { d ->
                d.id to (d.getString("ownerUserId")?.takeIf { it.isNotBlank() } ?: userId)
            }

            val branches = pullForBusinesses("branches", businessOwnerMap)
            val settings = pullForBusinesses("business_settings", businessOwnerMap)
            val members = pullForBusinesses("business_members", businessOwnerMap)
            val categories = pullForBusinesses("categories", businessOwnerMap)
            val expCats = pullForBusinesses("expense_categories", businessOwnerMap)
            val products = pullForBusinesses("products", businessOwnerMap)
            val customers = pullForBusinesses("customers", businessOwnerMap)
            val suppliers = pullForBusinesses("suppliers", businessOwnerMap)
            val sales = pullForBusinesses("sales", businessOwnerMap)
            val saleItems = pullForBusinesses("sale_items", businessOwnerMap)
            val salePayments = pullForBusinesses("sale_payments", businessOwnerMap)
            val purchases = pullForBusinesses("purchases", businessOwnerMap)
            val purchaseItems = pullForBusinesses("purchase_items", businessOwnerMap)
            val supPayments = pullForBusinesses("supplier_payments", businessOwnerMap)
            val debts = pullForBusinesses("customer_debts", businessOwnerMap)
            val debtPayments = pullForBusinesses("debt_payments", businessOwnerMap)
            val movements = pullForBusinesses("stock_movements", businessOwnerMap)
            val expenses = pullForBusinesses("expenses", businessOwnerMap)
            val cashTx = pullForBusinesses("cash_transactions", businessOwnerMap)
            val returns = pullForBusinesses("returns", businessOwnerMap)
            val notifications = pullForBusinesses("notifications", businessOwnerMap)
            val audits = pullForBusinesses("audit_logs", businessOwnerMap)
            val branchTransfers = pullForBusinesses("branch_transfers", businessOwnerMap)
            val cashShifts = pullForBusinesses("cash_shifts", businessOwnerMap)
            val quotes = pullForBusinesses("quotes", businessOwnerMap)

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
            val pendingShifts = govDao.getPendingRecordIdsForTable("cash_shifts").toSet()
            val pendingQuotes = govDao.getPendingRecordIdsForTable("quotes").toSet()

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
                branchTransfers.forEach { d ->
                    govDao.insertBranchTransfer(FirestoreMappers.toBranchTransfer(d))
                    restored++
                }
                cashShifts.forEach { d ->
                    if (d.id !in pendingShifts) {
                        govDao.insertCashShift(FirestoreMappers.toCashShift(d))
                        restored++
                    }
                }
                quotes.forEach { d ->
                    if (d.id !in pendingQuotes) {
                        govDao.insertQuote(FirestoreMappers.toQuote(d))
                        restored++
                    }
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
                "name" to json.strNonBlank("name", "Business").take(120),
                "category" to json.strNonBlank("category", "General").take(80),
                "logoUri" to sanitizeSyncedImageUri(json.strOrNull("logoUri"), allowEmpty = true),
                "ownerName" to json.strNonBlank("ownerName", "Owner").take(120),
                "phone" to json.str("phone").take(40),
                "email" to json.str("email").take(200),
                "address" to json.str("address").take(300),
                "country" to json.strNonBlank("country", "Nigeria").take(80),
                "currencyCode" to json.strNonBlank("currencyCode", "NGN").take(10),
                "openingDate" to json.longVal("openingDate", System.currentTimeMillis()).coerceAtLeast(0L),
                "taxRatePercent" to json.doubleVal("taxRatePercent", 0.0).coerceIn(0.0, 100.0),
                "taxEnabled" to json.boolVal("taxEnabled", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "branches" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.strNonBlank("name", "Main Branch").take(120),
                "address" to json.str("address").take(300),
                "phone" to json.str("phone").take(40),
                "defaultBranch" to json.boolVal("defaultBranch", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_settings" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "lowStockAlertEnabled" to json.boolVal("lowStockAlertEnabled", true),
                "expiryAlertDays" to json.intVal("expiryAlertDays", 30).coerceIn(1, 3650),
                "overdueDebtAlertEnabled" to json.boolVal("overdueDebtAlertEnabled", true),
                "receiptFooter" to json.str("receiptFooter", "Thank you for your patronage!").take(300),
                "enableWholesalePricing" to json.boolVal("enableWholesalePricing", true),
                "allowNegativeStock" to json.boolVal("allowNegativeStock", false),
                "dailySalesTargetMinor" to json.longVal("dailySalesTargetMinor", 0L).coerceAtLeast(0L),
                "monthlySalesTargetMinor" to json.longVal("monthlySalesTargetMinor", 0L).coerceAtLeast(0L),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_members" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "userId" to json.strOrNull("userId")?.take(128),
                "staffName" to json.strNonBlank("staffName", "Staff").take(120),
                "staffEmail" to json.str("staffEmail").trim().lowercase().take(200),
                "staffPhone" to json.str("staffPhone").take(40),
                "roleCode" to json.strNonBlank("roleCode", "CASHIER").take(40),
                "branchId" to json.strOrNull("branchId")?.take(128),
                "operatorPinHash" to json.strOrNull("operatorPinHash")?.take(128),
                "active" to json.boolVal("active", true),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "categories" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.strNonBlank("name", "General").take(120),
                "description" to json.str("description").take(300),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expense_categories" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.strNonBlank("name", "Other").take(120),
                "iconKey" to json.strNonBlank("iconKey", "receipt").take(60),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "products" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "categoryId" to json.strOrNull("categoryId")?.take(128),
                "categoryName" to json.strNonBlank("categoryName", "General").take(120),
                "name" to json.strNonBlank("name", "Product").take(160),
                "sku" to json.str("sku").take(80),
                "barcode" to json.str("barcode").take(120),
                "imageUri" to sanitizeSyncedImageUri(json.strOrNull("imageUri"), allowEmpty = true),
                "purchasePriceMinor" to json.longVal("purchasePriceMinor", 0L).coerceAtLeast(0L),
                "sellingPriceMinor" to json.longVal("sellingPriceMinor", 0L).coerceAtLeast(0L),
                "wholesalePriceMinor" to json.longVal("wholesalePriceMinor", 0L).coerceAtLeast(0L),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "minStockLevel" to json.doubleVal("minStockLevel", 5.0).coerceAtLeast(0.0),
                "unit" to json.strNonBlank("unit", "pcs").take(40),
                "expiryDate" to json.longOrNull("expiryDate"),
                "archived" to json.boolVal("archived", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "stock_movements" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "productId" to json.str("productId").take(128),
                "productName" to json.strNonBlank("productName", "Product").take(160),
                "movementType" to json.strNonBlank("movementType", "ADJUSTMENT").take(50),
                "quantityDelta" to json.doubleVal("quantityDelta", 0.0),
                "quantityAfter" to json.doubleVal("quantityAfter", 0.0),
                "unitCostMinor" to json.longVal("unitCostMinor", 0L).coerceAtLeast(0L),
                "reason" to json.str("reason").take(300),
                "referenceId" to json.strOrNull("referenceId")?.take(128),
                "performedBy" to json.strNonBlank("performedBy", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sales" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "invoiceNumber" to json.strNonBlank("invoiceNumber", "INV").take(80),
                "customerId" to json.strOrNull("customerId")?.take(128),
                "customerName" to json.strNonBlank("customerName", "Walk-in Customer").take(120),
                "subtotalMinor" to json.longVal("subtotalMinor", 0L).coerceAtLeast(0L),
                "discountMinor" to json.longVal("discountMinor", 0L).coerceAtLeast(0L),
                "taxMinor" to json.longVal("taxMinor", 0L).coerceAtLeast(0L),
                "totalMinor" to json.longVal("totalMinor", 0L).coerceAtLeast(0L),
                "totalCostMinor" to json.longVal("totalCostMinor", 0L).coerceAtLeast(0L),
                "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH"),
                "status" to json.strNonBlank("status", "COMPLETED"),
                "notes" to json.str("notes").take(500),
                "cashierName" to json.strNonBlank("cashierName", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sale_items" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "saleId" to json.str("saleId").take(128),
                "productId" to json.str("productId").take(128),
                "productName" to json.strNonBlank("productName", "Product").take(160),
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
                "saleId" to json.str("saleId").take(128),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH").take(40),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "reference" to json.str("reference").take(120),
                "receivedBy" to json.strNonBlank("receivedBy", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "purchases" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "supplierId" to json.strOrNull("supplierId")?.take(128),
                "supplierName" to json.strNonBlank("supplierName", "General Supplier").take(120),
                "invoiceNumber" to json.strNonBlank("invoiceNumber", "PO").take(80),
                "subtotalMinor" to json.longVal("subtotalMinor", 0L).coerceAtLeast(0L),
                "discountMinor" to json.longVal("discountMinor", 0L).coerceAtLeast(0L),
                "taxMinor" to json.longVal("taxMinor", 0L).coerceAtLeast(0L),
                "totalMinor" to json.longVal("totalMinor", 0L).coerceAtLeast(0L),
                "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                "status" to json.strNonBlank("status", "CONFIRMED"),
                "notes" to json.str("notes").take(500),
                "recordedBy" to json.strNonBlank("recordedBy", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "purchase_items" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "purchaseId" to json.str("purchaseId").take(128),
                "productId" to json.str("productId").take(128),
                "productName" to json.strNonBlank("productName", "Product").take(160),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "unitPurchasePriceMinor" to json.longVal("unitPurchasePriceMinor", 0L).coerceAtLeast(0L),
                "lineTotalMinor" to json.longVal("lineTotalMinor", 0L).coerceAtLeast(0L),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "suppliers" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "name" to json.strNonBlank("name", "Supplier").take(120),
                "contactPerson" to json.str("contactPerson").take(120),
                "phone" to json.str("phone").take(40),
                "email" to json.str("email").take(200),
                "address" to json.str("address").take(300),
                "notes" to json.str("notes").take(500),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "supplier_payments" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "supplierId" to json.str("supplierId").take(128),
                "purchaseId" to json.strOrNull("purchaseId")?.take(128),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH").take(40),
                "reference" to json.str("reference").take(120),
                "notes" to json.str("notes").take(500),
                "recordedBy" to json.strNonBlank("recordedBy", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customers" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "fullName" to json.strNonBlank("fullName", "Customer").take(120),
                "phone" to json.str("phone").take(40),
                "address" to json.str("address").take(300),
                "email" to json.str("email").take(200),
                "notes" to json.str("notes").take(500),
                "registeredAt" to json.longVal("registeredAt", System.currentTimeMillis()).coerceAtLeast(0L),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customer_debts" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "customerId" to json.str("customerId").take(128),
                "customerName" to json.strNonBlank("customerName", "Customer").take(120),
                "saleId" to json.strOrNull("saleId")?.take(128),
                "invoiceNumber" to json.str("invoiceNumber").take(80),
                "originalAmountMinor" to json.longVal("originalAmountMinor", 0L).coerceAtLeast(0L),
                "adjustmentsMinor" to json.longVal("adjustmentsMinor", 0L).coerceAtLeast(0L),
                "dueDate" to json.longOrNull("dueDate"),
                "notes" to json.str("notes").take(500),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "debt_payments" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "debtId" to json.str("debtId").take(128),
                "customerId" to json.str("customerId").take(128),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH").take(40),
                "receiptNumber" to json.str("receiptNumber").take(80),
                "notes" to json.str("notes").take(500),
                "recordedBy" to json.strNonBlank("recordedBy", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expenses" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "title" to json.strNonBlank("title", "Expense").take(160),
                "categoryName" to json.strNonBlank("categoryName", "Other").take(120),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "description" to json.str("description").take(500),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH").take(40),
                "transactionDate" to json.longVal("transactionDate", System.currentTimeMillis()).coerceAtLeast(0L),
                "receiptImageUri" to sanitizeSyncedImageUri(json.strOrNull("receiptImageUri"), allowEmpty = true),
                "recordedBy" to json.strNonBlank("recordedBy", "Staff").take(120),
                "editHistoryJson" to fitJsonArrayString(json.str("editHistoryJson", "[]"), 4000, trimFromEnd = false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "cash_transactions" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "direction" to json.strNonBlank("direction", "INFLOW"),
                "sourceType" to json.strNonBlank("sourceType", "SALE_PAYMENT").take(60),
                "referenceId" to json.str("referenceId").take(128),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH").take(40),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "description" to json.str("description").take(300),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "returns" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "saleId" to json.strOrNull("saleId")?.take(128),
                "purchaseId" to json.strOrNull("purchaseId")?.take(128),
                "returnType" to json.strNonBlank("returnType", "SALE_REVERSAL").take(60),
                "totalAmountMinor" to json.longVal("totalAmountMinor", 0L).coerceAtLeast(0L),
                "reason" to json.str("reason").take(500),
                "authorizedBy" to json.strNonBlank("authorizedBy", "Owner").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "notifications" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "type" to json.strNonBlank("type", "SUMMARY").take(60),
                "title" to json.strNonBlank("title", "Alert").take(160),
                "message" to json.str("message").take(1000),
                "referenceId" to json.strOrNull("referenceId")?.take(128),
                "read" to json.boolVal("read", false),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "audit_logs" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "actorName" to json.strNonBlank("actorName", "Staff").take(120),
                "actorRole" to json.strNonBlank("actorRole", "STAFF").take(60),
                "action" to json.strNonBlank("action", "EVENT").take(80),
                "entityType" to json.strNonBlank("entityType", "system").take(80),
                "entityId" to json.strNonBlank("entityId", "none").take(128),
                "details" to json.str("details").take(500),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "subscription_payments" -> mapOf(
                "userId" to (json.strOrNull("userId") ?: ownerUserId),
                "subscriptionId" to json.strNonBlank("subscriptionId", ownerUserId).take(128),
                "planCode" to json.strNonBlank("planCode", "STARTER"),
                "billingCycle" to json.strNonBlank("billingCycle", "MONTHLY"),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "provider" to json.strNonBlank("provider", "PAYVESSEL"),
                "reference" to json.strNonBlank("reference", "SUB").take(120),
                "trackingReference" to json.strOrNull("trackingReference")?.take(120),
                "virtualAccountNumber" to json.strOrNull("virtualAccountNumber")?.take(40),
                "virtualBankName" to json.strOrNull("virtualBankName")?.take(120),
                "virtualAccountName" to json.strOrNull("virtualAccountName")?.take(160),
                "accountExpiresAt" to json.strOrNull("accountExpiresAt")?.take(60),
                "verificationStatus" to "PENDING_WEBHOOK",
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "branch_transfers" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "fromBranchId" to json.str("fromBranchId").take(128),
                "fromBranchName" to json.strNonBlank("fromBranchName", "Source Branch").take(120),
                "toBranchId" to json.str("toBranchId").take(128),
                "toBranchName" to json.strNonBlank("toBranchName", "Destination Branch").take(120),
                "productId" to json.str("productId").take(128),
                "productName" to json.strNonBlank("productName", "Product").take(160),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "notes" to json.str("notes").take(400),
                "performedBy" to json.strNonBlank("performedBy", "Staff").take(120),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "cash_shifts" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "operatorName" to json.strNonBlank("operatorName", "Staff").take(120),
                "status" to json.strNonBlank("status", "OPEN").take(30),
                "openingFloatMinor" to json.longVal("openingFloatMinor", 0L).coerceAtLeast(0L),
                "expectedCashMinor" to json.longVal("expectedCashMinor", 0L),
                "countedCashMinor" to json.longVal("countedCashMinor", 0L).coerceAtLeast(0L),
                "varianceMinor" to json.longVal("varianceMinor", 0L),
                "transferTotalMinor" to json.longVal("transferTotalMinor", 0L).coerceAtLeast(0L),
                "cardTotalMinor" to json.longVal("cardTotalMinor", 0L).coerceAtLeast(0L),
                "cashSalesMinor" to json.longVal("cashSalesMinor", 0L).coerceAtLeast(0L),
                "cashExpensesMinor" to json.longVal("cashExpensesMinor", 0L).coerceAtLeast(0L),
                "notes" to json.str("notes").take(500),
                "openedAt" to json.longVal("openedAt", System.currentTimeMillis()).coerceAtLeast(0L),
                "closedAt" to json.longOrNull("closedAt"),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "quotes" -> mapOf(
                "ownerUserId" to ownerUserId,
                "businessId" to bid,
                "branchId" to json.str("branchId").take(128),
                "quoteNumber" to json.strNonBlank("quoteNumber", "QT").take(80),
                "customerId" to json.strOrNull("customerId")?.take(128),
                "customerName" to json.strNonBlank("customerName", "Walk-in Customer").take(120),
                "customerPhone" to json.str("customerPhone").take(40),
                "itemsSummaryJson" to fitJsonArrayString(json.str("itemsSummaryJson", "[]"), 15000, trimFromEnd = true),
                "subtotalMinor" to json.longVal("subtotalMinor", 0L).coerceAtLeast(0L),
                "discountMinor" to json.longVal("discountMinor", 0L).coerceAtLeast(0L),
                "taxMinor" to json.longVal("taxMinor", 0L).coerceAtLeast(0L),
                "totalMinor" to json.longVal("totalMinor", 0L).coerceAtLeast(0L),
                "validUntil" to json.longVal("validUntil", System.currentTimeMillis() + 7L * 86_400_000L).coerceAtLeast(0L),
                "status" to json.strNonBlank("status", "DRAFT").take(30),
                "convertedSaleId" to json.strOrNull("convertedSaleId")?.take(128),
                "notes" to json.str("notes").take(500),
                "createdBy" to json.strNonBlank("createdBy", "Staff").take(120),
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
                "name" to json.strNonBlank("name", existingSnap.getString("name") ?: "Business").take(120),
                "category" to json.strNonBlank("category", existingSnap.getString("category") ?: "General").take(80),
                "logoUri" to if ("logoUri" in json) sanitizeSyncedImageUri(json.str("logoUri"), allowEmpty = true) else null,
                "ownerName" to json.strNonBlank("ownerName", existingSnap.getString("ownerName") ?: "Owner").take(120),
                "phone" to json.str("phone").take(40),
                "email" to json.str("email").take(200),
                "address" to json.str("address").take(300),
                "country" to json.strNonBlank("country", "Nigeria").take(80),
                "currencyCode" to json.strNonBlank("currencyCode", "NGN").take(10),
                "taxRatePercent" to json.doubleVal("taxRatePercent", 0.0).coerceIn(0.0, 100.0),
                "taxEnabled" to json.boolVal("taxEnabled", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "branches" -> mapOf(
                "name" to json.strNonBlank("name", "Branch").take(120),
                "address" to json.str("address").take(300),
                "phone" to json.str("phone").take(40),
                "defaultBranch" to json.boolVal("defaultBranch", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_settings" -> mapOf(
                "lowStockAlertEnabled" to json.boolVal("lowStockAlertEnabled", true),
                "expiryAlertDays" to json.intVal("expiryAlertDays", 30).coerceIn(1, 3650),
                "overdueDebtAlertEnabled" to json.boolVal("overdueDebtAlertEnabled", true),
                "receiptFooter" to json.str("receiptFooter", "Thank you for your patronage!").take(300),
                "enableWholesalePricing" to json.boolVal("enableWholesalePricing", true),
                "allowNegativeStock" to json.boolVal("allowNegativeStock", false),
                "dailySalesTargetMinor" to json.longVal("dailySalesTargetMinor", 0L).coerceAtLeast(0L),
                "monthlySalesTargetMinor" to json.longVal("monthlySalesTargetMinor", 0L).coerceAtLeast(0L),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "business_members" -> mapOf(
                "userId" to (json.strOrNull("userId")?.take(128) ?: FieldValue.delete()),
                "staffName" to json.strNonBlank("staffName", "Staff").take(120),
                "staffEmail" to json.str("staffEmail").trim().lowercase().take(200),
                "staffPhone" to json.str("staffPhone").take(40),
                "roleCode" to json.strNonBlank("roleCode", "CASHIER").take(40),
                "branchId" to (json.strOrNull("branchId")?.take(128) ?: FieldValue.delete()),
                "operatorPinHash" to if ("operatorPinHash" in json) json.str("operatorPinHash").take(128) else null,
                "active" to json.boolVal("active", true),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "categories" -> mapOf(
                "name" to json.strNonBlank("name", "General").take(120),
                "description" to json.str("description").take(300),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expense_categories" -> mapOf(
                "name" to json.strNonBlank("name", "Other").take(120),
                "iconKey" to json.strNonBlank("iconKey", "receipt").take(60),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "products" -> mapOf(
                "branchId" to json.str("branchId").take(128),
                "categoryId" to json.strOrNull("categoryId")?.take(128),
                "categoryName" to json.strNonBlank("categoryName", "General").take(120),
                "name" to json.strNonBlank("name", "Product").take(160),
                "sku" to json.str("sku").take(80),
                "barcode" to json.str("barcode").take(120),
                "imageUri" to if ("imageUri" in json) sanitizeSyncedImageUri(json.str("imageUri"), allowEmpty = true) else null,
                "purchasePriceMinor" to json.longVal("purchasePriceMinor", 0L).coerceAtLeast(0L),
                "sellingPriceMinor" to json.longVal("sellingPriceMinor", 0L).coerceAtLeast(0L),
                "wholesalePriceMinor" to json.longVal("wholesalePriceMinor", 0L).coerceAtLeast(0L),
                "quantity" to json.doubleVal("quantity", 0.0).coerceAtLeast(0.0),
                "minStockLevel" to json.doubleVal("minStockLevel", 5.0).coerceAtLeast(0.0),
                "unit" to json.strNonBlank("unit", "pcs").take(40),
                "expiryDate" to json.longOrNull("expiryDate"),
                "archived" to json.boolVal("archived", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "sales" -> {
                if (existingSnap.getString("status") == "REVERSED") return null
                mapOf(
                    "status" to json.strNonBlank("status", "COMPLETED"),
                    "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                    "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                    "notes" to json.str("notes").take(500),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }
            "purchases" -> {
                if (existingSnap.getString("status") == "RETURNED") return null
                mapOf(
                    "amountPaidMinor" to json.longVal("amountPaidMinor", 0L).coerceAtLeast(0L),
                    "balanceDueMinor" to json.longVal("balanceDueMinor", 0L).coerceAtLeast(0L),
                    "status" to json.strNonBlank("status", "CONFIRMED"),
                    "notes" to json.str("notes").take(500),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }
            "suppliers" -> mapOf(
                "name" to json.strNonBlank("name", "Supplier").take(120),
                "contactPerson" to json.str("contactPerson").take(120),
                "phone" to json.str("phone").take(40),
                "email" to json.str("email").take(200),
                "address" to json.str("address").take(300),
                "notes" to json.str("notes").take(500),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customers" -> mapOf(
                "fullName" to json.strNonBlank("fullName", "Customer").take(120),
                "phone" to json.str("phone").take(40),
                "address" to json.str("address").take(300),
                "email" to json.str("email").take(200),
                "notes" to json.str("notes").take(500),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "customer_debts" -> mapOf(
                "adjustmentsMinor" to json.longVal("adjustmentsMinor", 0L).coerceAtLeast(0L),
                "dueDate" to json.longOrNull("dueDate"),
                "notes" to json.str("notes").take(500),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "expenses" -> mapOf(
                "title" to json.strNonBlank("title", "Expense").take(160),
                "categoryName" to json.strNonBlank("categoryName", "Other").take(120),
                "amountMinor" to json.longVal("amountMinor", 0L).coerceAtLeast(0L),
                "description" to json.str("description").take(500),
                "paymentMethod" to json.strNonBlank("paymentMethod", "CASH").take(40),
                "transactionDate" to json.longVal("transactionDate", System.currentTimeMillis()).coerceAtLeast(0L),
                "receiptImageUri" to sanitizeSyncedImageUri(json.strOrNull("receiptImageUri"), allowEmpty = true),
                "editHistoryJson" to fitJsonArrayString(json.str("editHistoryJson", "[]"), 4000, trimFromEnd = false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "notifications" -> mapOf(
                "read" to json.boolVal("read", false),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "cash_shifts" -> mapOf(
                "status" to json.strNonBlank("status", "CLOSED").take(30),
                "expectedCashMinor" to json.longVal("expectedCashMinor", 0L),
                "countedCashMinor" to json.longVal("countedCashMinor", 0L).coerceAtLeast(0L),
                "varianceMinor" to json.longVal("varianceMinor", 0L),
                "transferTotalMinor" to json.longVal("transferTotalMinor", 0L).coerceAtLeast(0L),
                "cardTotalMinor" to json.longVal("cardTotalMinor", 0L).coerceAtLeast(0L),
                "cashSalesMinor" to json.longVal("cashSalesMinor", 0L).coerceAtLeast(0L),
                "cashExpensesMinor" to json.longVal("cashExpensesMinor", 0L).coerceAtLeast(0L),
                "notes" to json.str("notes").take(500),
                "closedAt" to json.longOrNull("closedAt"),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            "quotes" -> mapOf(
                "status" to json.strNonBlank("status", "DRAFT").take(30),
                "convertedSaleId" to json.strOrNull("convertedSaleId")?.take(128),
                "notes" to json.str("notes").take(500),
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

    private fun JsonObject.strNonBlank(key: String, fallback: String): String =
        str(key, fallback).trim().ifBlank { fallback }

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
