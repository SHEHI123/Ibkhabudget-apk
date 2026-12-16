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
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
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
        SyncQueueEntity::class,
        ReturnEntity::class,
        BusinessSettingsEntity::class
    ],
    version = 2,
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

        fun getInstance(context: Context): IbKhaDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    IbKhaDatabase::class.java,
                    "ibkhabudget.db"
                )
                    .addMigrations(MIGRATION_1_2)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
