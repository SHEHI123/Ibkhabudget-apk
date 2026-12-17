package com.example.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.example.data.local.entity.CashTransactionEntity
import com.example.data.local.entity.CustomerDebtEntity
import com.example.data.local.entity.CustomerEntity
import com.example.data.local.entity.DebtPaymentEntity
import com.example.data.local.entity.ExpenseCategoryEntity
import com.example.data.local.entity.ExpenseEntity
import com.example.data.local.entity.PurchaseEntity
import com.example.data.local.entity.PurchaseItemEntity
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface DebtFinanceDao {
    // Customers
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCustomer(customer: CustomerEntity)

    @Update
    suspend fun updateCustomer(customer: CustomerEntity)

    @Query("SELECT * FROM customers WHERE businessId = :businessId ORDER BY fullName ASC")
    fun observeCustomers(businessId: String): Flow<List<CustomerEntity>>

    @Query("SELECT * FROM customers WHERE id = :customerId AND businessId = :businessId LIMIT 1")
    fun observeCustomerById(customerId: String, businessId: String): Flow<CustomerEntity?>

    // Customer Debts
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCustomerDebt(debt: CustomerDebtEntity)

    @Update
    suspend fun updateCustomerDebt(debt: CustomerDebtEntity)

    @Query("SELECT * FROM customer_debts WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeCustomerDebts(businessId: String): Flow<List<CustomerDebtEntity>>

    @Query("SELECT * FROM customer_debts WHERE id = :debtId AND businessId = :businessId LIMIT 1")
    suspend fun getCustomerDebtById(debtId: String, businessId: String): CustomerDebtEntity?

    @Query("SELECT * FROM customer_debts WHERE saleId = :saleId AND businessId = :businessId LIMIT 1")
    suspend fun getCustomerDebtBySaleId(saleId: String, businessId: String): CustomerDebtEntity?

    // Debt Payments
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDebtPayment(payment: DebtPaymentEntity)

    @Query("SELECT * FROM debt_payments WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeDebtPayments(businessId: String): Flow<List<DebtPaymentEntity>>

    @Query("SELECT COALESCE(SUM(amountMinor), 0) FROM debt_payments WHERE debtId = :debtId AND businessId = :businessId")
    suspend fun getTotalPaidForDebt(debtId: String, businessId: String): Long

    // Suppliers
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSupplier(supplier: SupplierEntity)

    @Update
    suspend fun updateSupplier(supplier: SupplierEntity)

    @Query("SELECT * FROM suppliers WHERE businessId = :businessId ORDER BY name ASC")
    fun observeSuppliers(businessId: String): Flow<List<SupplierEntity>>

    @Query("SELECT * FROM suppliers WHERE id = :supplierId AND businessId = :businessId LIMIT 1")
    fun observeSupplierById(supplierId: String, businessId: String): Flow<SupplierEntity?>

    // Purchases
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPurchase(purchase: PurchaseEntity)

    @Update
    suspend fun updatePurchase(purchase: PurchaseEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPurchaseItems(items: List<PurchaseItemEntity>)

    @Query("SELECT * FROM purchases WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observePurchases(businessId: String): Flow<List<PurchaseEntity>>

    @Query("SELECT * FROM purchases WHERE id = :purchaseId AND businessId = :businessId LIMIT 1")
    fun observePurchaseById(purchaseId: String, businessId: String): Flow<PurchaseEntity?>

    @Query("SELECT * FROM purchases WHERE id = :purchaseId AND businessId = :businessId LIMIT 1")
    suspend fun getPurchaseById(purchaseId: String, businessId: String): PurchaseEntity?

    @Query("SELECT * FROM purchase_items WHERE purchaseId = :purchaseId AND businessId = :businessId")
    fun observePurchaseItems(purchaseId: String, businessId: String): Flow<List<PurchaseItemEntity>>

    @Query("SELECT * FROM purchase_items WHERE purchaseId = :purchaseId AND businessId = :businessId")
    suspend fun getPurchaseItems(purchaseId: String, businessId: String): List<PurchaseItemEntity>

    // Supplier Payments
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSupplierPayment(payment: SupplierPaymentEntity)

    @Query("SELECT * FROM supplier_payments WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeSupplierPayments(businessId: String): Flow<List<SupplierPaymentEntity>>

    @Query("SELECT COALESCE(SUM(amountMinor), 0) FROM supplier_payments WHERE purchaseId = :purchaseId AND businessId = :businessId")
    suspend fun getTotalPaidForPurchase(purchaseId: String, businessId: String): Long

    // Expenses
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertExpenseCategories(categories: List<ExpenseCategoryEntity>)

    @Query("SELECT * FROM expense_categories WHERE businessId = :businessId ORDER BY name ASC")
    fun observeExpenseCategories(businessId: String): Flow<List<ExpenseCategoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertExpense(expense: ExpenseEntity)

    @Update
    suspend fun updateExpense(expense: ExpenseEntity)

    @Query("SELECT * FROM expenses WHERE businessId = :businessId ORDER BY transactionDate DESC")
    fun observeExpenses(businessId: String): Flow<List<ExpenseEntity>>

    @Query("SELECT * FROM expenses WHERE businessId = :businessId ORDER BY transactionDate DESC")
    suspend fun getExpensesOnce(businessId: String): List<ExpenseEntity>

    @Query("SELECT * FROM expenses WHERE id = :expenseId AND businessId = :businessId LIMIT 1")
    fun observeExpenseById(expenseId: String, businessId: String): Flow<ExpenseEntity?>

    // Cash Ledger
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCashTransaction(tx: CashTransactionEntity)

    @Query("SELECT * FROM cash_transactions WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeCashTransactions(businessId: String): Flow<List<CashTransactionEntity>>
}
