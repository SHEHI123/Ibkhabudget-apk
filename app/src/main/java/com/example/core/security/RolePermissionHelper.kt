package com.example.core.security

enum class AppPermission {
    POS,
    INVENTORY,
    PURCHASES,
    EXPENSES,
    REPORTS,
    CUSTOMERS,
    SUPPLIERS,
    STAFF,
    SETTINGS,
    BILLING,
    REVERSE_SALE
}

object RolePermissionHelper {
    val ALL_ROLE_CODES: List<String> = listOf(
        "OWNER",
        "ADMIN",
        "MANAGER",
        "CASHIER",
        "INVENTORY_MANAGER",
        "ACCOUNTANT"
    )

    private val rolePermissions: Map<String, Set<AppPermission>> = mapOf(
        "OWNER" to AppPermission.entries.toSet(),
        "ADMIN" to setOf(
            AppPermission.POS,
            AppPermission.INVENTORY,
            AppPermission.PURCHASES,
            AppPermission.EXPENSES,
            AppPermission.REPORTS,
            AppPermission.CUSTOMERS,
            AppPermission.SUPPLIERS,
            AppPermission.STAFF,
            AppPermission.SETTINGS,
            AppPermission.REVERSE_SALE
        ),
        "MANAGER" to setOf(
            AppPermission.POS,
            AppPermission.INVENTORY,
            AppPermission.PURCHASES,
            AppPermission.EXPENSES,
            AppPermission.REPORTS,
            AppPermission.CUSTOMERS,
            AppPermission.SUPPLIERS,
            AppPermission.STAFF,
            AppPermission.REVERSE_SALE
        ),
        "CASHIER" to setOf(
            AppPermission.POS,
            AppPermission.CUSTOMERS
        ),
        "INVENTORY_MANAGER" to setOf(
            AppPermission.INVENTORY,
            AppPermission.PURCHASES,
            AppPermission.SUPPLIERS
        ),
        "ACCOUNTANT" to setOf(
            AppPermission.EXPENSES,
            AppPermission.REPORTS,
            AppPermission.CUSTOMERS,
            AppPermission.SUPPLIERS
        )
    )

    fun hasPermission(roleCode: String?, permission: AppPermission): Boolean {
        val normalized = roleCode?.trim()?.uppercase().orEmpty()
        return rolePermissions[normalized]?.contains(permission) == true
    }

    fun roleLabel(roleCode: String?): String = when (roleCode?.trim()?.uppercase()) {
        "OWNER" -> "Owner (Full Access)"
        "ADMIN" -> "Administrator"
        "MANAGER" -> "Store Manager"
        "CASHIER" -> "POS Cashier"
        "INVENTORY_MANAGER" -> "Inventory Manager"
        "ACCOUNTANT" -> "Accountant"
        else -> roleCode ?: "Staff"
    }

    fun roleSummary(roleCode: String?): String = when (roleCode?.trim()?.uppercase()) {
        "OWNER" -> "Full control of shops, billing, staff, reports, and reversals."
        "ADMIN" -> "Full operations, staff, settings, POS, inventory, and reports."
        "MANAGER" -> "POS, inventory, purchases, expenses, customers, suppliers, staff, and sale reversals."
        "CASHIER" -> "POS checkout, receipt printing, and customer lookup / debt payments."
        "INVENTORY_MANAGER" -> "Manage products, stock adjustments, purchase orders, and suppliers."
        "ACCOUNTANT" -> "Financial reports, operating expenses, customer debts, and supplier payables."
        else -> "Team member"
    }
}
