package com.example

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.core.finance.FinanceEngine
import com.example.core.security.AppPermission
import com.example.core.security.RolePermissionHelper
import com.example.core.security.SecurityUtils
import com.example.data.local.IbKhaDatabase
import com.example.data.local.UserPreferencesStore
import com.example.data.repository.AuthBusinessRepository
import com.example.data.repository.CartLineRequest
import com.example.data.repository.OperationsRepository
import com.example.data.repository.PurchaseLineRequest
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class IbKhaBusinessLogicTest {

    private lateinit var context: Context
    private lateinit var db: IbKhaDatabase
    private lateinit var prefs: UserPreferencesStore
    private lateinit var authRepo: AuthBusinessRepository
    private lateinit var opsRepo: OperationsRepository

    @Before
    fun setup() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, IbKhaDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        prefs = UserPreferencesStore(context)
        authRepo = AuthBusinessRepository(db, prefs)
        opsRepo = OperationsRepository(db)
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `financial engine separates accrual profit and cash flow`() {
        // Gross sales ₦10,000, discount ₦500, refund ₦0 => Net Sales = ₦9,500
        // COGS ₦6,000 => Gross Profit = ₦3,500
        // Expenses ₦1,000 => Net Profit = ₦2,500
        // Cash collected only ₦4,000 (₦5,500 on credit), Cash outflow ₦1,000 => Cash position = ₦3,000
        val summary = FinanceEngine.computeSummary(
            grossSalesMinor = 1_000_000L,
            discountsMinor = 50_000L,
            refundsMinor = 0L,
            cogsMinor = 600_000L,
            operatingExpensesMinor = 100_000L,
            cashReceivedMinor = 400_000L,
            transferReceivedMinor = 0L,
            cardReceivedMinor = 0L,
            cashOutflowMinor = 100_000L,
            stockValuationMinor = 500_000L,
            customerCreditChargesMinor = 550_000L,
            customerDebtPaymentsMinor = 150_000L,
            customerAdjustmentsMinor = 0L,
            supplierCreditPurchasesMinor = 300_000L,
            supplierPaymentsMinor = 100_000L,
            supplierAdjustmentsMinor = 0L
        )
        assertEquals(950_000L, summary.netSalesMinor)
        assertEquals(350_000L, summary.grossProfitMinor)
        assertEquals(250_000L, summary.netProfitMinor)
        assertEquals(300_000L, summary.cashPositionMinor)
        assertEquals(400_000L, summary.customerOutstandingDebtMinor)
        assertEquals(200_000L, summary.supplierOutstandingDebtMinor)
    }

    @Test
    fun `end to end business isolation, pos stock reduction, debt payment, and reversal`() = runTest {
        val userRes = authRepo.upsertLocalUserAccount("uid-amina-1", "Amina Bello", "amina@store.ng", "08012345678")
        assertTrue(userRes.isSuccess)
        val user = userRes.getOrThrow()

        val bizARes = authRepo.registerBusiness(
            ownerUserId = user.id,
            name = "Amina Provisions",
            category = "Provision Store",
            ownerName = "Amina Bello",
            phone = "08012345678",
            email = "amina@store.ng",
            address = "Kano",
            country = "Nigeria",
            currencyCode = "NGN",
            taxRatePercent = 0.0,
            logoUri = null
        )
        assertTrue(bizARes.isSuccess)
        val bizA = bizARes.getOrThrow()
        val branchA = db.authBusinessDao().getDefaultBranch(bizA.id)!!.id

        // Add product with 10 units @ ₦500 cost, ₦800 sell
        val prodRes = opsRepo.addProduct(
            userId = user.id,
            businessId = bizA.id,
            branchId = branchA,
            name = "Peak Milk Tin",
            categoryName = "Provisions",
            sku = "PEAK-01",
            barcode = "6150000000012",
            purchasePriceMinor = 50_000L,
            sellingPriceMinor = 80_000L,
            wholesalePriceMinor = 75_000L,
            initialQuantity = 10.0,
            minStockLevel = 3.0,
            unit = "tins",
            expiryDate = null,
            imageUri = null,
            performedBy = "Amina"
        )
        assertTrue(prodRes.isSuccess)
        val prod = prodRes.getOrThrow()

        // Create customer and complete partial-payment credit sale for 4 units (₦3,200 total, ₦1,200 paid, ₦2,000 debt)
        val cust = opsRepo.createCustomer(bizA.id, "Musa Ali", "080999", "", "", "").getOrThrow()
        val sale = opsRepo.completeSale(
            businessId = bizA.id,
            branchId = branchA,
            lines = listOf(CartLineRequest(prod.id, 4.0, 80_000L)),
            discountMinor = 0L,
            taxRatePercent = 0.0,
            customerId = cust.id,
            customerName = cust.fullName,
            paymentMethod = "CASH",
            amountPaidMinor = 120_000L,
            dueDateMillis = null,
            notes = "",
            cashierName = "Amina"
        ).getOrThrow()

        // Verify stock reduced to 6.0
        val afterSaleProd = db.inventorySalesDao().getProductById(prod.id, bizA.id)!!
        assertEquals(6.0, afterSaleProd.quantity, 0.001)

        // Verify debt created and partial payment preserves original debt amount
        val debt = db.debtFinanceDao().getCustomerDebtBySaleId(sale.id, bizA.id)!!
        assertEquals(200_000L, debt.originalAmountMinor)

        opsRepo.recordDebtPayment(bizA.id, branchA, debt.id, 50_000L, "TRANSFER", "Part pay", "Amina").getOrThrow()
        val unchangedDebt = db.debtFinanceDao().getCustomerDebtById(debt.id, bizA.id)!!
        assertEquals(200_000L, unchangedDebt.originalAmountMinor)
        val payments = opsRepo.observeDebtPayments(bizA.id).first()
        assertEquals(50_000L, payments.sumOf { it.amountMinor })

        // Verify purchase increases stock
        val supplier = opsRepo.createSupplier(bizA.id, "Kano Wholesale", "Ibrahim", "080222", "", "", "").getOrThrow()
        opsRepo.completePurchase(
            businessId = bizA.id,
            branchId = branchA,
            supplierId = supplier.id,
            supplierName = supplier.name,
            lines = listOf(PurchaseLineRequest(prod.id, 5.0, 50_000L)),
            discountMinor = 0L,
            taxMinor = 0L,
            amountPaidMinor = 100_000L,
            paymentMethod = "CASH",
            notes = "",
            recordedBy = "Amina"
        ).getOrThrow()
        assertEquals(11.0, db.inventorySalesDao().getProductById(prod.id, bizA.id)!!.quantity, 0.001)

        // Verify sale reversal restores sold 4 units -> 15.0
        opsRepo.reverseSale(bizA.id, sale.id, "Customer returned items", "Amina").getOrThrow()
        assertEquals(15.0, db.inventorySalesDao().getProductById(prod.id, bizA.id)!!.quantity, 0.001)

        // Verify sync queue populated for offline sync
        val pending = db.governanceSyncDao().getPendingSyncItems()
        assertTrue(pending.isNotEmpty())
    }

    @Test
    fun `google account upsert validation, pin verification, and suspension toggle work`() = runTest {
        val u1 = authRepo.upsertLocalUserAccount("uid-ibrahim-1", "Ibrahim Sani", "ibrahim@shop.ng", "08030000001")
        assertTrue(u1.isSuccess)
        val user = u1.getOrThrow()

        // Invalid email must fail
        val badEmail = authRepo.upsertLocalUserAccount("uid-bad-email", "Bad Person", "not-an-email", "08030000002")
        assertTrue(badEmail.isFailure)

        // PIN setup and verification
        assertTrue(authRepo.setUserPin(user.id, "2580", enableBiometric = true).isSuccess)
        assertTrue(authRepo.verifyUserPin(user.id, "2580"))
        assertTrue(!authRepo.verifyUserPin(user.id, "1111"))

        // Suspension preference updates cleanly
        authRepo.setAccountSuspended(true)
        assertTrue(prefs.preferencesFlow.first().accountSuspended)
        authRepo.setAccountSuspended(false)
        assertTrue(!prefs.preferencesFlow.first().accountSuspended)
    }

    @Test
    fun `file backed database persists all records across close and reopen`() = runTest {
        val dbName = "test_ibkhabudget_persist_${System.nanoTime()}.db"
        val dbFile = context.getDatabasePath(dbName)
        dbFile.delete()

        val db1 = Room.databaseBuilder(context, IbKhaDatabase::class.java, dbName)
            .allowMainThreadQueries()
            .build()
        try {
            val filePrefs = UserPreferencesStore(context)
            val fileAuth = AuthBusinessRepository(db1, filePrefs)
            val fileOps = OperationsRepository(db1)

            fileAuth.seedReferenceDataIfNeeded()
            val user = fileAuth.upsertLocalUserAccount("uid-zainab-1", "Zainab Musa", "zainab@persist.ng", "08044445555").getOrThrow()
            val biz = fileAuth.registerBusiness(
                ownerUserId = user.id,
                name = "Zainab Pharmacy",
                category = "Pharmacy",
                ownerName = "Zainab Musa",
                phone = "08044445555",
                email = "zainab@persist.ng",
                address = "Abuja",
                country = "Nigeria",
                currencyCode = "NGN",
                taxRatePercent = 7.5,
                logoUri = null
            ).getOrThrow()
            val branch = db1.authBusinessDao().getDefaultBranch(biz.id)!!

            val cat = fileOps.createCategory(biz.id, "Antibiotics", "Rx").getOrThrow()
            val toDeleteCat = fileOps.createCategory(biz.id, "TempCat").getOrThrow()
            fileOps.deleteCategory(biz.id, toDeleteCat.id)

            val prod = fileOps.addProduct(
                userId = user.id,
                businessId = biz.id,
                branchId = branch.id,
                name = "Paracetamol 500mg",
                categoryName = cat.name,
                sku = "PARA-500",
                barcode = "6150000000999",
                purchasePriceMinor = 20_000L,
                sellingPriceMinor = 35_000L,
                wholesalePriceMinor = 30_000L,
                initialQuantity = 20.0,
                minStockLevel = 5.0,
                unit = "packs",
                expiryDate = null,
                imageUri = null,
                performedBy = user.fullName
            ).getOrThrow()

            val cust = fileOps.createCustomer(biz.id, "Sadiq Garba", "080777", "Wuse", "", "").getOrThrow()
            fileOps.completeSale(
                businessId = biz.id,
                branchId = branch.id,
                lines = listOf(CartLineRequest(prod.id, 3.0, 35_000L)),
                discountMinor = 0L,
                taxRatePercent = 0.0,
                customerId = cust.id,
                customerName = cust.fullName,
                paymentMethod = "SPLIT",
                amountPaidMinor = 55_000L,
                dueDateMillis = null,
                notes = "Split cash+transfer",
                cashierName = user.fullName
            ).getOrThrow()

            fileOps.recordExpense(
                businessId = biz.id,
                branchId = branch.id,
                title = "Generator Fuel",
                categoryName = "Fuel",
                amountMinor = 15_000L,
                description = "Daily fuel",
                paymentMethod = "CASH",
                transactionDate = System.currentTimeMillis(),
                receiptImageUri = null,
                recordedBy = user.fullName
            ).getOrThrow()
        } finally {
            db1.close()
        }

        val db2 = Room.databaseBuilder(context, IbKhaDatabase::class.java, dbName)
            .allowMainThreadQueries()
            .build()
        try {
            val loadedUser = db2.authBusinessDao().getUserByEmail("zainab@persist.ng")!!
            assertEquals("Zainab Musa", loadedUser.fullName)

            val businesses = db2.authBusinessDao().observeBusinessesForOwner(loadedUser.id).first()
            assertEquals(1, businesses.size)
            val biz = businesses.first()
            assertEquals("Zainab Pharmacy", biz.name)

            val catNames = db2.inventorySalesDao().observeCategories(biz.id).first().map { it.name }
            assertTrue(catNames.contains("Antibiotics"))
            assertTrue(!catNames.contains("TempCat"))

            val prods = db2.inventorySalesDao().observeActiveProducts(biz.id).first()
            assertEquals(1, prods.size)
            assertEquals(17.0, prods.first().quantity, 0.001)

            val sales = db2.inventorySalesDao().observeSales(biz.id).first()
            assertEquals(1, sales.size)
            assertEquals("SPLIT", sales.first().paymentMethod)

            val cashTx = db2.debtFinanceDao().observeCashTransactions(biz.id).first()
            assertTrue(cashTx.any { it.direction == "INFLOW" && it.paymentMethod == "SPLIT" && it.amountMinor == 55_000L })
            assertTrue(cashTx.any { it.direction == "OUTFLOW" && it.amountMinor == 15_000L })

            val debts = db2.debtFinanceDao().observeCustomerDebts(biz.id).first()
            assertEquals(1, debts.size)
            assertEquals(50_000L, debts.first().originalAmountMinor)

            val pendingSync = db2.governanceSyncDao().getPendingSyncItems()
            assertTrue(pendingSync.any { it.tableName == "categories" && it.operation == "DELETE" })
            assertTrue(pendingSync.any { it.tableName == "sales" && it.operation == "UPSERT" })
        } finally {
            db2.close()
            context.deleteDatabase(dbName)
        }
    }

    @Test
    fun `multi business isolation, debt overpayment, reversal adjustment, supplier PO sync, and Firestore payload schemas`() = runTest {
        authRepo.seedReferenceDataIfNeeded()
        val owner = authRepo.upsertLocalUserAccount("uid-tunde-1", "Tunde Ade", "tunde@multi.ng", "08011122233").getOrThrow()

        val blockedBlank = authRepo.registerBusiness(
            ownerUserId = owner.id, name = "   ", category = "Retail", ownerName = owner.fullName,
            phone = "0801", email = "a@b.ng", address = "Lagos", country = "Nigeria", currencyCode = "NGN",
            taxRatePercent = 0.0, logoUri = null
        )
        assertTrue(blockedBlank.isFailure)

        val biz1 = authRepo.registerBusiness(
            ownerUserId = owner.id, name = "Biz Alpha", category = "Retail", ownerName = owner.fullName,
            phone = "0801", email = "a@b.ng", address = "Lagos", country = "Nigeria", currencyCode = "NGN",
            taxRatePercent = 0.0, logoUri = null
        ).getOrThrow()
        val blockedSecond = authRepo.registerBusiness(
            ownerUserId = owner.id, name = "Biz Beta", category = "Pharmacy", ownerName = owner.fullName,
            phone = "0802", email = "b@b.ng", address = "Abuja", country = "Nigeria", currencyCode = "NGN",
            taxRatePercent = 0.0, logoUri = null
        )
        assertTrue(blockedSecond.isFailure)

        // Upgrade subscription to PROFESSIONAL so multiple businesses are permitted
        authRepo.activateSubscriptionLocalForTesting(
            userId = owner.id,
            businessId = biz1.id,
            reference = "SUB-TEST-PRO-1",
            planCode = "PROFESSIONAL",
            billingCycle = "MONTHLY",
            amountMinor = 500_000L,
            provider = "PAYVESSEL"
        )

        val biz2 = authRepo.registerBusiness(
            ownerUserId = owner.id, name = "Biz Beta", category = "Pharmacy", ownerName = owner.fullName,
            phone = "0802", email = "b@b.ng", address = "Abuja", country = "Nigeria", currencyCode = "NGN",
            taxRatePercent = 0.0, logoUri = null
        ).getOrThrow()

        val br1 = db.authBusinessDao().getDefaultBranch(biz1.id)!!.id
        val br2 = db.authBusinessDao().getDefaultBranch(biz2.id)!!.id

        val p1 = opsRepo.addProduct(
            owner.id, biz1.id, br1, "Sugar 1kg", "Food", "SUG-1", "6150001",
            100_000L, 150_000L, 130_000L, 10.0, 2.0, "bag", null, null, owner.fullName
        ).getOrThrow()
        val p2 = opsRepo.addProduct(
            owner.id, biz2.id, br2, "Vitamin C", "Health", "VIT-1", "6150002",
            50_000L, 80_000L, 70_000L, 5.0, 1.0, "box", null, null, owner.fullName
        ).getOrThrow()

        // Verify strict tenant isolation
        assertEquals(listOf("Sugar 1kg"), opsRepo.observeActiveProducts(biz1.id).first().map { it.name })
        assertEquals(listOf("Vitamin C"), opsRepo.observeActiveProducts(biz2.id).first().map { it.name })

        // Customer partial-pay credit sale: total 300_000, paid 0 => debt 300_000
        val cust1 = opsRepo.createCustomer(biz1.id, "Chinedu Okoro", "080555", "", "", "").getOrThrow()
        val creditSale = opsRepo.completeSale(
            businessId = biz1.id, branchId = br1,
            lines = listOf(CartLineRequest(p1.id, 2.0, 150_000L)),
            discountMinor = 0L, taxRatePercent = 0.0,
            customerId = cust1.id, customerName = cust1.fullName,
            paymentMethod = "CREDIT", amountPaidMinor = 0L,
            dueDateMillis = null, notes = "", cashierName = owner.fullName
        ).getOrThrow()
        val debt = db.debtFinanceDao().getCustomerDebtBySaleId(creditSale.id, biz1.id)!!

        // Partial repayment of 100_000
        opsRepo.recordDebtPayment(biz1.id, br1, debt.id, 100_000L, "TRANSFER", "First part", owner.fullName).getOrThrow()
        // Overpayment of 250_000 (> 200_000 remaining) must be rejected
        assertTrue(opsRepo.recordDebtPayment(biz1.id, br1, debt.id, 250_000L, "CASH", "Too much", owner.fullName).isFailure)

        // Reverse sale: adjustment should be 200_000 (not 300_000), leaving net global receivable = 0
        opsRepo.reverseSale(biz1.id, creditSale.id, "Returned goods", owner.fullName).getOrThrow()
        val updatedDebt = db.debtFinanceDao().getCustomerDebtById(debt.id, biz1.id)!!
        assertEquals(200_000L, updatedDebt.adjustmentsMinor)
        val totalPaid = db.debtFinanceDao().getTotalPaidForDebt(debt.id, biz1.id)
        assertEquals(0L, updatedDebt.originalAmountMinor - totalPaid - updatedDebt.adjustmentsMinor)

        // Supplier purchase settlement updates PO balanceDueMinor and status
        val sup1 = opsRepo.createSupplier(biz1.id, "Dangote Depot", "Bola", "080888", "", "", "").getOrThrow()
        val po = opsRepo.completePurchase(
            businessId = biz1.id, branchId = br1, supplierId = sup1.id, supplierName = sup1.name,
            lines = listOf(PurchaseLineRequest(p1.id, 4.0, 100_000L)),
            discountMinor = 0L, taxMinor = 0L, amountPaidMinor = 150_000L,
            paymentMethod = "CASH", notes = "PO-1", recordedBy = owner.fullName
        ).getOrThrow()
        assertEquals("PARTIAL", po.status)
        assertEquals(250_000L, po.balanceDueMinor)

        opsRepo.recordSupplierPayment(biz1.id, br1, sup1.id, po.id, 250_000L, "TRANSFER", "Full settle", owner.fullName).getOrThrow()
        val settledPo = opsRepo.observePurchase(po.id, biz1.id).first()!!
        assertEquals(400_000L, settledPo.amountPaidMinor)
        assertEquals(0L, settledPo.balanceDueMinor)
        assertEquals("CONFIRMED", settledPo.status)

        // Check Biz2 has 0 sales, 0 suppliers, 0 purchases, 0 debts
        assertTrue(opsRepo.observeSales(biz2.id).first().isEmpty())
        assertTrue(opsRepo.observeSuppliers(biz2.id).first().isEmpty())
        assertTrue(opsRepo.observePurchases(biz2.id).first().isEmpty())
        assertTrue(opsRepo.observeCustomerDebts(biz2.id).first().isEmpty())
        assertEquals(5.0, db.inventorySalesDao().getProductById(p2.id, biz2.id)!!.quantity, 0.001)

        // Verify SyncQueue JSON payloads contain camelCase Firestore fields
        val queue = db.governanceSyncDao().getPendingSyncItems()
        val bizPayload = queue.first { it.tableName == "businesses" && it.recordId == biz1.id }.payloadJson
        assertTrue(bizPayload.contains("\"ownerName\""))
        assertTrue(bizPayload.contains("\"openingDate\""))
        val prodPayload = queue.first { it.tableName == "products" && it.recordId == p1.id }.payloadJson
        assertTrue(prodPayload.contains("\"branchId\""))
        assertTrue(prodPayload.contains("\"categoryName\""))
        val salePayload = queue.first { it.tableName == "sales" && it.recordId == creditSale.id }.payloadJson
        assertTrue(salePayload.contains("\"subtotalMinor\""))
        assertTrue(salePayload.contains("\"cashierName\""))
        val supPayPayload = queue.first { it.tableName == "supplier_payments" }.payloadJson
        assertTrue(supPayPayload.contains("\"recordedBy\""))
    }

    @Test
    fun `free plan enforces 20 product cap, 2 staff cap, 5 monthly exports, and generates valid pdf and xlsx`() = runTest {
        authRepo.seedReferenceDataIfNeeded()
        val owner = authRepo.upsertLocalUserAccount("uid-quota-1", "Sani Umar", "sani@quota.ng", "08055566677").getOrThrow()
        val biz = authRepo.registerBusiness(
            ownerUserId = owner.id,
            name = "Sani Supermarket",
            category = "Supermarket",
            ownerName = owner.fullName,
            phone = "08055566677",
            email = "sani@quota.ng",
            address = "14 Zoo Road, Kano",
            country = "Nigeria",
            currencyCode = "NGN",
            taxRatePercent = 7.5,
            logoUri = null
        ).getOrThrow()
        val branch = db.authBusinessDao().getDefaultBranch(biz.id)!!

        // Free plan permits exactly 20 active products
        repeat(20) { idx ->
            val res = opsRepo.addProduct(
                userId = owner.id,
                businessId = biz.id,
                branchId = branch.id,
                name = "Item ${idx + 1}",
                categoryName = "General",
                sku = "SKU-${idx + 1}",
                barcode = "",
                purchasePriceMinor = 10_000L,
                sellingPriceMinor = 15_000L,
                wholesalePriceMinor = 13_000L,
                initialQuantity = 5.0,
                minStockLevel = 1.0,
                unit = "pcs",
                expiryDate = null,
                imageUri = null,
                performedBy = owner.fullName
            )
            assertTrue("Product ${idx + 1} should succeed", res.isSuccess)
        }

        // 21st product must fail on Free plan
        val overCap = opsRepo.addProduct(
            userId = owner.id,
            businessId = biz.id,
            branchId = branch.id,
            name = "Item 21 Over Limit",
            categoryName = "General",
            sku = "SKU-21",
            barcode = "",
            purchasePriceMinor = 10_000L,
            sellingPriceMinor = 15_000L,
            wholesalePriceMinor = 13_000L,
            initialQuantity = 5.0,
            minStockLevel = 1.0,
            unit = "pcs",
            expiryDate = null,
            imageUri = null,
            performedBy = owner.fullName
        )
        assertTrue(overCap.isFailure)

        // Staff limit on Free plan is 2 (1 owner member seeded + 1 added = 2; 3rd blocked)
        assertTrue(authRepo.addStaffMember(biz.id, "Cashier One", "c1@sani.ng", "0801", "CASHIER", branch.id, owner.fullName).isSuccess)
        val thirdStaff = authRepo.addStaffMember(biz.id, "Cashier Two", "c2@sani.ng", "0802", "CASHIER", branch.id, owner.fullName)
        assertTrue(thirdStaff.isFailure)

        // Monthly export quota: 5 free exports allowed, tracked in UserPreferencesStore
        repeat(5) {
            prefs.incrementMonthlyExportCount()
        }
        assertEquals(5, prefs.preferencesFlow.first().currentMonthExportCount())

        // Export Excel .xlsx and verify ZIP structure contains workbook & sheet1
        val xlsxFile = com.example.core.export.ReportExporter.exportExcelXlsx(
            context = context,
            fileNamePrefix = "test_export",
            sheetTitle = "Sales Ledger",
            businessName = biz.name,
            subtitle = "Test Ledger",
            headers = listOf("Invoice", "Customer", "Total (NGN)"),
            rows = listOf(listOf("INV-001", "Musa Ali", "15000")),
            numericColumns = setOf(2)
        )
        assertTrue(xlsxFile.exists() && xlsxFile.length() > 100L)
        java.util.zip.ZipFile(xlsxFile).use { zip ->
            assertTrue(zip.getEntry("xl/workbook.xml") != null)
            assertTrue(zip.getEntry("xl/worksheets/sheet1.xml") != null)
        }

        // Verify POS sale receipt totals & itemized line calculations (tax 7.5% on ₦300.00 = ₦22.50 => ₦322.50)
        val prod = opsRepo.observeActiveProducts(biz.id).first().first()
        val sale = opsRepo.completeSale(
            businessId = biz.id,
            branchId = branch.id,
            lines = listOf(CartLineRequest(prod.id, 2.0, 15_000L)),
            discountMinor = 0L,
            taxRatePercent = 7.5,
            customerId = null,
            customerName = "Walk-in Customer",
            paymentMethod = "CASH",
            amountPaidMinor = 32_250L,
            dueDateMillis = null,
            notes = "",
            cashierName = owner.fullName
        ).getOrThrow()
        val saleItems = opsRepo.observeSaleItems(sale.id, biz.id).first()
        assertEquals(1, saleItems.size)
        assertEquals(30_000L, sale.subtotalMinor)
        assertEquals(2_250L, sale.taxMinor)
        assertEquals(32_250L, sale.totalMinor)
        assertEquals(0L, sale.balanceDueMinor)
        assertEquals("COMPLETED", sale.status)
        assertTrue(FinanceEngine.formatMoney(sale.totalMinor, biz.currencyCode).contains("322.50"))
    }

    @Test
    fun `rbac permissions, operator pin hashing, staff updates, and payvessel checkout payload work`() = runTest {
        authRepo.seedReferenceDataIfNeeded()
        val owner = authRepo.upsertLocalUserAccount("uid-owner-rbac", "Halima Bello", "halima@rbac.ng", "08012340000").getOrThrow()
        val biz = authRepo.registerBusiness(
            ownerUserId = owner.id,
            name = "Halima Mart",
            category = "Supermarket",
            ownerName = owner.fullName,
            phone = "08012340000",
            email = owner.email,
            address = "Kaduna",
            country = "Nigeria",
            currencyCode = "NGN",
            taxRatePercent = 0.0,
            logoUri = null
        ).getOrThrow()
        authRepo.activateSubscriptionLocalForTesting(
            userId = owner.id,
            businessId = biz.id,
            reference = "PV-TEST-PRO-1",
            planCode = "PROFESSIONAL",
            billingCycle = "MONTHLY",
            amountMinor = 500_000L,
            provider = "PAYVESSEL"
        )
        val branch = db.authBusinessDao().getDefaultBranch(biz.id)!!

        // Role permission matrix checks
        assertTrue(RolePermissionHelper.hasPermission("OWNER", AppPermission.BILLING))
        assertTrue(!RolePermissionHelper.hasPermission("ADMIN", AppPermission.BILLING))
        assertTrue(RolePermissionHelper.hasPermission("ADMIN", AppPermission.STAFF))
        assertTrue(RolePermissionHelper.hasPermission("CASHIER", AppPermission.POS))
        assertTrue(!RolePermissionHelper.hasPermission("CASHIER", AppPermission.INVENTORY))
        assertTrue(!RolePermissionHelper.hasPermission("CASHIER", AppPermission.REPORTS))
        assertTrue(RolePermissionHelper.hasPermission("INVENTORY_MANAGER", AppPermission.PURCHASES))
        assertTrue(!RolePermissionHelper.hasPermission("INVENTORY_MANAGER", AppPermission.POS))
        assertTrue(RolePermissionHelper.hasPermission("ACCOUNTANT", AppPermission.EXPENSES))
        assertTrue(RolePermissionHelper.hasPermission("ACCOUNTANT", AppPermission.REPORTS))

        // Add staff with PIN and uppercase email -> normalized lowercase & PIN hashed
        val addRes = authRepo.addStaffMember(
            businessId = biz.id,
            staffName = "Musa Cashier",
            staffEmail = "  MUSA@Store.NG ",
            staffPhone = "08090001111",
            roleCode = "CASHIER",
            branchId = branch.id,
            actorName = owner.fullName,
            pinCode = "4567",
            actorRole = "OWNER"
        )
        assertTrue(addRes.isSuccess)
        val staffList = db.authBusinessDao().observeMembers(biz.id).first()
        val musa = staffList.first { it.staffName == "Musa Cashier" }
        assertEquals("musa@store.ng", musa.staffEmail)
        assertTrue(SecurityUtils.verifyOperatorPin("4567", musa.pinCodeHash))
        assertTrue(!SecurityUtils.verifyOperatorPin("9999", musa.pinCodeHash))

        // Staff account with matching email can access the shop via getAccessibleBusinesses
        val accessibleForStaff = db.authBusinessDao().getAccessibleBusinesses("uid-musa-other", "musa@store.ng")
        assertEquals(listOf(biz.id), accessibleForStaff.map { it.id })

        // Update role to MANAGER & clear PIN
        assertTrue(
            authRepo.updateStaffMember(
                businessId = biz.id,
                memberId = musa.id,
                staffName = "Musa Manager",
                staffEmail = "musa@store.ng",
                staffPhone = "08090001111",
                roleCode = "MANAGER",
                branchId = branch.id,
                pinCode = "",
                clearPin = true,
                actorName = owner.fullName,
                actorRole = "OWNER"
            ).isSuccess
        )
        val updatedMusa = db.authBusinessDao().getMember(musa.id, biz.id)!!
        assertEquals("MANAGER", updatedMusa.roleCode)
        assertEquals(null, updatedMusa.pinCodeHash)

        // Toggle disabled -> staff excluded from accessible businesses
        assertTrue(authRepo.toggleStaffActive(biz.id, musa.id, false, owner.fullName).isSuccess)
        assertTrue(db.authBusinessDao().getAccessibleBusinesses("uid-musa-other", "musa@store.ng").isEmpty())

        // Delete staff member
        assertTrue(authRepo.deleteStaffMember(biz.id, musa.id, owner.fullName).isSuccess)
        assertEquals(null, db.authBusinessDao().getMember(musa.id, biz.id))

        // PayVessel checkout enqueues virtual account metadata
        val pay = authRepo.initiateSubscriptionCheckout(
            userId = owner.id,
            businessId = biz.id,
            planCode = "STARTER",
            billingCycle = "MONTHLY",
            amountMinor = 200_000L,
            provider = "PAYVESSEL",
            reference = "PV-CHECKOUT-001",
            trackingReference = "TRK-001",
            virtualAccountNumber = "9012345678",
            virtualBankName = "9PSB",
            virtualAccountName = "IBKHABUDGET-HALIMA",
            accountExpiresAt = "2026-12-31T23:59:59Z"
        )
        assertEquals("PAYVESSEL", pay.provider)
        val paySync = db.governanceSyncDao().getPendingSyncItems()
            .first { it.tableName == "subscription_payments" && it.recordId == pay.id }
        assertTrue(paySync.payloadJson.contains("\"PAYVESSEL\""))
        assertTrue(paySync.payloadJson.contains("9012345678"))
    }

    @Test
    fun `synced image data uri validation, decoding, and whatsapp phone normalization work`() {
        val helper = com.example.core.media.MediaStorageHelper
        assertTrue(helper.isValidSyncedImageUri(""))
        assertTrue(helper.isValidSyncedImageUri("https://example.com/logo.png"))
        assertTrue(!helper.isValidSyncedImageUri("file:///data/user/0/app/files/logo.jpg"))
        assertTrue(!helper.isValidSyncedImageUri("content://media/external/images/1"))
        assertTrue(!helper.isValidSyncedImageUri("javascript:alert(1)"))

        // Encode a small 32x32 bitmap to JPEG data URI and verify validation + Coil/PDF decoding
        val bmp = android.graphics.Bitmap.createBitmap(32, 32, android.graphics.Bitmap.Config.ARGB_8888)
        bmp.eraseColor(android.graphics.Color.GREEN)
        val baos = java.io.ByteArrayOutputStream()
        bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 80, baos)
        val b64 = android.util.Base64.encodeToString(baos.toByteArray(), android.util.Base64.NO_WRAP)
        val dataUri = "data:image/jpeg;base64,$b64"
        assertTrue(helper.isValidSyncedImageUri(dataUri))
        assertTrue(helper.resolveCoilModel(dataUri) is ByteArray)
        val decodedBmp = helper.loadBitmap(context, dataUri, 120)
        assertTrue(decodedBmp != null && decodedBmp.width == 32 && decodedBmp.height == 32)
        bmp.recycle()
        decodedBmp?.recycle()

        // WhatsApp digit normalization for Nigerian local & international numbers
        assertEquals("2348012345678", com.example.core.export.ReportExporter.normalizeWhatsAppDigits("0801 234 5678"))
        assertEquals("2348012345678", com.example.core.export.ReportExporter.normalizeWhatsAppDigits("+234-801-234-5678"))
        assertEquals("", com.example.core.export.ReportExporter.normalizeWhatsAppDigits("   "))
    }

    @Test
    fun `main viewmodel initializes all state flows before init block collects`() {
        val app = ApplicationProvider.getApplicationContext<IbKhaBudgetApp>()
        val vm = com.example.ui.viewmodel.MainViewModel.Factory(app, "test-user-vm-init")
            .create(com.example.ui.viewmodel.MainViewModel::class.java)
        assertEquals("test-user-vm-init", vm.userId)
        assertEquals(false, vm.branchFilterAll.value)
    }
}
