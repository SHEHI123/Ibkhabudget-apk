package com.example.ui.navigation

import kotlinx.serialization.Serializable

sealed interface AppRoute {
    @Serializable data object Splash : AppRoute
    @Serializable data object Onboarding : AppRoute
    @Serializable data object Login : AppRoute
    @Serializable data object Register : AppRoute
    @Serializable data object PasswordRecovery : AppRoute
    @Serializable data object PinLock : AppRoute
    @Serializable data object BusinessRegister : AppRoute
    @Serializable data object BusinessSelect : AppRoute

    // 5 Main Bottom Nav Destinations
    @Serializable data object Dashboard : AppRoute
    @Serializable data object ProductList : AppRoute
    @Serializable data object Pos : AppRoute
    @Serializable data object Reports : AppRoute
    @Serializable data object Profile : AppRoute

    // Inventory & Stock
    @Serializable data class AddEditProduct(val productId: String? = null) : AppRoute
    @Serializable data class ProductDetail(val productId: String) : AppRoute
    @Serializable data object Categories : AppRoute
    @Serializable data object StockHistory : AppRoute
    @Serializable data class StockAdjust(val productId: String? = null) : AppRoute
    @Serializable data class BarcodeScanner(val returnTarget: String = "POS") : AppRoute

    // Sales & POS
    @Serializable data object CartCheckout : AppRoute
    @Serializable data object SalesHistory : AppRoute
    @Serializable data class SaleDetail(val saleId: String) : AppRoute
    @Serializable data class DigitalReceipt(val saleId: String) : AppRoute

    // Purchases & Suppliers
    @Serializable data object Purchases : AppRoute
    @Serializable data class PurchaseDetail(val purchaseId: String) : AppRoute
    @Serializable data object SupplierList : AppRoute
    @Serializable data class SupplierDetail(val supplierId: String) : AppRoute

    // Customers & Debts
    @Serializable data object CustomerList : AppRoute
    @Serializable data object AddCustomer : AppRoute
    @Serializable data class CustomerDetail(val customerId: String) : AppRoute
    @Serializable data object CustomerDebts : AppRoute
    @Serializable data class DebtPayment(val debtId: String) : AppRoute
    @Serializable data class CustomerStatement(val customerId: String) : AppRoute

    // Expenses & Financial Statements
    @Serializable data object ExpenseList : AppRoute
    @Serializable data object AddExpense : AppRoute
    @Serializable data class ExpenseDetail(val expenseId: String) : AppRoute
    @Serializable data object ProfitLoss : AppRoute
    @Serializable data object StockValuation : AppRoute
    @Serializable data object CashFlow : AppRoute

    // Governance, Staff, Subscriptions, Settings
    @Serializable data object StaffManagement : AppRoute
    @Serializable data object Notifications : AppRoute
    @Serializable data object Subscriptions : AppRoute
    @Serializable data class SubscriptionCheckout(val planCode: String, val billingCycle: String) : AppRoute
    @Serializable data object PaymentHistory : AppRoute
    @Serializable data object BusinessSettings : AppRoute
    @Serializable data object UserProfileEdit : AppRoute
    @Serializable data object LanguageSettings : AppRoute
    @Serializable data object HelpSupport : AppRoute
}
