package com.example.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "users",
    indices = [Index(value = ["email"], unique = true)]
)
data class UserEntity(
    @PrimaryKey val id: String,
    val fullName: String,
    val email: String,
    val phone: String = "",
    val passwordHash: String,
    val avatarUri: String? = null,
    val emailVerified: Boolean = false,
    val pinHash: String? = null,
    val biometricEnabled: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "businesses",
    indices = [Index(value = ["ownerUserId"])]
)
data class BusinessEntity(
    @PrimaryKey val id: String,
    val ownerUserId: String,
    val name: String,
    val category: String,
    val logoUri: String? = null,
    val ownerName: String,
    val phone: String,
    val email: String,
    val address: String,
    val country: String = "Nigeria",
    val currencyCode: String = "NGN",
    val openingDate: Long = System.currentTimeMillis(),
    val taxRatePercent: Double = 0.0,
    val taxEnabled: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "roles",
    indices = [Index(value = ["code"], unique = true)]
)
data class RoleEntity(
    @PrimaryKey val id: String,
    val code: String,
    val displayName: String,
    val description: String
)

@Entity(
    tableName = "permissions",
    indices = [Index(value = ["roleId"])]
)
data class PermissionEntity(
    @PrimaryKey val id: String,
    val roleId: String,
    val permissionKey: String
)

@Entity(
    tableName = "business_members",
    indices = [Index(value = ["businessId"]), Index(value = ["userId"])]
)
data class BusinessMemberEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val userId: String? = null,
    val staffName: String,
    val staffEmail: String,
    val staffPhone: String = "",
    val roleCode: String,
    val branchId: String? = null,
    val pinCodeHash: String? = null,
    val isActive: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "branches",
    indices = [Index(value = ["businessId"])]
)
data class BranchEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val name: String,
    val address: String = "",
    val phone: String = "",
    val isDefault: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "business_settings",
    indices = [Index(value = ["businessId"], unique = true)]
)
data class BusinessSettingsEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val lowStockAlertEnabled: Boolean = true,
    val expiryAlertDays: Int = 30,
    val overdueDebtAlertEnabled: Boolean = true,
    val receiptFooter: String = "Thank you for your patronage!",
    val enableWholesalePricing: Boolean = true,
    val allowNegativeStock: Boolean = false,
    val dailySalesTargetMinor: Long = 0L,
    val monthlySalesTargetMinor: Long = 0L,
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)
