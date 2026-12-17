package com.example.core.export

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.core.graphics.toColorInt
import androidx.core.net.toUri
import com.example.core.finance.FinanceEngine
import com.example.core.finance.FinancialSummary
import com.example.core.media.MediaStorageHelper
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.CashShiftEntity
import com.example.data.local.entity.QuoteEntity
import com.example.data.local.entity.SaleEntity
import com.example.data.local.entity.SaleItemEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class ExcelSheetInput(
    val sheetTitle: String,
    val subtitle: String,
    val headers: List<String>,
    val rows: List<List<String>>,
    val numericColumns: Set<Int> = emptySet()
)

data class QuotePdfLine(
    val productName: String,
    val quantity: Double,
    val unitSellingPriceMinor: Long,
    val lineTotalMinor: Long
)

object ReportExporter {

    const val MIME_PDF = "application/pdf"
    const val MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    private const val PAGE_WIDTH = 595
    private const val PAGE_HEIGHT = 842
    private const val MARGIN_X = 34f
    private const val CONTENT_WIDTH = PAGE_WIDTH - (MARGIN_X * 2f)
    private const val FOOTER_Y = 812f

    private fun exportsDir(context: Context): File {
        val dir = File(context.cacheDir, "exports")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    fun exportSalesReceiptPdf(
        context: Context,
        business: BusinessEntity?,
        settings: BusinessSettingsEntity?,
        sale: SaleEntity,
        items: List<SaleItemEntity>
    ): File {
        val currencyCode = business?.currencyCode ?: "NGN"
        val document = PdfDocument()
        val logoBitmap = MediaStorageHelper.loadBitmap(context, business?.logoUri, 180)
        val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())

        var pageNum = 1
        var page = document.startPage(PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNum).create())
        var canvas = page.canvas

        var y = drawBrandHeader(
            canvas = canvas,
            logoBitmap = logoBitmap,
            business = business,
            fallbackName = "IBKHABUDGET",
            documentTitle = "OFFICIAL RECEIPT",
            badgeText = sale.status,
            subtitleRight = "Invoice: ${sale.invoiceNumber}"
        )

        val metaCardPaint = Paint().apply { color = "#F4F7F5".toColorInt() }
        val metaBorderPaint = Paint().apply {
            color = "#D6E2DB".toColorInt()
            style = Paint.Style.STROKE
            strokeWidth = 1f
        }
        val labelPaint = Paint().apply {
            color = "#54665C".toColorInt()
            textSize = 9.5f
            isAntiAlias = true
        }
        val valueBoldPaint = Paint().apply {
            color = "#13221B".toColorInt()
            textSize = 10.5f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val rightBoldPaint = Paint(valueBoldPaint).apply { textAlign = Paint.Align.RIGHT }

        // Metadata box
        val metaRect = RectF(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y + 66f)
        canvas.drawRoundRect(metaRect, 8f, 8f, metaCardPaint)
        canvas.drawRoundRect(metaRect, 8f, 8f, metaBorderPaint)

        canvas.drawText("RECEIPT NO.", MARGIN_X + 12f, y + 18f, labelPaint)
        canvas.drawText(sale.invoiceNumber, MARGIN_X + 12f, y + 32f, valueBoldPaint)
        canvas.drawText("CUSTOMER", MARGIN_X + 12f, y + 48f, labelPaint)
        canvas.drawText(ellipsize(sale.customerName, valueBoldPaint, 220f), MARGIN_X + 12f, y + 60f, valueBoldPaint)

        canvas.drawText("DATE & TIME", MARGIN_X + 260f, y + 18f, labelPaint)
        canvas.drawText(fmt.format(Date(sale.createdAt)), MARGIN_X + 260f, y + 32f, valueBoldPaint)
        canvas.drawText("CASHIER • METHOD", MARGIN_X + 260f, y + 48f, labelPaint)
        canvas.drawText("${sale.cashierName} • ${sale.paymentMethod}", MARGIN_X + 260f, y + 60f, valueBoldPaint)
        y += 82f

        val colWidths = listOf(CONTENT_WIDTH * 0.44f, CONTENT_WIDTH * 0.14f, CONTENT_WIDTH * 0.21f, CONTENT_WIDTH * 0.21f)
        val colHeaders = listOf("Item Description", "Qty", "Unit Price", "Line Total")
        y = drawTableHeader(canvas, y, colHeaders, colWidths, setOf(1, 2, 3))

        val textPaint = Paint().apply {
            color = "#18231D".toColorInt()
            textSize = 10.5f
            isAntiAlias = true
        }
        val rightTextPaint = Paint(textPaint).apply { textAlign = Paint.Align.RIGHT }
        val zebraPaint = Paint().apply { color = "#F8FAF9".toColorInt() }
        val dividerPaint = Paint().apply {
            color = "#E3EBE6".toColorInt()
            strokeWidth = 0.8f
        }

        items.forEachIndexed { idx, item ->
            if (y > 700f) {
                drawPageFooter(canvas, pageNum, business?.name ?: "IBKHABUDGET")
                document.finishPage(page)
                pageNum++
                page = document.startPage(PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNum).create())
                canvas = page.canvas
                y = drawCompactContinuationHeader(canvas, business?.name ?: "IBKHABUDGET", "Receipt ${sale.invoiceNumber} (Continued)")
                y = drawTableHeader(canvas, y, colHeaders, colWidths, setOf(1, 2, 3))
            }

            if (idx % 2 == 1) {
                canvas.drawRect(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y + 24f, zebraPaint)
            }
            val qtyLabel = if (item.quantity % 1.0 == 0.0) item.quantity.toInt().toString() else String.format(Locale.US, "%.2f", item.quantity)
            val rowY = y + 16f
            canvas.drawText(ellipsize(item.productName, textPaint, colWidths[0] - 12f), MARGIN_X + 8f, rowY, textPaint)
            canvas.drawText(qtyLabel, MARGIN_X + colWidths[0] + colWidths[1] - 8f, rowY, rightTextPaint)
            canvas.drawText(FinanceEngine.formatMoney(item.unitSellingPriceMinor, currencyCode), MARGIN_X + colWidths[0] + colWidths[1] + colWidths[2] - 8f, rowY, rightTextPaint)
            canvas.drawText(FinanceEngine.formatMoney(item.lineTotalMinor, currencyCode), PAGE_WIDTH - MARGIN_X - 8f, rowY, rightBoldPaint)
            y += 24f
            canvas.drawLine(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y, dividerPaint)
        }

        if (y > 635f) {
            drawPageFooter(canvas, pageNum, business?.name ?: "IBKHABUDGET")
            document.finishPage(page)
            pageNum++
            page = document.startPage(PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNum).create())
            canvas = page.canvas
            y = drawCompactContinuationHeader(canvas, business?.name ?: "IBKHABUDGET", "Receipt ${sale.invoiceNumber} Summary")
        }

        y += 14f
        val summaryLeft = MARGIN_X + CONTENT_WIDTH * 0.48f
        val summaryRight = PAGE_WIDTH - MARGIN_X

        fun drawSummaryLine(label: String, value: String, valueColor: Int = "#13221B".toColorInt(), bold: Boolean = false) {
            val lp = Paint(labelPaint).apply {
                textSize = 10.5f
                isFakeBoldText = bold
                color = if (bold) "#13221B".toColorInt() else "#46594E".toColorInt()
            }
            val vp = Paint(valueBoldPaint).apply {
                textSize = 10.5f
                isFakeBoldText = bold
                color = valueColor
                textAlign = Paint.Align.RIGHT
            }
            canvas.drawText(label, summaryLeft, y, lp)
            canvas.drawText(value, summaryRight - 8f, y, vp)
            y += 18f
        }

        drawSummaryLine("Subtotal", FinanceEngine.formatMoney(sale.subtotalMinor, currencyCode))
        if (sale.discountMinor > 0L) {
            drawSummaryLine("Discount", "-${FinanceEngine.formatMoney(sale.discountMinor, currencyCode)}", "#16A36A".toColorInt())
        }
        if (sale.taxMinor > 0L) {
            drawSummaryLine("VAT / Tax", FinanceEngine.formatMoney(sale.taxMinor, currencyCode))
        }

        val totalBoxPaint = Paint().apply { color = "#123C2D".toColorInt() }
        canvas.drawRoundRect(RectF(summaryLeft - 8f, y - 6f, summaryRight, y + 24f), 6f, 6f, totalBoxPaint)
        val totalWhitePaint = Paint().apply {
            color = Color.WHITE
            textSize = 12f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val totalRightWhitePaint = Paint(totalWhitePaint).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText("GRAND TOTAL", summaryLeft + 4f, y + 13f, totalWhitePaint)
        canvas.drawText(FinanceEngine.formatMoney(sale.totalMinor, currencyCode), summaryRight - 8f, y + 13f, totalRightWhitePaint)
        y += 38f

        drawSummaryLine("Amount Paid (${sale.paymentMethod})", FinanceEngine.formatMoney(sale.amountPaidMinor, currencyCode), bold = true)
        if (sale.balanceDueMinor > 0L) {
            drawSummaryLine("Balance Due", FinanceEngine.formatMoney(sale.balanceDueMinor, currencyCode), "#DC2626".toColorInt(), bold = true)
        }
        if (sale.notes.isNotBlank()) {
            y += 4f
            canvas.drawText("Note: ${ellipsize(sale.notes, labelPaint, CONTENT_WIDTH)}", MARGIN_X, y, labelPaint)
            y += 16f
        }

        y += 14f
        canvas.drawLine(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y, dividerPaint)
        y += 18f
        val footerMsg = settings?.receiptFooter?.takeIf { it.isNotBlank() } ?: "Thank you for your patronage!"
        val centeredFooterPaint = Paint().apply {
            color = "#123C2D".toColorInt()
            textSize = 10.5f
            isFakeBoldText = true
            textAlign = Paint.Align.CENTER
            isAntiAlias = true
        }
        canvas.drawText(footerMsg, PAGE_WIDTH / 2f, y, centeredFooterPaint)

        drawPageFooter(canvas, pageNum, business?.name ?: "IBKHABUDGET")
        document.finishPage(page)
        logoBitmap?.recycle()

        val safeInvoice = sale.invoiceNumber.replace(Regex("[^A-Za-z0-9_-]"), "_")
        val file = File(exportsDir(context), "IBKHA_Receipt_${safeInvoice}_${System.currentTimeMillis()}.pdf")
        FileOutputStream(file).use { out -> document.writeTo(out) }
        document.close()
        return file
    }

    fun exportSubscriptionReceiptPdf(
        context: Context,
        payment: SubscriptionPaymentEntity,
        customerName: String,
        customerEmail: String,
        business: BusinessEntity? = null
    ): File {
        val document = PdfDocument()
        val logoBitmap = MediaStorageHelper.loadBitmap(context, business?.logoUri, 180)
        val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())
        val page = document.startPage(PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, 1).create())
        val canvas = page.canvas

        var y = drawBrandHeader(
            canvas = canvas,
            logoBitmap = logoBitmap,
            business = business,
            fallbackName = "IBKHABUDGET BILLING",
            documentTitle = "SUBSCRIPTION RECEIPT",
            badgeText = payment.verificationStatus,
            subtitleRight = "Ref: ${payment.reference}"
        )

        val metaCardPaint = Paint().apply { color = "#F4F7F5".toColorInt() }
        val metaBorderPaint = Paint().apply {
            color = "#D6E2DB".toColorInt()
            style = Paint.Style.STROKE
            strokeWidth = 1f
        }
        val labelPaint = Paint().apply {
            color = "#54665C".toColorInt()
            textSize = 9.5f
            isAntiAlias = true
        }
        val valueBoldPaint = Paint().apply {
            color = "#13221B".toColorInt()
            textSize = 10.5f
            isFakeBoldText = true
            isAntiAlias = true
        }

        val metaRect = RectF(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y + 72f)
        canvas.drawRoundRect(metaRect, 8f, 8f, metaCardPaint)
        canvas.drawRoundRect(metaRect, 8f, 8f, metaBorderPaint)

        canvas.drawText("BILL TO", MARGIN_X + 12f, y + 18f, labelPaint)
        canvas.drawText(ellipsize(customerName.ifBlank { "Account Owner" }, valueBoldPaint, 220f), MARGIN_X + 12f, y + 32f, valueBoldPaint)
        canvas.drawText("ACCOUNT EMAIL", MARGIN_X + 12f, y + 48f, labelPaint)
        canvas.drawText(ellipsize(customerEmail.ifBlank { payment.userId }, valueBoldPaint, 220f), MARGIN_X + 12f, y + 62f, valueBoldPaint)

        canvas.drawText("DATE", MARGIN_X + 260f, y + 18f, labelPaint)
        canvas.drawText(fmt.format(Date(payment.createdAt)), MARGIN_X + 260f, y + 32f, valueBoldPaint)
        canvas.drawText("PROVIDER • REFERENCE", MARGIN_X + 260f, y + 48f, labelPaint)
        canvas.drawText(ellipsize("${payment.provider} • ${payment.reference}", valueBoldPaint, 220f), MARGIN_X + 260f, y + 62f, valueBoldPaint)
        y += 90f

        val colWidths = listOf(CONTENT_WIDTH * 0.45f, CONTENT_WIDTH * 0.25f, CONTENT_WIDTH * 0.30f)
        y = drawTableHeader(canvas, y, listOf("Subscription Plan", "Billing Cycle", "Amount (NGN)"), colWidths, setOf(2))

        val textPaint = Paint().apply {
            color = "#18231D".toColorInt()
            textSize = 10.5f
            isAntiAlias = true
        }
        val rightBoldPaint = Paint(valueBoldPaint).apply { textAlign = Paint.Align.RIGHT }
        val dividerPaint = Paint().apply {
            color = "#E3EBE6".toColorInt()
            strokeWidth = 0.8f
        }

        val rowY = y + 18f
        canvas.drawText("${payment.planCode} Subscription", MARGIN_X + 8f, rowY, textPaint)
        canvas.drawText(payment.billingCycle, MARGIN_X + colWidths[0] + 6f, rowY, textPaint)
        canvas.drawText(FinanceEngine.formatMoney(payment.amountMinor, "NGN"), PAGE_WIDTH - MARGIN_X - 8f, rowY, rightBoldPaint)
        y += 28f
        canvas.drawLine(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y, dividerPaint)

        y += 22f
        val totalBoxPaint = Paint().apply { color = "#123C2D".toColorInt() }
        val summaryLeft = MARGIN_X + CONTENT_WIDTH * 0.48f
        val summaryRight = PAGE_WIDTH - MARGIN_X
        canvas.drawRoundRect(RectF(summaryLeft - 8f, y - 6f, summaryRight, y + 26f), 6f, 6f, totalBoxPaint)
        val totalWhitePaint = Paint().apply {
            color = Color.WHITE
            textSize = 12f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val totalRightWhitePaint = Paint(totalWhitePaint).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText("TOTAL PAID", summaryLeft + 4f, y + 14f, totalWhitePaint)
        canvas.drawText(FinanceEngine.formatMoney(payment.amountMinor, "NGN"), summaryRight - 8f, y + 14f, totalRightWhitePaint)

        y += 52f
        val footerPaint = Paint().apply {
            color = "#123C2D".toColorInt()
            textSize = 10f
            isFakeBoldText = true
            textAlign = Paint.Align.CENTER
            isAntiAlias = true
        }
        canvas.drawText("Official subscription receipt • Synced across Android & IBKHABUDGET Web", PAGE_WIDTH / 2f, y, footerPaint)

        drawPageFooter(canvas, 1, business?.name ?: "IBKHABUDGET Billing")
        document.finishPage(page)
        logoBitmap?.recycle()

        val safeRef = payment.reference.replace(Regex("[^A-Za-z0-9_-]"), "_").ifBlank { payment.id }
        val file = File(exportsDir(context), "IBKHA_Subscription_Receipt_${safeRef}.pdf")
        FileOutputStream(file).use { out -> document.writeTo(out) }
        document.close()
        return file
    }

    fun exportFinancialReportPdf(
        context: Context,
        businessName: String,
        periodLabel: String,
        currencyCode: String,
        summary: FinancialSummary,
        rows: List<Pair<String, String>> = emptyList()
    ): File = exportFinancialReportPdf(
        context = context,
        business = BusinessEntity(
            id = "export",
            ownerUserId = "",
            name = businessName,
            category = "Business",
            ownerName = "",
            phone = "",
            email = "",
            address = "",
            currencyCode = currencyCode
        ),
        periodLabel = periodLabel,
        currencyCode = currencyCode,
        summary = summary,
        rows = rows
    )

    fun exportFinancialReportPdf(
        context: Context,
        business: BusinessEntity?,
        periodLabel: String,
        currencyCode: String,
        summary: FinancialSummary,
        rows: List<Pair<String, String>> = emptyList()
    ): File {
        val statementRows = listOf(
            listOf("Gross Sales", FinanceEngine.formatMoney(summary.grossSalesMinor, currencyCode)),
            listOf("Discounts Granted", "-${FinanceEngine.formatMoney(summary.discountsMinor, currencyCode)}"),
            listOf("Refunds / Reversals", "-${FinanceEngine.formatMoney(summary.refundsMinor, currencyCode)}"),
            listOf("Net Sales (Accrual)", FinanceEngine.formatMoney(summary.netSalesMinor, currencyCode)),
            listOf("Cost of Goods Sold (COGS)", "-${FinanceEngine.formatMoney(summary.cogsMinor, currencyCode)}"),
            listOf("Gross Profit (${summary.grossMarginPercent}%)", FinanceEngine.formatMoney(summary.grossProfitMinor, currencyCode)),
            listOf("Operating Expenses", "-${FinanceEngine.formatMoney(summary.operatingExpensesMinor, currencyCode)}"),
            listOf("Net Profit (${summary.netMarginPercent}%)", FinanceEngine.formatMoney(summary.netProfitMinor, currencyCode)),
            listOf("Cash Received (Cash + Transfer + Card)", FinanceEngine.formatMoney(summary.totalCashInflowMinor, currencyCode)),
            listOf("Total Cash Outflows", FinanceEngine.formatMoney(summary.totalCashOutflowMinor, currencyCode)),
            listOf("Net Cash Position", FinanceEngine.formatMoney(summary.cashPositionMinor, currencyCode)),
            listOf("Inventory Stock Valuation", FinanceEngine.formatMoney(summary.stockValuationMinor, currencyCode)),
            listOf("Customer Receivables (Debt)", FinanceEngine.formatMoney(summary.customerOutstandingDebtMinor, currencyCode)),
            listOf("Supplier Payables (Debt)", FinanceEngine.formatMoney(summary.supplierOutstandingDebtMinor, currencyCode))
        ) + rows.map { listOf(it.first, it.second) }

        val highlights = listOf(
            "NET SALES" to FinanceEngine.formatMoney(summary.netSalesMinor, currencyCode),
            "GROSS PROFIT (${summary.grossMarginPercent}%)" to FinanceEngine.formatMoney(summary.grossProfitMinor, currencyCode),
            "NET PROFIT (${summary.netMarginPercent}%)" to FinanceEngine.formatMoney(summary.netProfitMinor, currencyCode)
        )

        return exportTablePdf(
            context = context,
            business = business,
            title = "Financial Statement",
            subtitle = "Period: $periodLabel • Currency: $currencyCode",
            headers = listOf("Financial Metric", "Amount ($currencyCode)"),
            rows = statementRows,
            summaryHighlights = highlights,
            columnWeights = listOf(0.64f, 0.36f),
            rightAlignedColumns = setOf(1)
        )
    }

    fun exportTablePdf(
        context: Context,
        business: BusinessEntity?,
        title: String,
        subtitle: String,
        headers: List<String>,
        rows: List<List<String>>,
        summaryHighlights: List<Pair<String, String>> = emptyList(),
        columnWeights: List<Float> = emptyList(),
        rightAlignedColumns: Set<Int> = emptySet()
    ): File {
        val document = PdfDocument()
        val logoBitmap = MediaStorageHelper.loadBitmap(context, business?.logoUri, 180)
        val colCount = headers.size.coerceAtLeast(1)
        val weights = if (columnWeights.size == colCount && columnWeights.sum() > 0f) {
            val totalWeight = columnWeights.sum()
            columnWeights.map { CONTENT_WIDTH * (it / totalWeight) }
        } else {
            List(colCount) { CONTENT_WIDTH / colCount }
        }

        var pageNum = 1
        var page = document.startPage(PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNum).create())
        var canvas = page.canvas

        var y = drawBrandHeader(
            canvas = canvas,
            logoBitmap = logoBitmap,
            business = business,
            fallbackName = "IBKHABUDGET",
            documentTitle = title.uppercase(Locale.US),
            badgeText = "REPORT",
            subtitleRight = subtitle
        )

        if (summaryHighlights.isNotEmpty()) {
            val cardCount = summaryHighlights.size.coerceAtMost(3)
            val gap = 10f
            val cardWidth = (CONTENT_WIDTH - gap * (cardCount - 1)) / cardCount
            val cardBg = Paint().apply { color = "#ECFDF5".toColorInt() }
            val cardBorder = Paint().apply {
                color = "#A7F3D0".toColorInt()
                style = Paint.Style.STROKE
                strokeWidth = 1f
            }
            val kpiLabelPaint = Paint().apply {
                color = "#065F46".toColorInt()
                textSize = 8.5f
                isFakeBoldText = true
                isAntiAlias = true
            }
            val kpiValPaint = Paint().apply {
                color = "#123C2D".toColorInt()
                textSize = 13f
                isFakeBoldText = true
                isAntiAlias = true
            }
            summaryHighlights.take(3).forEachIndexed { idx, (label, value) ->
                val left = MARGIN_X + idx * (cardWidth + gap)
                val rect = RectF(left, y, left + cardWidth, y + 48f)
                canvas.drawRoundRect(rect, 8f, 8f, cardBg)
                canvas.drawRoundRect(rect, 8f, 8f, cardBorder)
                canvas.drawText(ellipsize(label, kpiLabelPaint, cardWidth - 16f), left + 10f, y + 18f, kpiLabelPaint)
                canvas.drawText(ellipsize(value, kpiValPaint, cardWidth - 16f), left + 10f, y + 36f, kpiValPaint)
            }
            y += 62f
        } else {
            val subPaint = Paint().apply {
                color = "#3E5247".toColorInt()
                textSize = 10f
                isAntiAlias = true
            }
            canvas.drawText(ellipsize(subtitle, subPaint, CONTENT_WIDTH), MARGIN_X, y + 6f, subPaint)
            y += 20f
        }

        y = drawTableHeader(canvas, y, headers, weights, rightAlignedColumns)

        val cellLeftPaint = Paint().apply {
            color = "#18231D".toColorInt()
            textSize = 9.5f
            isAntiAlias = true
        }
        val cellRightPaint = Paint(cellLeftPaint).apply {
            textAlign = Paint.Align.RIGHT
            isFakeBoldText = true
        }
        val zebraPaint = Paint().apply { color = "#F8FAF9".toColorInt() }
        val linePaint = Paint().apply {
            color = "#E2EAE5".toColorInt()
            strokeWidth = 0.7f
        }

        if (rows.isEmpty()) {
            canvas.drawText("No records found for this selection.", MARGIN_X + 8f, y + 20f, cellLeftPaint)
            y += 32f
        } else {
            rows.forEachIndexed { rowIdx, row ->
                if (y > 768f) {
                    drawPageFooter(canvas, pageNum, business?.name ?: "IBKHABUDGET")
                    document.finishPage(page)
                    pageNum++
                    page = document.startPage(PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNum).create())
                    canvas = page.canvas
                    y = drawCompactContinuationHeader(canvas, business?.name ?: "IBKHABUDGET", "$title (Continued)")
                    y = drawTableHeader(canvas, y, headers, weights, rightAlignedColumns)
                }

                if (rowIdx % 2 == 1) {
                    canvas.drawRect(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y + 22f, zebraPaint)
                }

                var colX = MARGIN_X
                for (c in 0 until colCount) {
                    val colW = weights[c]
                    val cellText = row.getOrNull(c).orEmpty()
                    if (c in rightAlignedColumns) {
                        val clipped = ellipsize(cellText, cellRightPaint, colW - 12f)
                        canvas.drawText(clipped, colX + colW - 6f, y + 15f, cellRightPaint)
                    } else {
                        val clipped = ellipsize(cellText, cellLeftPaint, colW - 12f)
                        canvas.drawText(clipped, colX + 6f, y + 15f, cellLeftPaint)
                    }
                    colX += colW
                }
                y += 22f
                canvas.drawLine(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y, linePaint)
            }
        }

        drawPageFooter(canvas, pageNum, business?.name ?: "IBKHABUDGET")
        document.finishPage(page)
        logoBitmap?.recycle()

        val safeTitle = title.replace(Regex("[^A-Za-z0-9]"), "_").take(24)
        val file = File(exportsDir(context), "IBKHA_${safeTitle}_${System.currentTimeMillis()}.pdf")
        FileOutputStream(file).use { out -> document.writeTo(out) }
        document.close()
        return file
    }

    /**
     * Generates a genuine OpenXML `.xlsx` Excel workbook using JDK ZipOutputStream
     * with branded header banner, styled table columns, frozen header row, auto-filter,
     * and native numeric cell types for calculation-ready spreadsheets.
     */
    fun exportExcelXlsx(
        context: Context,
        fileNamePrefix: String,
        sheetTitle: String,
        businessName: String,
        subtitle: String,
        headers: List<String>,
        rows: List<List<String>>,
        numericColumns: Set<Int> = emptySet()
    ): File {
        val colCount = headers.size.coerceAtLeast(1)
        val generatedAt = SimpleDateFormat("dd MMM yyyy HH:mm", Locale.getDefault()).format(Date())
        val sharedStrings = LinkedHashMap<String, Int>()
        fun intern(raw: String): Int {
            val clean = sanitizeXmlText(raw)
            return sharedStrings.getOrPut(clean) { sharedStrings.size }
        }

        // Pre-populate header & banner strings
        val bannerText = "$businessName — $sheetTitle"
        val bannerIdx = intern(bannerText)
        val subtitleIdx = intern("$subtitle • Generated: $generatedAt")
        val headerIndices = headers.map { intern(it) }

        val sheetRowsXml = StringBuilder()

        // Row 1: Title banner
        sheetRowsXml.append("<row r=\"1\" ht=\"26\" customHeight=\"1\">")
        sheetRowsXml.append("<c r=\"A1\" t=\"s\" s=\"1\"><v>$bannerIdx</v></c>")
        sheetRowsXml.append("</row>")

        // Row 2: Subtitle
        sheetRowsXml.append("<row r=\"2\" ht=\"18\" customHeight=\"1\">")
        sheetRowsXml.append("<c r=\"A2\" t=\"s\" s=\"2\"><v>$subtitleIdx</v></c>")
        sheetRowsXml.append("</row>")

        // Row 4: Table headers
        sheetRowsXml.append("<row r=\"4\" ht=\"22\" customHeight=\"1\">")
        headerIndices.forEachIndexed { colIdx, strIdx ->
            val ref = "${colLetter(colIdx)}4"
            sheetRowsXml.append("<c r=\"$ref\" t=\"s\" s=\"3\"><v>$strIdx</v></c>")
        }
        sheetRowsXml.append("</row>")

        // Rows 5+: Data
        val colWidths = headers.map { it.length.coerceAtLeast(10) }.toMutableList()
        rows.forEachIndexed { rowIdx, row ->
            val excelRow = 5 + rowIdx
            val isAlt = rowIdx % 2 == 1
            sheetRowsXml.append("<row r=\"$excelRow\" ht=\"19\" customHeight=\"1\">")
            for (c in 0 until colCount) {
                val rawVal = row.getOrNull(c).orEmpty()
                if (rawVal.length > colWidths[c]) colWidths[c] = rawVal.length.coerceAtMost(42)
                val ref = "${colLetter(c)}$excelRow"
                val parsedNum = if (c in numericColumns) parseSpreadsheetNumber(rawVal) else null
                if (parsedNum != null) {
                    val style = if (isAlt) 6 else 5
                    sheetRowsXml.append("<c r=\"$ref\" s=\"$style\"><v>$parsedNum</v></c>")
                } else {
                    val strIdx = intern(rawVal)
                    val style = if (isAlt) 7 else 4
                    sheetRowsXml.append("<c r=\"$ref\" t=\"s\" s=\"$style\"><v>$strIdx</v></c>")
                }
            }
            sheetRowsXml.append("</row>")
        }

        val lastCol = colLetter(colCount - 1)
        val lastRow = (4 + rows.size).coerceAtLeast(4)
        val colsXml = buildString {
            append("<cols>")
            colWidths.forEachIndexed { idx, w ->
                val width = (w + 4).coerceIn(12, 46)
                append("<col min=\"${idx + 1}\" max=\"${idx + 1}\" width=\"$width\" customWidth=\"1\"/>")
            }
            append("</cols>")
        }
        val mergeXml = if (colCount > 1) {
            "<mergeCells count=\"2\"><mergeCell ref=\"A1:${lastCol}1\"/><mergeCell ref=\"A2:${lastCol}2\"/></mergeCells>"
        } else ""

        val safeSheetName = sanitizeXmlText(sheetTitle)
            .replace(Regex("[\\\\/?*\\[\\]:]"), " ")
            .trim()
            .take(28)
            .ifBlank { "Report" }

        val worksheetXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  $colsXml
  <sheetData>$sheetRowsXml</sheetData>
  <autoFilter ref="A4:${lastCol}${lastRow}"/>
  $mergeXml
</worksheet>"""

        val sharedStringsXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.size}" uniqueCount="${sharedStrings.size}">""")
            sharedStrings.keys.forEach { s ->
                append("<si><t xml:space=\"preserve\">${escapeXml(s)}</t></si>")
            }
            append("</sst>")
        }

        val stylesXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF18231D"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FF123C2D"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF123C2D"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE6F4EE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF6FAF8"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD8E2DC"/></left>
      <right style="thin"><color rgb="FFD8E2DC"/></right>
      <top style="thin"><color rgb="FFD8E2DC"/></top>
      <bottom style="thin"><color rgb="FFD8E2DC"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>"""

        val contentTypesXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>"""

        val relsXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"""

        val workbookXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>"""

        val workbookRelsXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>"""

        val safePrefix = fileNamePrefix.replace(Regex("[^A-Za-z0-9_-]"), "_")
        val file = File(exportsDir(context), "${safePrefix}_${System.currentTimeMillis()}.xlsx")
        ZipOutputStream(FileOutputStream(file)).use { zip ->
            fun addEntry(path: String, xml: String) {
                zip.putNextEntry(ZipEntry(path))
                zip.write(xml.toByteArray(Charsets.UTF_8))
                zip.closeEntry()
            }
            addEntry("[Content_Types].xml", contentTypesXml)
            addEntry("_rels/.rels", relsXml)
            addEntry("xl/workbook.xml", workbookXml)
            addEntry("xl/_rels/workbook.xml.rels", workbookRelsXml)
            addEntry("xl/styles.xml", stylesXml)
            addEntry("xl/sharedStrings.xml", sharedStringsXml)
            addEntry("xl/worksheets/sheet1.xml", worksheetXml)
        }
        return file
    }

    fun exportMultiSheetExcelXlsx(
        context: Context,
        fileNamePrefix: String,
        businessName: String,
        sheets: List<ExcelSheetInput>
    ): File {
        val effectiveSheets = if (sheets.isEmpty()) {
            listOf(
                ExcelSheetInput(
                    sheetTitle = "Summary",
                    subtitle = "Export Summary",
                    headers = listOf("Status"),
                    rows = listOf(listOf("No data"))
                )
            )
        } else {
            sheets
        }

        val usedNames = HashSet<String>()
        val normalizedSheets = effectiveSheets.mapIndexed { idx, spec ->
            var base = sanitizeXmlText(spec.sheetTitle)
                .replace(Regex("[\\\\/?*\\[\\]:]"), " ")
                .trim()
                .take(28)
                .ifBlank { "Sheet${idx + 1}" }
            while (!usedNames.add(base)) {
                base = "${base.take(24)}_${idx + 1}"
            }
            Triple(idx + 1, base, spec)
        }

        val generatedAt = SimpleDateFormat("dd MMM yyyy HH:mm", Locale.getDefault()).format(Date())
        val sharedStrings = LinkedHashMap<String, Int>()
        fun intern(raw: String): Int {
            val clean = sanitizeXmlText(raw)
            return sharedStrings.getOrPut(clean) { sharedStrings.size }
        }

        val sheetXmlEntries = LinkedHashMap<String, String>()
        normalizedSheets.forEach { (sheetNum, _, spec) ->
            val colCount = spec.headers.size.coerceAtLeast(1)
            val bannerIdx = intern("$businessName — ${spec.sheetTitle}")
            val subtitleIdx = intern("${spec.subtitle} • Generated: $generatedAt")
            val headerIndices = spec.headers.map { intern(it) }
            val sheetRowsXml = StringBuilder()

            sheetRowsXml.append("<row r=\"1\" ht=\"26\" customHeight=\"1\">")
            sheetRowsXml.append("<c r=\"A1\" t=\"s\" s=\"1\"><v>$bannerIdx</v></c>")
            sheetRowsXml.append("</row>")

            sheetRowsXml.append("<row r=\"2\" ht=\"18\" customHeight=\"1\">")
            sheetRowsXml.append("<c r=\"A2\" t=\"s\" s=\"2\"><v>$subtitleIdx</v></c>")
            sheetRowsXml.append("</row>")

            sheetRowsXml.append("<row r=\"4\" ht=\"22\" customHeight=\"1\">")
            headerIndices.forEachIndexed { colIdx, strIdx ->
                val ref = "${colLetter(colIdx)}4"
                sheetRowsXml.append("<c r=\"$ref\" t=\"s\" s=\"3\"><v>$strIdx</v></c>")
            }
            sheetRowsXml.append("</row>")

            val colWidths = spec.headers.map { it.length.coerceAtLeast(10) }.toMutableList()
            spec.rows.forEachIndexed { rowIdx, row ->
                val excelRow = 5 + rowIdx
                val isAlt = rowIdx % 2 == 1
                sheetRowsXml.append("<row r=\"$excelRow\" ht=\"19\" customHeight=\"1\">")
                for (c in 0 until colCount) {
                    val rawVal = row.getOrNull(c).orEmpty()
                    if (rawVal.length > colWidths[c]) colWidths[c] = rawVal.length.coerceAtMost(42)
                    val ref = "${colLetter(c)}$excelRow"
                    val parsedNum = if (c in spec.numericColumns) parseSpreadsheetNumber(rawVal) else null
                    if (parsedNum != null) {
                        val style = if (isAlt) 6 else 5
                        sheetRowsXml.append("<c r=\"$ref\" s=\"$style\"><v>$parsedNum</v></c>")
                    } else {
                        val strIdx = intern(rawVal)
                        val style = if (isAlt) 7 else 4
                        sheetRowsXml.append("<c r=\"$ref\" t=\"s\" s=\"$style\"><v>$strIdx</v></c>")
                    }
                }
                sheetRowsXml.append("</row>")
            }

            val lastCol = colLetter(colCount - 1)
            val lastRow = (4 + spec.rows.size).coerceAtLeast(4)
            val colsXml = buildString {
                append("<cols>")
                colWidths.forEachIndexed { idx, w ->
                    val width = (w + 4).coerceIn(12, 46)
                    append("<col min=\"${idx + 1}\" max=\"${idx + 1}\" width=\"$width\" customWidth=\"1\"/>")
                }
                append("</cols>")
            }
            val mergeXml = if (colCount > 1) {
                "<mergeCells count=\"2\"><mergeCell ref=\"A1:${lastCol}1\"/><mergeCell ref=\"A2:${lastCol}2\"/></mergeCells>"
            } else ""

            sheetXmlEntries["xl/worksheets/sheet$sheetNum.xml"] = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  $colsXml
  <sheetData>$sheetRowsXml</sheetData>
  <autoFilter ref="A4:${lastCol}${lastRow}"/>
  $mergeXml
</worksheet>"""
        }

        val sharedStringsXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.size}" uniqueCount="${sharedStrings.size}">""")
            sharedStrings.keys.forEach { s ->
                append("<si><t xml:space=\"preserve\">${escapeXml(s)}</t></si>")
            }
            append("</sst>")
        }

        val stylesXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF18231D"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FF123C2D"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF123C2D"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE6F4EE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF6FAF8"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD8E2DC"/></left>
      <right style="thin"><color rgb="FFD8E2DC"/></right>
      <top style="thin"><color rgb="FFD8E2DC"/></top>
      <bottom style="thin"><color rgb="FFD8E2DC"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>"""

        val overrideSheets = normalizedSheets.joinToString("\n") { (num, _, _) ->
            """  <Override PartName="/xl/worksheets/sheet$num.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>"""
        }

        val contentTypesXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
$overrideSheets
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>"""

        val relsXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"""

        val sheetsDecl = normalizedSheets.joinToString("\n    ") { (num, safeName, _) ->
            """<sheet name="${escapeXml(safeName)}" sheetId="$num" r:id="rId$num"/>"""
        }
        val workbookXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    $sheetsDecl
  </sheets>
</workbook>"""

        val stylesRelId = "rId${normalizedSheets.size + 1}"
        val stringsRelId = "rId${normalizedSheets.size + 2}"
        val sheetRels = normalizedSheets.joinToString("\n") { (num, _, _) ->
            """  <Relationship Id="rId$num" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet$num.xml"/>"""
        }
        val workbookRelsXml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
$sheetRels
  <Relationship Id="$stylesRelId" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="$stringsRelId" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>"""

        val safePrefix = fileNamePrefix.replace(Regex("[^A-Za-z0-9_-]"), "_")
        val file = File(exportsDir(context), "${safePrefix}_${System.currentTimeMillis()}.xlsx")
        ZipOutputStream(FileOutputStream(file)).use { zip ->
            fun addEntry(path: String, xml: String) {
                zip.putNextEntry(ZipEntry(path))
                zip.write(xml.toByteArray(Charsets.UTF_8))
                zip.closeEntry()
            }
            addEntry("[Content_Types].xml", contentTypesXml)
            addEntry("_rels/.rels", relsXml)
            addEntry("xl/workbook.xml", workbookXml)
            addEntry("xl/_rels/workbook.xml.rels", workbookRelsXml)
            addEntry("xl/styles.xml", stylesXml)
            addEntry("xl/sharedStrings.xml", sharedStringsXml)
            sheetXmlEntries.forEach { (path, xml) -> addEntry(path, xml) }
        }
        return file
    }

    fun exportQuotePdf(
        context: Context,
        business: BusinessEntity?,
        settings: BusinessSettingsEntity?,
        quote: QuoteEntity,
        lines: List<QuotePdfLine>
    ): File {
        val cur = business?.currencyCode ?: "NGN"
        val dateFmt = SimpleDateFormat("dd MMM yyyy", Locale.getDefault())
        val rows = lines.map { line ->
            val qtyLabel = if (line.quantity % 1.0 == 0.0) line.quantity.toInt().toString() else String.format(Locale.US, "%.2f", line.quantity)
            listOf(
                line.productName,
                qtyLabel,
                FinanceEngine.formatMoney(line.unitSellingPriceMinor, cur),
                FinanceEngine.formatMoney(line.lineTotalMinor, cur)
            )
        } + buildList {
            add(listOf("Subtotal", "", "", FinanceEngine.formatMoney(quote.subtotalMinor, cur)))
            if (quote.discountMinor > 0L) {
                add(listOf("Discount", "", "", "-${FinanceEngine.formatMoney(quote.discountMinor, cur)}"))
            }
            if (quote.taxMinor > 0L) {
                add(listOf("VAT / Tax", "", "", FinanceEngine.formatMoney(quote.taxMinor, cur)))
            }
            add(listOf("QUOTED TOTAL (${quote.status})", "", "", FinanceEngine.formatMoney(quote.totalMinor, cur)))
            val noteText = quote.notes.ifBlank { settings?.receiptFooter.orEmpty().ifBlank { "Proforma quotation only." } }
            add(listOf("Note: $noteText", "", "", "Valid: ${dateFmt.format(Date(quote.validUntil))}"))
        }

        return exportTablePdf(
            context = context,
            business = business,
            title = "PROFORMA QUOTE #${quote.quoteNumber}",
            subtitle = "For: ${quote.customerName} • By: ${quote.createdBy} • Valid Until: ${dateFmt.format(Date(quote.validUntil))}",
            headers = listOf("Item Description", "Qty", "Unit Price", "Line Total"),
            rows = rows,
            summaryHighlights = listOf(
                "CUSTOMER" to quote.customerName,
                "QUOTED TOTAL" to FinanceEngine.formatMoney(quote.totalMinor, cur),
                "STATUS" to quote.status
            ),
            columnWeights = listOf(0.44f, 0.14f, 0.21f, 0.21f),
            rightAlignedColumns = setOf(1, 2, 3)
        )
    }

    fun buildWhatsAppQuoteText(
        business: BusinessEntity?,
        quote: QuoteEntity,
        lines: List<QuotePdfLine>,
        receiptFooter: String
    ): String {
        val cur = business?.currencyCode ?: "NGN"
        val dateFmt = SimpleDateFormat("dd MMM yyyy", Locale.getDefault())
        return buildList {
            add("*PROFORMA QUOTE — ${business?.name?.ifBlank { "IBKHABUDGET" } ?: "IBKHABUDGET"}*")
            add("Quote: *#${quote.quoteNumber}*")
            add("Customer: ${quote.customerName}")
            add("Valid Until: ${dateFmt.format(Date(quote.validUntil))}")
            add("--------------------------------")
            lines.forEach { line ->
                val qty = if (line.quantity % 1.0 == 0.0) line.quantity.toInt().toString() else String.format(Locale.US, "%.2f", line.quantity)
                add("${line.productName} x$qty = ${FinanceEngine.formatMoney(line.lineTotalMinor, cur)}")
            }
            add("--------------------------------")
            add("Quoted Total: *${FinanceEngine.formatMoney(quote.totalMinor, cur)}*")
            add(quote.notes.ifBlank { receiptFooter.ifBlank { "Reply to confirm this order!" } })
        }.joinToString("\n")
    }

    fun exportCashShiftZReportPdf(
        context: Context,
        business: BusinessEntity?,
        branchName: String,
        shift: CashShiftEntity
    ): File {
        val cur = business?.currencyCode ?: "NGN"
        val fmt = SimpleDateFormat("dd MMM yyyy, HH:mm", Locale.getDefault())
        val closedLabel = shift.closedAt?.let { fmt.format(Date(it)) } ?: "OPEN"
        return exportTablePdf(
            context = context,
            business = business,
            title = "Cash Shift Z-Report",
            subtitle = "Branch: $branchName • Cashier: ${shift.operatorName} • ${fmt.format(Date(shift.openedAt))} → $closedLabel",
            headers = listOf("Reconciliation Line", "Amount ($cur)"),
            rows = listOf(
                listOf("Opening Float", FinanceEngine.formatMoney(shift.openingFloatMinor, cur)),
                listOf("Cash Sales Collected", FinanceEngine.formatMoney(shift.cashSalesMinor, cur)),
                listOf("Bank Transfer Collected", FinanceEngine.formatMoney(shift.transferTotalMinor, cur)),
                listOf("Card / Split Collected", FinanceEngine.formatMoney(shift.cardTotalMinor, cur)),
                listOf("Expenses / Cash Paid Out", "-${FinanceEngine.formatMoney(shift.cashExpensesMinor, cur)}"),
                listOf("Expected Drawer Cash", FinanceEngine.formatMoney(shift.expectedCashMinor, cur)),
                listOf("Counted Physical Cash", FinanceEngine.formatMoney(shift.countedCashMinor, cur)),
                listOf("Over / Short Variance", FinanceEngine.formatMoney(shift.varianceMinor, cur))
            ),
            summaryHighlights = listOf(
                "EXPECTED CASH" to FinanceEngine.formatMoney(shift.expectedCashMinor, cur),
                "COUNTED CASH" to FinanceEngine.formatMoney(shift.countedCashMinor, cur),
                "VARIANCE" to FinanceEngine.formatMoney(shift.varianceMinor, cur)
            ),
            columnWeights = listOf(0.62f, 0.38f),
            rightAlignedColumns = setOf(1)
        )
    }

    fun exportCsv(
        context: Context,
        fileNamePrefix: String,
        headers: List<String>,
        rows: List<List<String>>
    ): File {
        val file = File(exportsDir(context), "${fileNamePrefix}_${System.currentTimeMillis()}.csv")
        val sb = StringBuilder()
        sb.append(headers.joinToString(",") { escapeCsv(it) }).append("\n")
        for (row in rows) {
            sb.append(row.joinToString(",") { escapeCsv(it) }).append("\n")
        }
        file.writeText(sb.toString(), Charsets.UTF_8)
        return file
    }

    fun shareFile(context: Context, file: File, mimeType: String, title: String) {
        val uri: Uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file
        )
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, title))
    }

    fun normalizeWhatsAppDigits(phone: String?): String {
        val trimmed = phone?.trim().orEmpty()
        if (trimmed.isBlank()) return ""
        val digits = trimmed.filter { it.isDigit() }
        return when {
            digits.length == 11 && digits.startsWith("0") -> "234${digits.drop(1)}"
            else -> digits
        }
    }

    fun launchCallDialer(context: Context, phone: String): Boolean {
        val clean = phone.filter { it.isDigit() || it == '+' }
        if (clean.isBlank()) return false
        return runCatching {
            val intent = Intent(Intent.ACTION_DIAL, "tel:$clean".toUri())
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun launchSmsApp(context: Context, phone: String, message: String): Boolean {
        val clean = phone.filter { it.isDigit() || it == '+' }
        if (clean.isBlank()) return false
        return runCatching {
            val intent = Intent(Intent.ACTION_SENDTO, "smsto:$clean".toUri()).apply {
                putExtra("sms_body", message)
            }
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun shareTextOnWhatsAppOrChooser(context: Context, message: String, phone: String? = null) {
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, message)
        }
        val waDigits = normalizeWhatsAppDigits(phone)
        if (waDigits.isNotEmpty()) {
            val waUri = "https://wa.me/$waDigits?text=${Uri.encode(message)}".toUri()
            val waIntent = Intent(Intent.ACTION_VIEW, waUri)
            if (runCatching { context.startActivity(waIntent) }.isSuccess) {
                return
            }
        }
        context.startActivity(Intent.createChooser(sendIntent, "Share via"))
    }

    private fun drawBrandHeader(
        canvas: Canvas,
        logoBitmap: Bitmap?,
        business: BusinessEntity?,
        fallbackName: String,
        documentTitle: String,
        badgeText: String,
        subtitleRight: String
    ): Float {
        val headerBg = Paint().apply { color = "#123C2D".toColorInt() }
        val accentPaint = Paint().apply { color = "#16A36A".toColorInt() }
        canvas.drawRect(0f, 0f, PAGE_WIDTH.toFloat(), 112f, headerBg)
        canvas.drawRect(0f, 112f, PAGE_WIDTH.toFloat(), 116f, accentPaint)

        val bizName = business?.name?.takeIf { it.isNotBlank() } ?: fallbackName
        val logoRect = RectF(MARGIN_X, 20f, MARGIN_X + 64f, 84f)
        if (logoBitmap != null) {
            val logoBg = Paint().apply { color = Color.WHITE }
            canvas.drawRoundRect(logoRect, 12f, 12f, logoBg)
            canvas.save()
            val clipPath = Path().apply { addRoundRect(logoRect, 12f, 12f, Path.Direction.CW) }
            canvas.clipPath(clipPath)
            val srcRect = Rect(0, 0, logoBitmap.width, logoBitmap.height)
            canvas.drawBitmap(logoBitmap, srcRect, logoRect, Paint(Paint.FILTER_BITMAP_FLAG))
            canvas.restore()
        } else {
            val badgeBg = Paint().apply { color = "#16A36A".toColorInt() }
            canvas.drawRoundRect(logoRect, 12f, 12f, badgeBg)
            val initials = bizName.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
                .take(2).joinToString("") { it.first().uppercaseChar().toString() }.ifBlank { "IB" }
            val initialsPaint = Paint().apply {
                color = Color.WHITE
                textSize = 22f
                isFakeBoldText = true
                textAlign = Paint.Align.CENTER
                isAntiAlias = true
            }
            canvas.drawText(initials, logoRect.centerX(), logoRect.centerY() + 8f, initialsPaint)
        }

        val infoLeft = MARGIN_X + 78f
        val maxInfoWidth = 270f
        val namePaint = Paint().apply {
            color = Color.WHITE
            textSize = 17f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val infoPaint = Paint().apply {
            color = "#D1FAE5".toColorInt()
            textSize = 9.5f
            isAntiAlias = true
        }
        canvas.drawText(ellipsize(bizName, namePaint, maxInfoWidth), infoLeft, 36f, namePaint)

        val line2 = listOfNotNull(
            business?.address?.takeIf { it.isNotBlank() },
            business?.category?.takeIf { it.isNotBlank() && business.address.isBlank() }
        ).firstOrNull().orEmpty()
        if (line2.isNotBlank()) {
            canvas.drawText(ellipsize(line2, infoPaint, maxInfoWidth), infoLeft, 53f, infoPaint)
        }
        val contactLine = listOfNotNull(
            business?.phone?.takeIf { it.isNotBlank() },
            business?.email?.takeIf { it.isNotBlank() }
        ).joinToString(" • ")
        if (contactLine.isNotBlank()) {
            canvas.drawText(ellipsize(contactLine, infoPaint, maxInfoWidth), infoLeft, 69f, infoPaint)
        }

        val rightX = PAGE_WIDTH - MARGIN_X
        val docTitlePaint = Paint().apply {
            color = "#A7F3D0".toColorInt()
            textSize = 11f
            isFakeBoldText = true
            textAlign = Paint.Align.RIGHT
            isAntiAlias = true
        }
        val subRightPaint = Paint().apply {
            color = Color.WHITE
            textSize = 9.5f
            textAlign = Paint.Align.RIGHT
            isAntiAlias = true
        }
        canvas.drawText(documentTitle, rightX, 34f, docTitlePaint)
        canvas.drawText(ellipsize(subtitleRight, subRightPaint, 165f), rightX, 52f, subRightPaint)

        val pillText = badgeText.uppercase(Locale.US)
        val pillBg = Paint().apply {
            color = when (pillText) {
                "REVERSED" -> "#DC2626".toColorInt()
                "CREDIT", "PARTIAL" -> "#D97706".toColorInt()
                else -> "#16A36A".toColorInt()
            }
        }
        val pillWidth = (pillText.length * 6.5f + 22f).coerceIn(58f, 120f)
        val pillRect = RectF(rightX - pillWidth, 64f, rightX, 82f)
        canvas.drawRoundRect(pillRect, 9f, 9f, pillBg)
        val pillPaint = Paint().apply {
            color = Color.WHITE
            textSize = 9f
            isFakeBoldText = true
            textAlign = Paint.Align.CENTER
            isAntiAlias = true
        }
        canvas.drawText(pillText, pillRect.centerX(), pillRect.centerY() + 3f, pillPaint)

        return 132f
    }

    private fun drawCompactContinuationHeader(canvas: Canvas, businessName: String, title: String): Float {
        val bar = Paint().apply { color = "#123C2D".toColorInt() }
        canvas.drawRect(0f, 0f, PAGE_WIDTH.toFloat(), 44f, bar)
        val titlePaint = Paint().apply {
            color = Color.WHITE
            textSize = 12f
            isFakeBoldText = true
            isAntiAlias = true
        }
        canvas.drawText("$businessName • $title", MARGIN_X, 27f, titlePaint)
        return 60f
    }

    private fun drawTableHeader(
        canvas: Canvas,
        startY: Float,
        headers: List<String>,
        widths: List<Float>,
        rightAlignedColumns: Set<Int>
    ): Float {
        val bgPaint = Paint().apply { color = "#E6F4EE".toColorInt() }
        canvas.drawRect(MARGIN_X, startY, PAGE_WIDTH - MARGIN_X, startY + 24f, bgPaint)
        val borderPaint = Paint().apply {
            color = "#123C2D".toColorInt()
            strokeWidth = 1.2f
        }
        canvas.drawLine(MARGIN_X, startY + 24f, PAGE_WIDTH - MARGIN_X, startY + 24f, borderPaint)

        val headerLeft = Paint().apply {
            color = "#123C2D".toColorInt()
            textSize = 9.5f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val headerRight = Paint(headerLeft).apply { textAlign = Paint.Align.RIGHT }

        var colX = MARGIN_X
        headers.forEachIndexed { idx, label ->
            val w = widths[idx]
            if (idx in rightAlignedColumns) {
                canvas.drawText(ellipsize(label, headerRight, w - 12f), colX + w - 6f, startY + 16f, headerRight)
            } else {
                canvas.drawText(ellipsize(label, headerLeft, w - 12f), colX + 6f, startY + 16f, headerLeft)
            }
            colX += w
        }
        return startY + 26f
    }

    private fun drawPageFooter(canvas: Canvas, pageNum: Int, businessName: String) {
        val divider = Paint().apply {
            color = "#DCE5DF".toColorInt()
            strokeWidth = 0.8f
        }
        canvas.drawLine(MARGIN_X, FOOTER_Y - 14f, PAGE_WIDTH - MARGIN_X, FOOTER_Y - 14f, divider)
        val footPaint = Paint().apply {
            color = "#5E7066".toColorInt()
            textSize = 8.5f
            isAntiAlias = true
        }
        val rightFoot = Paint(footPaint).apply { textAlign = Paint.Align.RIGHT }
        val dateStr = SimpleDateFormat("dd MMM yyyy HH:mm", Locale.getDefault()).format(Date())
        canvas.drawText("$businessName • Powered by IBKHABUDGET • $dateStr", MARGIN_X, FOOTER_Y, footPaint)
        canvas.drawText("Page $pageNum", PAGE_WIDTH - MARGIN_X, FOOTER_Y, rightFoot)
    }

    private fun ellipsize(text: String, paint: Paint, maxWidth: Float): String {
        if (text.isEmpty() || paint.measureText(text) <= maxWidth) return text
        var end = text.length
        while (end > 1 && paint.measureText("${text.substring(0, end)}…") > maxWidth) {
            end--
        }
        return if (end <= 1) text.take(1) else "${text.substring(0, end)}…"
    }

    private fun colLetter(index: Int): String {
        var n = index
        val sb = StringBuilder()
        while (n >= 0) {
            sb.insert(0, ('A' + (n % 26)))
            n = (n / 26) - 1
        }
        return sb.toString()
    }

    private fun parseSpreadsheetNumber(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        // Match optional minus and digits with optional decimal point (only when plain numeric string)
        if (!trimmed.matches(Regex("^-?\\d+(\\.\\d+)?$"))) return null
        return trimmed.toDoubleOrNull()?.let { d ->
            if (d.isFinite()) trimmed else null
        }
    }

    private fun sanitizeXmlText(raw: String): String {
        val sb = StringBuilder(raw.length)
        for (ch in raw) {
            val code = ch.code
            val valid = code == 0x9 || code == 0xA || code == 0xD || code >= 0x20
            if (valid) sb.append(ch) else sb.append(' ')
        }
        return sb.toString()
    }

    private fun escapeXml(text: String): String = text
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")

    private fun escapeCsv(value: String): String {
        val needsQuotes = value.contains(",") || value.contains("\"") || value.contains("\n")
        val escaped = value.replace("\"", "\"\"")
        return if (needsQuotes) "\"$escaped\"" else escaped
    }
}
