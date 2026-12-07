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
}
