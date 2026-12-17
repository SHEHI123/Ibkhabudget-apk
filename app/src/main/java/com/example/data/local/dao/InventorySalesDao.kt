package com.example.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.ProductEntity
import com.example.data.local.entity.ReturnEntity
import com.example.data.local.entity.SaleEntity
import com.example.data.local.entity.SaleItemEntity
import com.example.data.local.entity.SalePaymentEntity
import com.example.data.local.entity.StockMovementEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface InventorySalesDao {
    // Categories
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCategory(category: CategoryEntity)

    @Query("SELECT * FROM categories WHERE businessId = :businessId ORDER BY name ASC")
    fun observeCategories(businessId: String): Flow<List<CategoryEntity>>

    @Query("DELETE FROM categories WHERE id = :categoryId AND businessId = :businessId")
    suspend fun deleteCategory(categoryId: String, businessId: String)

    // Products
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertProduct(product: ProductEntity)

    @Update
    suspend fun updateProduct(product: ProductEntity)

    @Query("SELECT * FROM products WHERE businessId = :businessId AND isArchived = 0 ORDER BY name ASC")
    fun observeActiveProducts(businessId: String): Flow<List<ProductEntity>>

    @Query("SELECT * FROM products WHERE businessId = :businessId ORDER BY isArchived ASC, name ASC")
    fun observeAllProducts(businessId: String): Flow<List<ProductEntity>>

    @Query("SELECT * FROM products WHERE id = :productId AND businessId = :businessId LIMIT 1")
    suspend fun getProductById(productId: String, businessId: String): ProductEntity?

    @Query("SELECT * FROM products WHERE id = :productId AND businessId = :businessId LIMIT 1")
    fun observeProductById(productId: String, businessId: String): Flow<ProductEntity?>

    @Query("SELECT * FROM products WHERE businessId = :businessId AND barcode = :barcode AND isArchived = 0 LIMIT 1")
    suspend fun getProductByBarcode(businessId: String, barcode: String): ProductEntity?

    @Query("SELECT COUNT(*) FROM products WHERE businessId = :businessId AND isArchived = 0")
    suspend fun countActiveProducts(businessId: String): Int

    @Query("SELECT * FROM products WHERE businessId = :businessId AND isArchived = 0")
    suspend fun getActiveProductsOnce(businessId: String): List<ProductEntity>

    @Query("UPDATE products SET quantity = :newQuantity, updatedAt = :updatedAt, syncStatus = 'PENDING' WHERE id = :productId AND businessId = :businessId")
    suspend fun updateProductQuantity(productId: String, businessId: String, newQuantity: Double, updatedAt: Long)

    // Stock Movements
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertStockMovement(movement: StockMovementEntity)

    @Query("SELECT * FROM stock_movements WHERE businessId = :businessId ORDER BY createdAt DESC LIMIT 200")
    fun observeStockMovements(businessId: String): Flow<List<StockMovementEntity>>

    @Query("SELECT * FROM stock_movements WHERE businessId = :businessId AND productId = :productId ORDER BY createdAt DESC")
    fun observeProductMovements(businessId: String, productId: String): Flow<List<StockMovementEntity>>

    // Sales
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSale(sale: SaleEntity)

    @Update
    suspend fun updateSale(sale: SaleEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSaleItems(items: List<SaleItemEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSalePayment(payment: SalePaymentEntity)

    @Query("SELECT * FROM sales WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeSales(businessId: String): Flow<List<SaleEntity>>

    @Query("SELECT * FROM sales WHERE businessId = :businessId ORDER BY createdAt DESC")
    suspend fun getSalesOnce(businessId: String): List<SaleEntity>

    @Query("SELECT * FROM sales WHERE id = :saleId AND businessId = :businessId LIMIT 1")
    suspend fun getSaleById(saleId: String, businessId: String): SaleEntity?

    @Query("SELECT * FROM sales WHERE id = :saleId AND businessId = :businessId LIMIT 1")
    fun observeSaleById(saleId: String, businessId: String): Flow<SaleEntity?>

    @Query("SELECT * FROM sale_items WHERE saleId = :saleId AND businessId = :businessId")
    fun observeSaleItems(saleId: String, businessId: String): Flow<List<SaleItemEntity>>

    @Query("SELECT * FROM sale_items WHERE saleId = :saleId AND businessId = :businessId")
    suspend fun getSaleItems(saleId: String, businessId: String): List<SaleItemEntity>

    @Query("SELECT * FROM sale_items WHERE businessId = :businessId")
    fun observeAllSaleItems(businessId: String): Flow<List<SaleItemEntity>>

    @Query("SELECT * FROM sale_payments WHERE saleId = :saleId AND businessId = :businessId ORDER BY createdAt DESC")
    fun observeSalePayments(saleId: String, businessId: String): Flow<List<SalePaymentEntity>>

    @Query("SELECT * FROM sale_payments WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeAllSalePayments(businessId: String): Flow<List<SalePaymentEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertReturn(returnEntity: ReturnEntity)

    @Query("SELECT * FROM returns WHERE businessId = :businessId ORDER BY createdAt DESC")
    fun observeReturns(businessId: String): Flow<List<ReturnEntity>>
}
