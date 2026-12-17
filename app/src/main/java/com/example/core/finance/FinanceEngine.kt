package com.example.core.finance

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.NumberFormat
import java.util.Locale

data class FinancialSummary(
    val grossSalesMinor: Long = 0L,
    val discountsMinor: Long = 0L,
    val refundsMinor: Long = 0L,
    val netSalesMinor: Long = 0L,
    val cogsMinor: Long = 0L,
    val grossProfitMinor: Long = 0L,
    val operatingExpensesMinor: Long = 0L,
    val netProfitMinor: Long = 0L,
    val cashReceivedMinor: Long = 0L,
    val transferReceivedMinor: Long = 0L,
    val cardReceivedMinor: Long = 0L,
    val totalCashInflowMinor: Long = 0L,
    val totalCashOutflowMinor: Long = 0L,
    val cashPositionMinor: Long = 0L,
    val stockValuationMinor: Long = 0L,
    val customerOutstandingDebtMinor: Long = 0L,
    val supplierOutstandingDebtMinor: Long = 0L,
    val grossMarginPercent: Double = 0.0,
    val netMarginPercent: Double = 0.0
)

object FinanceEngine {
    private val hundred = BigDecimal(100)

    fun parseMajorToMinor(input: String): Long {
        val clean = input.replace(",", "").trim()
        if (clean.isEmpty()) return 0L
        return try {
            BigDecimal(clean)
                .multiply(hundred)
                .setScale(0, RoundingMode.HALF_UP)
                .toLong()
        } catch (_: Exception) {
            0L
        }
    }

    fun minorToBigDecimal(minor: Long): BigDecimal =
        BigDecimal(minor).divide(hundred, 2, RoundingMode.HALF_UP)

    fun minorToEditableString(minor: Long): String {
        if (minor == 0L) return ""
        val bd = minorToBigDecimal(minor).stripTrailingZeros()
        return if (bd.scale() <= 0) bd.toPlainString() else bd.setScale(2, RoundingMode.HALF_UP).toPlainString()
    }

    fun computeLineTotalMinor(unitPriceMinor: Long, quantity: Double): Long {
        if (quantity <= 0.0) return 0L
        return BigDecimal.valueOf(unitPriceMinor)
            .multiply(BigDecimal.valueOf(quantity))
            .setScale(0, RoundingMode.HALF_UP)
            .toLong()
    }

    fun computeTaxMinor(taxableMinor: Long, taxRatePercent: Double): Long {
        if (taxableMinor <= 0L || taxRatePercent <= 0.0) return 0L
        return BigDecimal.valueOf(taxableMinor)
            .multiply(BigDecimal.valueOf(taxRatePercent))
            .divide(hundred, 0, RoundingMode.HALF_UP)
            .toLong()
    }

    fun computeSummary(
        grossSalesMinor: Long,
        discountsMinor: Long,
        refundsMinor: Long,
        cogsMinor: Long,
        operatingExpensesMinor: Long,
        cashReceivedMinor: Long,
        transferReceivedMinor: Long,
        cardReceivedMinor: Long,
        cashOutflowMinor: Long,
        stockValuationMinor: Long,
        customerCreditChargesMinor: Long,
        customerDebtPaymentsMinor: Long,
        customerAdjustmentsMinor: Long,
        supplierCreditPurchasesMinor: Long,
        supplierPaymentsMinor: Long,
        supplierAdjustmentsMinor: Long
    ): FinancialSummary {
        // Net sales = Completed sales excluding discounts and refunds (accrual basis, includes credit sales)
        val netSales = (grossSalesMinor - discountsMinor - refundsMinor).coerceAtLeast(0L)
        val grossProfit = netSales - cogsMinor
        val netProfit = grossProfit - operatingExpensesMinor

        val totalInflow = cashReceivedMinor + transferReceivedMinor + cardReceivedMinor
        val cashPosition = totalInflow - cashOutflowMinor

        val customerOutstanding =
            (customerCreditChargesMinor - customerDebtPaymentsMinor - customerAdjustmentsMinor).coerceAtLeast(0L)
        val supplierOutstanding =
            (supplierCreditPurchasesMinor - supplierPaymentsMinor - supplierAdjustmentsMinor).coerceAtLeast(0L)

        val grossMargin = if (netSales > 0L) {
            BigDecimal(grossProfit)
                .multiply(hundred)
                .divide(BigDecimal(netSales), 2, RoundingMode.HALF_UP)
                .toDouble()
        } else 0.0

        val netMargin = if (netSales > 0L) {
            BigDecimal(netProfit)
                .multiply(hundred)
                .divide(BigDecimal(netSales), 2, RoundingMode.HALF_UP)
                .toDouble()
        } else 0.0

        return FinancialSummary(
            grossSalesMinor = grossSalesMinor,
            discountsMinor = discountsMinor,
            refundsMinor = refundsMinor,
            netSalesMinor = netSales,
            cogsMinor = cogsMinor,
            grossProfitMinor = grossProfit,
            operatingExpensesMinor = operatingExpensesMinor,
            netProfitMinor = netProfit,
            cashReceivedMinor = cashReceivedMinor,
            transferReceivedMinor = transferReceivedMinor,
            cardReceivedMinor = cardReceivedMinor,
            totalCashInflowMinor = totalInflow,
            totalCashOutflowMinor = cashOutflowMinor,
            cashPositionMinor = cashPosition,
            stockValuationMinor = stockValuationMinor,
            customerOutstandingDebtMinor = customerOutstanding,
            supplierOutstandingDebtMinor = supplierOutstanding,
            grossMarginPercent = grossMargin,
            netMarginPercent = netMargin
        )
    }

    fun currencySymbol(currencyCode: String): String = when (currencyCode.uppercase()) {
        "NGN" -> "₦"
        "USD" -> "$"
        "GHS" -> "₵"
        "KES" -> "KSh "
        "GBP" -> "£"
        "EUR" -> "€"
        "XOF", "XAF" -> "CFA "
        "ZAR" -> "R"
        else -> "$currencyCode "
    }

    fun formatMoney(minor: Long, currencyCode: String = "NGN", compact: Boolean = false): String {
        val symbol = currencySymbol(currencyCode)
        val absMinor = kotlin.math.abs(minor)
        val sign = if (minor < 0L) "-" else ""
        val major = minorToBigDecimal(absMinor)

        if (compact) {
            val d = major.toDouble()
            return when {
                d >= 1_000_000.0 -> "$sign$symbol${String.format(Locale.US, "%.2fM", d / 1_000_000.0)}"
                d >= 100_000.0 -> "$sign$symbol${String.format(Locale.US, "%.1fK", d / 1_000.0)}"
                else -> formatStandard(sign, symbol, major)
            }
        }
        return formatStandard(sign, symbol, major)
    }

    private fun formatStandard(sign: String, symbol: String, major: BigDecimal): String {
        val nf = NumberFormat.getNumberInstance(Locale.US).apply {
            minimumFractionDigits = if (major.remainder(BigDecimal.ONE).compareTo(BigDecimal.ZERO) == 0) 0 else 2
            maximumFractionDigits = 2
        }
        return "$sign$symbol${nf.format(major)}"
    }

    fun computeExpenseBreakdown(categoriesAndAmounts: List<Pair<String, Long>>): List<ExpenseBreakdownItem> {
        val total = categoriesAndAmounts.sumOf { it.second }
        val grouped = linkedMapOf<String, Pair<Long, Int>>()
        for ((rawCat, amt) in categoriesAndAmounts) {
            val key = rawCat.trim().ifBlank { "Other" }
            val cur = grouped[key] ?: (0L to 0)
            grouped[key] = (cur.first + amt) to (cur.second + 1)
        }
        return grouped.entries.map { (cat, pair) ->
            val share = if (total > 0L) {
                BigDecimal(pair.first * 100.0 / total.toDouble()).setScale(1, RoundingMode.HALF_UP).toDouble()
            } else 0.0
            ExpenseBreakdownItem(
                category = cat,
                amountMinor = pair.first,
                count = pair.second,
                sharePercent = share
            )
        }.sortedByDescending { it.amountMinor }
    }

    fun computeDebtAging(
        debts: List<DebtInput>,
        paidByDebtId: Map<String, Long>,
        nowMs: Long = System.currentTimeMillis()
    ): DebtAgingSummary {
        var currentMinor = 0L
        var currentCount = 0
        var b1_30Minor = 0L
        var b1_30Count = 0
        var b31_60Minor = 0L
        var b31_60Count = 0
        var b60PlusMinor = 0L
        var b60PlusCount = 0
        val overdue = mutableListOf<OverdueDebtAccount>()

        for (d in debts) {
            val paid = paidByDebtId[d.id] ?: 0L
            val outstanding = (d.originalAmountMinor - d.adjustmentsMinor - paid).coerceAtLeast(0L)
            if (outstanding <= 0L) continue
            val due = d.dueDate ?: d.createdAt
            val daysOverdue = ((nowMs - due) / 86_400_000L).toInt()
            when {
                daysOverdue <= 0 -> {
                    currentMinor += outstanding
                    currentCount++
                }
                daysOverdue <= 30 -> {
                    b1_30Minor += outstanding
                    b1_30Count++
                    overdue.add(OverdueDebtAccount(d.id, d.customerName, outstanding, daysOverdue))
                }
                daysOverdue <= 60 -> {
                    b31_60Minor += outstanding
                    b31_60Count++
                    overdue.add(OverdueDebtAccount(d.id, d.customerName, outstanding, daysOverdue))
                }
                else -> {
                    b60PlusMinor += outstanding
                    b60PlusCount++
                    overdue.add(OverdueDebtAccount(d.id, d.customerName, outstanding, daysOverdue))
                }
            }
        }
        overdue.sortWith(compareByDescending<OverdueDebtAccount> { it.daysOverdue }.thenByDescending { it.outstandingMinor })
        return DebtAgingSummary(
            totalOutstandingMinor = currentMinor + b1_30Minor + b31_60Minor + b60PlusMinor,
            buckets = listOf(
                DebtAgingBucket("Not Yet Due / Current", currentCount, currentMinor),
                DebtAgingBucket("1–30 Days Overdue", b1_30Count, b1_30Minor),
                DebtAgingBucket("31–60 Days Overdue", b31_60Count, b31_60Minor),
                DebtAgingBucket("60+ Days Overdue", b60PlusCount, b60PlusMinor)
            ),
            overdueAccounts = overdue
        )
    }

    fun computeProductIntelligence(
        validSaleIds: Set<String>,
        items: List<SaleItemAnalyticsInput>
    ): List<ProductProfitStat> {
        val acc = linkedMapOf<String, ProductAnalyticsAccumulator>()
        for (it in items) {
            if (it.saleId !in validSaleIds) continue
            val cur = acc.getOrPut(it.productId) { ProductAnalyticsAccumulator(it.productName) }
            cur.unitsSold += it.quantity
            cur.revenueMinor += it.lineTotalMinor
            cur.costMinor += it.lineCostMinor
        }
        return acc.entries.map { (id, v) ->
            val profit = v.revenueMinor - v.costMinor
            val margin = if (v.revenueMinor > 0L) {
                BigDecimal(profit * 100.0 / v.revenueMinor.toDouble()).setScale(1, RoundingMode.HALF_UP).toDouble()
            } else 0.0
            ProductProfitStat(
                productId = id,
                productName = v.productName,
                unitsSold = BigDecimal(v.unitsSold).setScale(2, RoundingMode.HALF_UP).toDouble(),
                revenueMinor = v.revenueMinor,
                costMinor = v.costMinor,
                profitMinor = profit,
                marginPercent = margin
            )
        }.sortedWith(compareByDescending<ProductProfitStat> { it.profitMinor }.thenByDescending { it.revenueMinor })
    }

    fun computeDeadAndExpiringStock(
        products: List<ProductStockInput>,
        recentValidSaleIds: Set<String>,
        saleProductLinks: List<Pair<String, String>>,
        nowMs: Long = System.currentTimeMillis(),
        deadWindowDays: Int = 30,
        expiryWindowDays: Int = 30
    ): DeadAndExpiringStockResult {
        val soldIds = saleProductLinks.filter { it.first in recentValidSaleIds }.map { it.second }.toSet()
        val active = products.filter { !it.archived && it.quantity > 0.0 }
        val dead = active
            .filter { it.productId !in soldIds }
            .map {
                DeadStockItem(
                    productId = it.productId,
                    name = it.name,
                    quantity = it.quantity,
                    unit = it.unit,
                    lockedCostMinor = computeLineTotalMinor(it.purchasePriceMinor, it.quantity)
                )
            }
            .sortedByDescending { it.lockedCostMinor }

        val expiryCutoff = nowMs + expiryWindowDays * 86_400_000L
        val expiring = active
            .filter { it.expiryDate != null && it.expiryDate > 0L && it.expiryDate <= expiryCutoff }
            .map {
                val exp = it.expiryDate ?: nowMs
                val daysLeft = kotlin.math.ceil((exp - nowMs).toDouble() / 86_400_000.0).toInt()
                ExpiringStockItem(
                    productId = it.productId,
                    name = it.name,
                    quantity = it.quantity,
                    unit = it.unit,
                    expiryDate = exp,
                    daysLeft = daysLeft,
                    atRiskCostMinor = computeLineTotalMinor(it.purchasePriceMinor, it.quantity)
                )
            }
            .sortedBy { it.expiryDate }

        return DeadAndExpiringStockResult(
            deadStockItems = dead,
            deadStockLockedMinor = dead.sumOf { it.lockedCostMinor },
            expiringSoonItems = expiring,
            expiringRiskMinor = expiring.sumOf { it.atRiskCostMinor }
        )
    }

    fun computeStaffPerformance(sales: List<StaffSaleInput>): List<StaffPerformanceStat> {
        val map = linkedMapOf<String, StaffPerfAccumulator>()
        for (s in sales) {
            val name = s.cashierName.trim().ifBlank { "Owner" }
            val cur = map.getOrPut(name) { StaffPerfAccumulator() }
            if (s.status == "REVERSED") {
                cur.reversals++
            } else {
                cur.salesCount++
                cur.revenueMinor += s.totalMinor
                cur.discountsMinor += s.discountMinor
            }
        }
        return map.entries.map { (name, v) ->
            StaffPerformanceStat(
                staffName = name,
                salesCount = v.salesCount,
                revenueMinor = v.revenueMinor,
                discountsMinor = v.discountsMinor,
                reversalsCount = v.reversals,
                avgBasketMinor = if (v.salesCount > 0) kotlin.math.round(v.revenueMinor.toDouble() / v.salesCount).toLong() else 0L
            )
        }.sortedByDescending { it.revenueMinor }
    }

    fun computeBranchComparison(
        branches: List<Pair<String, String>>,
        sales: List<BranchSaleInput>,
        expenses: List<Pair<String, Long>>,
        products: List<BranchProductInput>
    ): List<BranchComparisonStat> {
        return branches.map { (branchId, branchName) ->
            val bSales = sales.filter { it.branchId == branchId && it.status != "REVERSED" }
            val bExpenses = expenses.filter { it.first == branchId }.sumOf { it.second }
            val bProducts = products.filter { !it.archived && it.branchId == branchId }
            val netSales = bSales.sumOf { it.totalMinor }
            val cogs = bSales.sumOf { it.totalCostMinor }
            val stockVal = bProducts.sumOf { computeLineTotalMinor(it.purchasePriceMinor, it.quantity.coerceAtLeast(0.0)) }
            BranchComparisonStat(
                branchId = branchId,
                branchName = branchName,
                salesCount = bSales.size,
                netSalesMinor = netSales,
                cogsMinor = cogs,
                expensesMinor = bExpenses,
                netProfitMinor = netSales - cogs - bExpenses,
                stockValueMinor = stockVal
            )
        }
    }

    fun computeTaxSummary(sales: List<TaxSaleInput>): TaxSummary {
        val valid = sales.filter { it.status != "REVERSED" && it.taxMinor > 0L }
        return TaxSummary(
            taxableSalesMinor = valid.sumOf { (it.subtotalMinor - it.discountMinor).coerceAtLeast(0L) },
            vatCollectedMinor = valid.sumOf { it.taxMinor },
            taxedInvoicesCount = valid.size
        )
    }

    private fun splitCsvLine(line: String): List<String> {
        val out = mutableListOf<String>()
        val cur = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < line.length) {
            val ch = line[i]
            if (ch == '"') {
                if (inQuotes && i + 1 < line.length && line[i + 1] == '"') {
                    cur.append('"')
                    i++
                } else {
                    inQuotes = !inQuotes
                }
            } else if (ch == ',' && !inQuotes) {
                out.add(cur.toString().trim())
                cur.clear()
            } else {
                cur.append(ch)
            }
            i++
        }
        out.add(cur.toString().trim())
        return out
    }

    fun parseProductCsv(csvText: String): CsvParseResult {
        val lines = csvText.replace("\r\n", "\n").split("\n").map { it.trim() }.filter { it.isNotEmpty() }
        if (lines.isEmpty()) return CsvParseResult(emptyList(), listOf("CSV text is empty."))
        val firstCells = splitCsvLine(lines.first()).map { it.lowercase(Locale.US) }
        val hasHeader = firstCells.any { it.contains("name") || it.contains("product") } &&
            firstCells.any { it.contains("price") || it.contains("cost") || it.contains("qty") || it.contains("stock") }

        fun colIdx(aliases: List<String>, fallback: Int): Int {
            if (!hasHeader) return fallback
            return firstCells.indexOfFirst { c -> aliases.any { a -> c.contains(a) } }
        }

        val nameIdx = colIdx(listOf("name", "product"), 0)
        val catIdx = colIdx(listOf("category", "cat"), 1)
        val skuIdx = colIdx(listOf("sku", "code"), 2)
        val barcodeIdx = colIdx(listOf("barcode", "ean"), 3)
        val costIdx = colIdx(listOf("cost", "purchase", "buy"), 4)
        val sellIdx = colIdx(listOf("sell", "retail", "price"), 5)
        val wholeIdx = colIdx(listOf("wholesale", "bulk"), 6)
        val qtyIdx = colIdx(listOf("qty", "quantity", "stock"), 7)
        val minIdx = colIdx(listOf("min", "reorder", "alert"), 8)
        val unitIdx = colIdx(listOf("unit", "uom"), 9)

        val dataLines = if (hasHeader) lines.drop(1) else lines
        val rows = mutableListOf<CsvProductRow>()
        val errors = mutableListOf<String>()

        dataLines.forEachIndexed { idx, line ->
            val cells = splitCsvLine(line)
            val lineNum = if (hasHeader) idx + 2 else idx + 1
            val rawName = (if (nameIdx >= 0) cells.getOrNull(nameIdx) else cells.getOrNull(0))?.trim().orEmpty()
            if (rawName.isBlank()) {
                errors.add("Row $lineNum: Missing product name.")
                return@forEachIndexed
            }
            val qtyVal = (if (qtyIdx >= 0) cells.getOrNull(qtyIdx) else "0")?.replace(",", "")?.trim()?.toDoubleOrNull() ?: 0.0
            val minVal = (if (minIdx >= 0) cells.getOrNull(minIdx) else "5")?.replace(",", "")?.trim()?.toDoubleOrNull() ?: 5.0
            rows.add(
                CsvProductRow(
                    name = rawName.take(160),
                    categoryName = (if (catIdx >= 0) cells.getOrNull(catIdx) else null)?.trim()?.ifBlank { "General" } ?: "General",
                    sku = (if (skuIdx >= 0) cells.getOrNull(skuIdx) else null)?.trim().orEmpty(),
                    barcode = (if (barcodeIdx >= 0) cells.getOrNull(barcodeIdx) else null)?.trim().orEmpty(),
                    purchasePriceMinor = parseMajorToMinor(if (costIdx >= 0) cells.getOrNull(costIdx).orEmpty() else "0"),
                    sellingPriceMinor = parseMajorToMinor(if (sellIdx >= 0) cells.getOrNull(sellIdx).orEmpty() else "0"),
                    wholesalePriceMinor = parseMajorToMinor(if (wholeIdx >= 0) cells.getOrNull(wholeIdx).orEmpty() else "0"),
                    quantity = qtyVal.coerceAtLeast(0.0),
                    minStockLevel = minVal.coerceAtLeast(0.0),
                    unit = (if (unitIdx >= 0) cells.getOrNull(unitIdx) else null)?.trim()?.ifBlank { "pcs" } ?: "pcs"
                )
            )
        }
        return CsvParseResult(rows, errors)
    }
}

data class ExpenseBreakdownItem(
    val category: String,
    val amountMinor: Long,
    val count: Int,
    val sharePercent: Double
)

data class DebtInput(
    val id: String,
    val customerName: String,
    val originalAmountMinor: Long,
    val adjustmentsMinor: Long,
    val dueDate: Long?,
    val createdAt: Long
)

data class DebtAgingBucket(
    val label: String,
    val count: Int,
    val amountMinor: Long
)

data class OverdueDebtAccount(
    val id: String,
    val customerName: String,
    val outstandingMinor: Long,
    val daysOverdue: Int
)

data class DebtAgingSummary(
    val totalOutstandingMinor: Long,
    val buckets: List<DebtAgingBucket>,
    val overdueAccounts: List<OverdueDebtAccount>
)

data class SaleItemAnalyticsInput(
    val saleId: String,
    val productId: String,
    val productName: String,
    val quantity: Double,
    val lineTotalMinor: Long,
    val lineCostMinor: Long
)

private data class ProductAnalyticsAccumulator(
    val productName: String,
    var unitsSold: Double = 0.0,
    var revenueMinor: Long = 0L,
    var costMinor: Long = 0L
)

data class ProductProfitStat(
    val productId: String,
    val productName: String,
    val unitsSold: Double,
    val revenueMinor: Long,
    val costMinor: Long,
    val profitMinor: Long,
    val marginPercent: Double
)

data class ProductStockInput(
    val productId: String,
    val name: String,
    val unit: String,
    val quantity: Double,
    val purchasePriceMinor: Long,
    val expiryDate: Long?,
    val archived: Boolean
)

data class DeadStockItem(
    val productId: String,
    val name: String,
    val quantity: Double,
    val unit: String,
    val lockedCostMinor: Long
)

data class ExpiringStockItem(
    val productId: String,
    val name: String,
    val quantity: Double,
    val unit: String,
    val expiryDate: Long,
    val daysLeft: Int,
    val atRiskCostMinor: Long
)

data class DeadAndExpiringStockResult(
    val deadStockItems: List<DeadStockItem>,
    val deadStockLockedMinor: Long,
    val expiringSoonItems: List<ExpiringStockItem>,
    val expiringRiskMinor: Long
)

data class StaffSaleInput(
    val cashierName: String,
    val status: String,
    val totalMinor: Long,
    val discountMinor: Long
)

private data class StaffPerfAccumulator(
    var salesCount: Int = 0,
    var revenueMinor: Long = 0L,
    var discountsMinor: Long = 0L,
    var reversals: Int = 0
)

data class StaffPerformanceStat(
    val staffName: String,
    val salesCount: Int,
    val revenueMinor: Long,
    val discountsMinor: Long,
    val reversalsCount: Int,
    val avgBasketMinor: Long
)

data class BranchSaleInput(
    val branchId: String,
    val status: String,
    val totalMinor: Long,
    val totalCostMinor: Long
)

data class BranchProductInput(
    val branchId: String,
    val archived: Boolean,
    val purchasePriceMinor: Long,
    val quantity: Double
)

data class BranchComparisonStat(
    val branchId: String,
    val branchName: String,
    val salesCount: Int,
    val netSalesMinor: Long,
    val cogsMinor: Long,
    val expensesMinor: Long,
    val netProfitMinor: Long,
    val stockValueMinor: Long
)

data class TaxSaleInput(
    val status: String,
    val subtotalMinor: Long,
    val discountMinor: Long,
    val taxMinor: Long
)

data class TaxSummary(
    val taxableSalesMinor: Long,
    val vatCollectedMinor: Long,
    val taxedInvoicesCount: Int
)

data class CsvProductRow(
    val name: String,
    val categoryName: String,
    val sku: String,
    val barcode: String,
    val purchasePriceMinor: Long,
    val sellingPriceMinor: Long,
    val wholesalePriceMinor: Long,
    val quantity: Double,
    val minStockLevel: Double,
    val unit: String
)

data class CsvParseResult(
    val rows: List<CsvProductRow>,
    val errors: List<String>
)

