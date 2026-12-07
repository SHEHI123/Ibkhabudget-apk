package com.example.core.export

import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.core.graphics.toColorInt
import androidx.core.net.toUri
import com.example.core.finance.FinanceEngine
import com.example.core.finance.FinancialSummary
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object ReportExporter {

    private fun exportsDir(context: Context): File {
        val dir = File(context.cacheDir, "exports")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    fun exportFinancialReportPdf(
        context: Context,
        businessName: String,
        periodLabel: String,
        currencyCode: String,
        summary: FinancialSummary,
        rows: List<Pair<String, String>>
    ): File {
        val document = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
        val page = document.startPage(pageInfo)
        val canvas: Canvas = page.canvas

        val headerBg = Paint().apply { color = "#123C2D".toColorInt() }
        val accentPaint = Paint().apply { color = "#16A36A".toColorInt() }
        val titlePaint = Paint().apply {
            color = Color.WHITE
            textSize = 20f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val subtitlePaint = Paint().apply {
            color = "#D1FAE5".toColorInt()
            textSize = 11f
            isAntiAlias = true
        }
        val sectionPaint = Paint().apply {
            color = "#123C2D".toColorInt()
            textSize = 14f
            isFakeBoldText = true
            isAntiAlias = true
        }
        val labelPaint = Paint().apply {
            color = "#18231D".toColorInt()
            textSize = 11f
            isAntiAlias = true
        }
        val valuePaint = Paint().apply {
            color = "#123C2D".toColorInt()
            textSize = 11f
            isFakeBoldText = true
            textAlign = Paint.Align.RIGHT
            isAntiAlias = true
        }
        val linePaint = Paint().apply {
            color = "#D8E2DC".toColorInt()
            strokeWidth = 1f
        }

        canvas.drawRect(0f, 0f, 595f, 96f, headerBg)
        canvas.drawRect(0f, 96f, 595f, 100f, accentPaint)
        canvas.drawText("IBKHABUDGET", 36f, 40f, titlePaint)
        canvas.drawText("$businessName • $periodLabel", 36f, 64f, subtitlePaint)
        val dateStr = SimpleDateFormat("dd MMM yyyy HH:mm", Locale.getDefault()).format(Date())
        canvas.drawText("Generated: $dateStr", 36f, 82f, subtitlePaint)

        var y = 136f
        canvas.drawText("PROFIT & LOSS AND FINANCIAL POSITION", 36f, y, sectionPaint)
        y += 18f

        val coreLines = listOf(
            "Gross Sales" to FinanceEngine.formatMoney(summary.grossSalesMinor, currencyCode),
            "Discounts" to FinanceEngine.formatMoney(summary.discountsMinor, currencyCode),
            "Refunds / Reversals" to FinanceEngine.formatMoney(summary.refundsMinor, currencyCode),
            "Net Sales (Accrual)" to FinanceEngine.formatMoney(summary.netSalesMinor, currencyCode),
            "Cost of Goods Sold (COGS)" to FinanceEngine.formatMoney(summary.cogsMinor, currencyCode),
            "Gross Profit (${summary.grossMarginPercent}%)" to FinanceEngine.formatMoney(summary.grossProfitMinor, currencyCode),
            "Operating Expenses" to FinanceEngine.formatMoney(summary.operatingExpensesMinor, currencyCode),
            "Net Profit (${summary.netMarginPercent}%)" to FinanceEngine.formatMoney(summary.netProfitMinor, currencyCode),
            "Cash Received (Cash + Transfer + Card)" to FinanceEngine.formatMoney(summary.totalCashInflowMinor, currencyCode),
            "Cash Position" to FinanceEngine.formatMoney(summary.cashPositionMinor, currencyCode),
            "Inventory Stock Valuation" to FinanceEngine.formatMoney(summary.stockValuationMinor, currencyCode),
            "Customer Receivables (Debt)" to FinanceEngine.formatMoney(summary.customerOutstandingDebtMinor, currencyCode),
            "Supplier Payables (Debt)" to FinanceEngine.formatMoney(summary.supplierOutstandingDebtMinor, currencyCode)
        ) + rows

        for ((label, value) in coreLines) {
            if (y > 790f) break
            canvas.drawText(label, 36f, y, labelPaint)
            canvas.drawText(value, 559f, y, valuePaint)
            y += 8f
            canvas.drawLine(36f, y, 559f, y, linePaint)
            y += 18f
        }

        document.finishPage(page)

        val safeName = businessName.replace(Regex("[^A-Za-z0-9]"), "_").take(20)
        val file = File(exportsDir(context), "IBKHA_Report_${safeName}_${System.currentTimeMillis()}.pdf")
        FileOutputStream(file).use { out -> document.writeTo(out) }
        document.close()
        return file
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

    private fun escapeCsv(value: String): String {
        val needsQuotes = value.contains(",") || value.contains("\"") || value.contains("\n")
        val escaped = value.replace("\"", "\"\"")
        return if (needsQuotes) "\"$escaped\"" else escaped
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

    fun shareTextOnWhatsAppOrChooser(context: Context, message: String, phone: String? = null) {
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, message)
        }
        if (!phone.isNullOrBlank()) {
            val digits = phone.filter { it.isDigit() }
            if (digits.isNotEmpty()) {
                val waIntent = Intent(Intent.ACTION_VIEW).apply {
                    data = "https://wa.me/$digits?text=${Uri.encode(message)}".toUri()
                }
                if (waIntent.resolveActivity(context.packageManager) != null) {
                    context.startActivity(waIntent)
                    return
                }
            }
        }
        context.startActivity(Intent.createChooser(sendIntent, "Share via"))
    }
}
