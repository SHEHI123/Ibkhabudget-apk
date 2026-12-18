package com.example.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.example.data.local.dao.AuthBusinessDao
import com.example.data.local.dao.DebtFinanceDao
import com.example.data.local.dao.GovernanceSyncDao
import com.example.data.local.dao.InventorySalesDao
import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BranchTransferEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.CashShiftEntity
import com.example.data.local.entity.CashTransactionEntity
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.CustomerDebtEntity
import com.example.data.local.entity.CustomerEntity
import com.example.data.local.entity.DebtPaymentEntity
import com.example.data.local.entity.ExpenseCategoryEntity
import com.example.data.local.entity.ExpenseEntity
import com.example.data.local.entity.NotificationEntity
import com.example.data.local.entity.PermissionEntity
import com.example.data.local.entity.ProductEntity
import com.example.data.local.entity.PurchaseEntity
import com.example.data.local.entity.PurchaseItemEntity
import com.example.data.local.entity.QuoteEntity
import com.example.data.local.entity.ReturnEntity
import com.example.data.local.entity.RoleEntity
import com.example.data.local.entity.SaleEntity
import com.example.data.local.entity.SaleItemEntity
import com.example.data.local.entity.SalePaymentEntity
import com.example.data.local.entity.StockMovementEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import com.example.data.local.entity.SyncQueueEntity
import com.example.data.local.entity.UserEntity

@Database(
    entities = [
        UserEntity::class,
        BusinessEntity::class,
        BusinessMemberEntity::class,
        RoleEntity::class,
        PermissionEntity::class,
        BranchEntity::class,
        CategoryEntity::class,
        ProductEntity::class,
        StockMovementEntity::class,
        SaleEntity::class,
        SaleItemEntity::class,
        SalePaymentEntity::class,
        PurchaseEntity::class,
        PurchaseItemEntity::class,
        CustomerEntity::class,
        CustomerDebtEntity::class,
        DebtPaymentEntity::class,
        SupplierEntity::class,
        SupplierPaymentEntity::class,
        ExpenseEntity::class,
        ExpenseCategoryEntity::class,
        CashTransactionEntity::class,
        SubscriptionEntity::class,
        SubscriptionPlanEntity::class,
        SubscriptionPaymentEntity::class,
        NotificationEntity::class,
        AuditLogEntity::class,
        BranchTransferEntity::class,
        CashShiftEntity::class,
        QuoteEntity::class,
        SyncQueueEntity::class,
        ReturnEntity::class,
        BusinessSettingsEntity::class
    ],
    version = 4,
    exportSchema = false
)
abstract class IbKhaDatabase : RoomDatabase() {
    abstract fun authBusinessDao(): AuthBusinessDao
    abstract fun inventorySalesDao(): InventorySalesDao
    abstract fun debtFinanceDao(): DebtFinanceDao
    abstract fun governanceSyncDao(): GovernanceSyncDao

    companion object {
        @Volatile
        private var INSTANCE: IbKhaDatabase? = null

        val MIGRATION_1_2: Migration = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN maxBranches INTEGER NOT NULL DEFAULT 1")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN maxStaff INTEGER NOT NULL DEFAULT 2")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN monthlyExportLimit INTEGER NOT NULL DEFAULT 5")
            }
        }

        val MIGRATION_2_3: Migration = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureBulkImport INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureQuotes INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureWholesale INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureStarterReports INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureCashShifts INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureAutoReorder INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureDeepAnalytics INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureBranchTransfers INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE subscription_plans ADD COLUMN featureAuditExport INTEGER NOT NULL DEFAULT 0")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS branch_transfers (
                        id TEXT NOT NULL PRIMARY KEY,
                        businessId TEXT NOT NULL,
                        fromBranchId TEXT NOT NULL,
                        fromBranchName TEXT NOT NULL,
                        toBranchId TEXT NOT NULL,
                        toBranchName TEXT NOT NULL,
                        productId TEXT NOT NULL,
                        productName TEXT NOT NULL,
                        quantity REAL NOT NULL,
                        notes TEXT NOT NULL,
                        performedBy TEXT NOT NULL,
                        createdAt INTEGER NOT NULL,
                        syncStatus TEXT NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS index_branch_transfers_businessId ON branch_transfers (businessId)")
                db.execSQL("CREATE INDEX IF NOT EXISTS index_branch_transfers_createdAt ON branch_transfers (createdAt)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS cash_shifts (
                        id TEXT NOT NULL PRIMARY KEY,
                        businessId TEXT NOT NULL,
                        branchId TEXT NOT NULL,
                        operatorName TEXT NOT NULL,
                        status TEXT NOT NULL,
                        openingFloatMinor INTEGER NOT NULL,
                        expectedCashMinor INTEGER NOT NULL,
                        countedCashMinor INTEGER NOT NULL,
                        varianceMinor INTEGER NOT NULL,
                        transferTotalMinor INTEGER NOT NULL,
                        cardTotalMinor INTEGER NOT NULL,
                        cashSalesMinor INTEGER NOT NULL,
                        cashExpensesMinor INTEGER NOT NULL,
                        notes TEXT NOT NULL,
                        openedAt INTEGER NOT NULL,
                        closedAt INTEGER,
                        createdAt INTEGER NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        syncStatus TEXT NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS index_cash_shifts_businessId ON cash_shifts (businessId)")
                db.execSQL("CREATE INDEX IF NOT EXISTS index_cash_shifts_openedAt ON cash_shifts (openedAt)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS quotes (
                        id TEXT NOT NULL PRIMARY KEY,
                        businessId TEXT NOT NULL,
                        branchId TEXT NOT NULL,
                        quoteNumber TEXT NOT NULL,
                        customerId TEXT,
                        customerName TEXT NOT NULL,
                        customerPhone TEXT NOT NULL,
                        itemsSummaryJson TEXT NOT NULL,
                        subtotalMinor INTEGER NOT NULL,
                        discountMinor INTEGER NOT NULL,
                        taxMinor INTEGER NOT NULL,
                        totalMinor INTEGER NOT NULL,
                        validUntil INTEGER NOT NULL,
                        status TEXT NOT NULL,
                        convertedSaleId TEXT,
                        notes TEXT NOT NULL,
                        createdBy TEXT NOT NULL,
                        createdAt INTEGER NOT NULL,
                        updatedAt INTEGER NOT NULL,
                        syncStatus TEXT NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS index_quotes_businessId ON quotes (businessId)")
                db.execSQL("CREATE INDEX IF NOT EXISTS index_quotes_createdAt ON quotes (createdAt)")
            }
        }

        val MIGRATION_3_4: Migration = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE business_settings ADD COLUMN dailySalesTargetMinor INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE business_settings ADD COLUMN monthlySalesTargetMinor INTEGER NOT NULL DEFAULT 0")
            }
        }

        fun getInstance(context: Context): IbKhaDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    IbKhaDatabase::class.java,
                    "ibkhabudget.db"
                )
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
