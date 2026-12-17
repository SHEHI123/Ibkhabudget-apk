import { strToU8, zipSync } from "fflate";
import { jsPDF } from "jspdf";
import { formatDateOnly, formatDateTime, formatMoney } from "./finance";
import { Business, CashShift, parseQuoteItems, QuoteRecord, Sale, SaleItem, SubscriptionPayment } from "./types";

function xmlEscape(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(indexZero: number): string {
  let col = indexZero + 1;
  let out = "";
  while (col > 0) {
    const rem = (col - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    col = Math.floor((col - 1) / 26);
  }
  return out;
}

function tryDrawDataLogo(
  doc: jsPDF,
  logoUri: string | null | undefined,
  x: number,
  y: number,
  size: number
): boolean {
  if (!logoUri || !logoUri.startsWith("data:image/")) return false;
  try {
    const lower = logoUri.slice(0, 40).toLowerCase();
    const format = lower.includes("image/png")
      ? "PNG"
      : lower.includes("image/webp")
        ? "WEBP"
        : "JPEG";
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, size, size, 6, 6, "F");
    doc.addImage(logoUri, format, x + 2, y + 2, size - 4, size - 4, undefined, "FAST");
    return true;
  } catch {
    return false;
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportExcelXlsx(params: {
  fileNamePrefix: string;
  sheetTitle: string;
  businessName: string;
  subtitle: string;
  headers: string[];
  rows: string[][];
  numericColumns?: number[];
}): void {
  const numericSet = new Set(params.numericColumns ?? []);
  const safeSheetName =
    params.sheetTitle.replace(/[\\/?*\[\]:]/g, " ").trim().slice(0, 31) || "Report";

  const sheetRows: string[][] = [
    [params.businessName || "IBKHABUDGET"],
    [params.subtitle || params.sheetTitle],
    [`Generated: ${formatDateTime(Date.now())}`],
    [],
    params.headers,
    ...params.rows
  ];

  const colCount = Math.max(1, params.headers.length);
  const widths = Array.from({ length: colCount }, (_, c) => {
    const maxLen = Math.max(
      params.headers[c]?.length ?? 10,
      ...params.rows.map((r) => (r[c] ?? "").length)
    );
    return Math.min(42, Math.max(12, maxLen + 4));
  });

  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const rowsXml = sheetRows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellXml = cells
        .map((rawVal, cIdx) => {
          const val = rawVal ?? "";
          const ref = `${colLetter(cIdx)}${rowNum}`;
          if (rIdx === 0) {
            return `<c r="${ref}" s="1" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
          }
          if (rIdx === 1 || rIdx === 2) {
            return `<c r="${ref}" s="2" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
          }
          if (rIdx === 4) {
            return `<c r="${ref}" s="3" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
          }
          if (rIdx > 4 && numericSet.has(cIdx)) {
            const cleanNum = Number(val.replace(/,/g, "").trim());
            if (val.trim() !== "" && Number.isFinite(cleanNum)) {
              return `<c r="${ref}" s="4"><v>${cleanNum}</v></c>`;
            }
          }
          return `<c r="${ref}" s="0" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowNum}">${cellXml}</row>`;
    })
    .join("");

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF18231D"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF123C2D"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FF55665D"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF123C2D"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><bottom style="thin"><color rgb="FFD3DFD8"/></bottom></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0"/>
    <xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0"><alignment horizontal="right"/></xf>
  </cellXfs>
</styleSheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${xmlEscape(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipped = zipSync({
    "[Content_Types].xml": strToU8(contentTypesXml),
    "_rels/.rels": strToU8(rootRelsXml),
    "xl/workbook.xml": strToU8(workbookXml),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
    "xl/styles.xml": strToU8(stylesXml),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml)
  });

  const blob = new Blob([new Uint8Array(zipped)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${params.fileNamePrefix}_${stamp}.xlsx`);
}

export function exportTablePdf(params: {
  business: Business | null;
  title: string;
  subtitle: string;
  headers: string[];
  rows: string[][];
  summaryHighlights?: Array<[string, string]>;
  rightAlignedColumns?: number[];
}): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  const rightSet = new Set(params.rightAlignedColumns ?? []);

  let y = 0;

  const drawHeader = (pageNum: number) => {
    doc.setFillColor(18, 60, 45);
    doc.rect(0, 0, pageWidth, 84, "F");
    doc.setFillColor(22, 163, 106);
    doc.rect(0, 80, pageWidth, 4, "F");

    const hasLogo = tryDrawDataLogo(doc, params.business?.logoUri, margin, 18, 44);
    const textX = hasLogo ? margin + 54 : margin;

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(params.business?.name || "IBKHABUDGET", textX, 34);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(209, 250, 229);
    const meta = [params.business?.phone, params.business?.address].filter(Boolean).join(" • ");
    doc.text(meta || "SMART BUSINESS. BETTER CONTROL.", textX, 51);
    doc.text(
      `Generated ${formatDateOnly(Date.now())} • Page ${pageNum}`,
      pageWidth - margin,
      34,
      { align: "right" }
    );

    y = 110;
    doc.setTextColor(24, 35, 29);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(params.title, margin, y);
    y += 16;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(85, 102, 93);
    doc.text(params.subtitle, margin, y);
    y += 18;
  };

  let pageNum = 1;
  drawHeader(pageNum);

  if (params.summaryHighlights && params.summaryHighlights.length > 0) {
    const cards = params.summaryHighlights.slice(0, 4);
    const gap = 8;
    const cardW = (contentWidth - gap * (cards.length - 1)) / cards.length;
    cards.forEach(([label, value], idx) => {
      const cx = margin + idx * (cardW + gap);
      doc.setFillColor(244, 247, 245);
      doc.setDrawColor(211, 223, 216);
      doc.roundedRect(cx, y, cardW, 44, 6, 6, "FD");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(85, 102, 93);
      doc.text(label.toUpperCase(), cx + 8, y + 15);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(18, 60, 45);
      doc.text(value, cx + 8, y + 33);
    });
    y += 58;
  }

  const colCount = Math.max(1, params.headers.length);
  const colWidth = contentWidth / colCount;

  const drawTableHeader = () => {
    doc.setFillColor(18, 60, 45);
    doc.rect(margin, y, contentWidth, 24, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    params.headers.forEach((h, idx) => {
      const x = rightSet.has(idx) ? margin + (idx + 1) * colWidth - 6 : margin + idx * colWidth + 6;
      doc.text(h.slice(0, 24), x, y + 15, { align: rightSet.has(idx) ? "right" : "left" });
    });
    y += 24;
  };

  drawTableHeader();

  params.rows.forEach((row, rIdx) => {
    if (y > pageHeight - 54) {
      doc.addPage();
      pageNum += 1;
      drawHeader(pageNum);
      drawTableHeader();
    }
    if (rIdx % 2 === 1) {
      doc.setFillColor(248, 250, 249);
      doc.rect(margin, y, contentWidth, 20, "F");
    }
    doc.setDrawColor(231, 239, 234);
    doc.line(margin, y + 20, margin + contentWidth, y + 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(24, 35, 29);
    row.forEach((cell, cIdx) => {
      const x = rightSet.has(cIdx) ? margin + (cIdx + 1) * colWidth - 6 : margin + cIdx * colWidth + 6;
      doc.text(String(cell ?? "").slice(0, 28), x, y + 13.5, {
        align: rightSet.has(cIdx) ? "right" : "left"
      });
    });
    y += 20;
  });

  doc.setFontSize(8);
  doc.setTextColor(120, 134, 127);
  doc.text("Powered by IBKHABUDGET — SMART BUSINESS. BETTER CONTROL.", margin, pageHeight - 22);
  doc.save(`${params.title.replace(/[^a-zA-Z0-9]+/g, "_")}.pdf`);
}

export function exportSalesReceiptPdf(params: {
  business: Business | null;
  sale: Sale;
  items: SaleItem[];
  receiptFooter: string;
}): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const currency = params.business?.currencyCode ?? "NGN";

  doc.setFillColor(18, 60, 45);
  doc.rect(0, 0, pageWidth, 108, "F");
  doc.setFillColor(22, 163, 106);
  doc.rect(0, 104, pageWidth, 4, "F");

  const hasLogo = tryDrawDataLogo(doc, params.business?.logoUri, margin, 22, 54);
  const brandX = hasLogo ? margin + 66 : margin;

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(params.business?.name || "IBKHABUDGET", brandX, 42);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(209, 250, 229);
  if (params.business?.category) doc.text(params.business.category, brandX, 58);
  const contact = [params.business?.phone, params.business?.email].filter(Boolean).join(" • ");
  if (contact) doc.text(contact, brandX, 74);
  if (params.business?.address) doc.text(params.business.address.slice(0, 75), brandX, 90);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("OFFICIAL RECEIPT", pageWidth - margin, 42, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`#${params.sale.invoiceNumber}`, pageWidth - margin, 60, { align: "right" });
  doc.text(formatDateTime(params.sale.createdAt), pageWidth - margin, 76, { align: "right" });

  let y = 136;
  doc.setFillColor(244, 247, 245);
  doc.roundedRect(margin, y, contentWidth, 54, 8, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(24, 35, 29);
  doc.text(`Customer: ${params.sale.customerName}`, margin + 14, y + 20);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Cashier: ${params.sale.cashierName} • Payment: ${params.sale.paymentMethod} • Status: ${params.sale.status}`,
    margin + 14,
    y + 38
  );
  y += 74;

  // Items header
  doc.setFillColor(18, 60, 45);
  doc.rect(margin, y, contentWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("ITEM", margin + 10, y + 15);
  doc.text("QTY", margin + contentWidth * 0.56, y + 15, { align: "right" });
  doc.text("UNIT PRICE", margin + contentWidth * 0.77, y + 15, { align: "right" });
  doc.text("TOTAL", pageWidth - margin - 10, y + 15, { align: "right" });
  y += 26;

  doc.setFont("helvetica", "normal");
  doc.setTextColor(24, 35, 29);
  params.items.forEach((it) => {
    doc.text(it.productName.slice(0, 38), margin + 10, y + 14);
    doc.text(String(it.quantity), margin + contentWidth * 0.56, y + 14, { align: "right" });
    doc.text(formatMoney(it.unitSellingPriceMinor, currency), margin + contentWidth * 0.77, y + 14, {
      align: "right"
    });
    doc.text(formatMoney(it.lineTotalMinor, currency), pageWidth - margin - 10, y + 14, {
      align: "right"
    });
    doc.setDrawColor(231, 239, 234);
    doc.line(margin, y + 22, pageWidth - margin, y + 22);
    y += 24;
  });

  y += 14;
  const summaryRows: Array<[string, string, boolean]> = [
    ["Subtotal", formatMoney(params.sale.subtotalMinor, currency), false],
    ...(params.sale.discountMinor > 0
      ? ([["Discount", `-${formatMoney(params.sale.discountMinor, currency)}`, false]] as Array<
          [string, string, boolean]
        >)
      : []),
    ...(params.sale.taxMinor > 0
      ? ([["Tax / VAT", formatMoney(params.sale.taxMinor, currency), false]] as Array<
          [string, string, boolean]
        >)
      : []),
    ["Grand Total", formatMoney(params.sale.totalMinor, currency), true],
    ["Amount Paid", formatMoney(params.sale.amountPaidMinor, currency), false],
    ...(params.sale.balanceDueMinor > 0
      ? ([["Balance Due", formatMoney(params.sale.balanceDueMinor, currency), true]] as Array<
          [string, string, boolean]
        >)
      : [])
  ];

  summaryRows.forEach(([label, val, bold]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 12 : 10);
    doc.setTextColor(bold ? 18 : 85, bold ? 60 : 102, bold ? 45 : 93);
    doc.text(label, pageWidth - margin - 160, y);
    doc.text(val, pageWidth - margin - 10, y, { align: "right" });
    y += bold ? 20 : 16;
  });

  y += 20;
  doc.setDrawColor(211, 223, 216);
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(10);
  doc.setTextColor(85, 102, 93);
  doc.text(params.receiptFooter || "Thank you for your patronage!", pageWidth / 2, y, {
    align: "center"
  });

  doc.save(`Receipt_${params.sale.invoiceNumber}.pdf`);
}

export function buildWhatsAppReceiptUrl(params: {
  business: Business | null;
  sale: Sale;
  items: SaleItem[];
  receiptFooter: string;
}): string {
  const cur = params.business?.currencyCode ?? "NGN";
  const lines = [
    `*${params.business?.name || "IBKHABUDGET"}*`,
    ...(params.business?.phone ? [`Tel: ${params.business.phone}`] : []),
    ...(params.business?.address ? [params.business.address] : []),
    `--------------------------------`,
    `Receipt: *#${params.sale.invoiceNumber}*`,
    `Date: ${formatDateTime(params.sale.createdAt)}`,
    `Customer: ${params.sale.customerName}`,
    `Status: ${params.sale.status} (${params.sale.paymentMethod})`,
    `--------------------------------`,
    ...params.items.map(
      (i) =>
        `${i.productName} x${i.quantity} = ${formatMoney(i.lineTotalMinor, cur)}`
    ),
    `--------------------------------`,
    `Total: *${formatMoney(params.sale.totalMinor, cur)}*`,
    `Paid: ${formatMoney(params.sale.amountPaidMinor, cur)}`,
    ...(params.sale.balanceDueMinor > 0
      ? [`Balance Due: *${formatMoney(params.sale.balanceDueMinor, cur)}*`]
      : []),
    ``,
    params.receiptFooter || "Thank you for your patronage!"
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function exportSubscriptionReceiptPdf(params: {
  payment: SubscriptionPayment;
  customerName: string;
  customerEmail: string;
  businessName?: string | null;
}): void {
  const { payment } = params;
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;

  doc.setFillColor(18, 60, 45);
  doc.rect(0, 0, pageWidth, 108, "F");
  doc.setFillColor(22, 163, 106);
  doc.rect(0, 104, pageWidth, 4, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("IBKHABUDGET", margin, 44);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(209, 250, 229);
  doc.text("SMART BUSINESS. BETTER CONTROL.", margin, 62);
  doc.text("Official Subscription Payment Receipt", margin, 78);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("SUBSCRIPTION RECEIPT", pageWidth - margin, 44, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Ref: ${payment.reference}`, pageWidth - margin, 62, { align: "right" });
  doc.text(formatDateTime(payment.createdAt), pageWidth - margin, 78, { align: "right" });

  let y = 136;
  doc.setFillColor(244, 247, 245);
  doc.setDrawColor(211, 223, 216);
  doc.roundedRect(margin, y, contentWidth, 74, 8, 8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(24, 35, 29);
  doc.text(`Account Holder: ${params.customerName || "IBKHABUDGET Merchant"}`, margin + 14, y + 22);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(85, 102, 93);
  doc.text(`Email: ${params.customerEmail || "N/A"}`, margin + 14, y + 40);
  if (params.businessName) {
    doc.text(`Workspace: ${params.businessName}`, margin + 14, y + 58);
  }
  doc.setFont("helvetica", "bold");
  doc.setTextColor(22, 163, 106);
  doc.text(`STATUS: ${payment.verificationStatus}`, pageWidth - margin - 14, y + 22, {
    align: "right"
  });

  y += 96;
  doc.setFillColor(18, 60, 45);
  doc.rect(margin, y, contentWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("DESCRIPTION", margin + 12, y + 15);
  doc.text("DETAILS", pageWidth - margin - 12, y + 15, { align: "right" });
  y += 26;

  const rows: Array<[string, string]> = [
    ["Subscription Plan", `${payment.planCode} (${payment.billingCycle})`],
    ["Payment Provider", payment.provider],
    ["Transaction Reference", payment.reference],
    ...(payment.virtualBankName
      ? ([["Bank Channel", payment.virtualBankName]] as Array<[string, string]>)
      : []),
    ...(payment.virtualAccountNumber
      ? ([["Virtual Account", payment.virtualAccountNumber]] as Array<[string, string]>)
      : []),
    ["Payment Date", formatDateTime(payment.createdAt)],
    ["Amount Paid", formatMoney(payment.amountMinor, "NGN")]
  ];

  rows.forEach(([label, val], idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 249);
      doc.rect(margin, y, contentWidth, 24, "F");
    }
    doc.setDrawColor(231, 239, 234);
    doc.line(margin, y + 24, pageWidth - margin, y + 24);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(85, 102, 93);
    doc.text(label, margin + 12, y + 16);
    doc.setFont("helvetica", idx === rows.length - 1 ? "bold" : "normal");
    doc.setTextColor(idx === rows.length - 1 ? 18 : 24, idx === rows.length - 1 ? 60 : 35, idx === rows.length - 1 ? 45 : 29);
    doc.text(val, pageWidth - margin - 12, y + 16, { align: "right" });
    y += 24;
  });

  y += 28;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(85, 102, 93);
  doc.text(
    "This receipt confirms verified subscription settlement on IBKHABUDGET across Web & Android.",
    pageWidth / 2,
    y,
    { align: "center" }
  );
  doc.save(`IBKHABUDGET_Receipt_${payment.reference}.pdf`);
}

export interface MultiSheetSpec {
  sheetTitle: string;
  subtitle: string;
  headers: string[];
  rows: string[][];
  numericColumns?: number[];
}

export function exportMultiSheetExcelXlsx(params: {
  fileNamePrefix: string;
  businessName: string;
  sheets: MultiSheetSpec[];
}): void {
  const safeSheets = params.sheets.length > 0 ? params.sheets : [];
  if (safeSheets.length === 0) return;

  const usedNames = new Set<string>();
  const normalized = safeSheets.map((s, idx) => {
    let base = s.sheetTitle.replace(/[\\/?*\[\]:]/g, " ").trim().slice(0, 28) || `Sheet${idx + 1}`;
    while (usedNames.has(base)) {
      base = `${base.slice(0, 25)}_${idx + 1}`;
    }
    usedNames.add(base);
    return { ...s, safeName: base, sheetIndex: idx + 1 };
  });

  const buildWorksheetXml = (spec: MultiSheetSpec): string => {
    const numericSet = new Set(spec.numericColumns ?? []);
    const sheetRows: string[][] = [
      [params.businessName || "IBKHABUDGET"],
      [spec.subtitle || spec.sheetTitle],
      [`Generated: ${formatDateTime(Date.now())}`],
      [],
      spec.headers,
      ...spec.rows
    ];
    const colCount = Math.max(1, spec.headers.length);
    const widths = Array.from({ length: colCount }, (_, c) => {
      const maxLen = Math.max(
        spec.headers[c]?.length ?? 10,
        ...spec.rows.map((r) => (r[c] ?? "").length)
      );
      return Math.min(44, Math.max(12, maxLen + 4));
    });
    const colsXml = widths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join("");
    const rowsXml = sheetRows
      .map((cells, rIdx) => {
        const rowNum = rIdx + 1;
        const cellXml = cells
          .map((rawVal, cIdx) => {
            const val = rawVal ?? "";
            const ref = `${colLetter(cIdx)}${rowNum}`;
            if (rIdx === 0) return `<c r="${ref}" s="1" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
            if (rIdx === 1 || rIdx === 2) return `<c r="${ref}" s="2" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
            if (rIdx === 4) return `<c r="${ref}" s="3" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
            if (rIdx > 4 && numericSet.has(cIdx)) {
              const cleanNum = Number(val.replace(/,/g, "").trim());
              if (val.trim() !== "" && Number.isFinite(cleanNum)) {
                return `<c r="${ref}" s="4"><v>${cleanNum}</v></c>`;
              }
            }
            return `<c r="${ref}" s="0" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rowNum}">${cellXml}</row>`;
      })
      .join("");
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<cols>${colsXml}</cols><sheetData>${rowsXml}</sheetData></worksheet>`
    );
  };

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF18231D"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF123C2D"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FF55665D"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF123C2D"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><bottom style="thin"><color rgb="FFD3DFD8"/></bottom></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0"/>
    <xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0"><alignment horizontal="right"/></xf>
  </cellXfs>
</styleSheet>`;

  const overrideSheets = normalized
    .map(
      (s) =>
        `  <Override PartName="/xl/worksheets/sheet${s.sheetIndex}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("\n");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${overrideSheets}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetsDecl = normalized
    .map((s) => `<sheet name="${xmlEscape(s.safeName)}" sheetId="${s.sheetIndex}" r:id="rId${s.sheetIndex}"/>`)
    .join("");
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetsDecl}</sheets>
</workbook>`;

  const stylesRelId = `rId${normalized.length + 1}`;
  const sheetRels = normalized
    .map(
      (s) =>
        `  <Relationship Id="rId${s.sheetIndex}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.sheetIndex}.xml"/>`
    )
    .join("\n");
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypesXml),
    "_rels/.rels": strToU8(rootRelsXml),
    "xl/workbook.xml": strToU8(workbookXml),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
    "xl/styles.xml": strToU8(stylesXml)
  };
  for (const s of normalized) {
    zipEntries[`xl/worksheets/sheet${s.sheetIndex}.xml`] = strToU8(buildWorksheetXml(s));
  }

  const zipped = zipSync(zipEntries);
  const blob = new Blob([new Uint8Array(zipped)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${params.fileNamePrefix}_${stamp}.xlsx`);
}

export function exportQuotePdf(params: {
  business: Business | null;
  quote: QuoteRecord;
  receiptFooter: string;
}): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const currency = params.business?.currencyCode ?? "NGN";

  doc.setFillColor(18, 60, 45);
  doc.rect(0, 0, pageWidth, 108, "F");
  doc.setFillColor(22, 163, 106);
  doc.rect(0, 104, pageWidth, 4, "F");

  const hasLogo = tryDrawDataLogo(doc, params.business?.logoUri, margin, 22, 54);
  const brandX = hasLogo ? margin + 66 : margin;

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(params.business?.name || "IBKHABUDGET", brandX, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(209, 250, 229);
  const contact = [params.business?.phone, params.business?.email].filter(Boolean).join(" • ");
  if (contact) doc.text(contact, brandX, 62);
  if (params.business?.address) doc.text(params.business.address.slice(0, 75), brandX, 78);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("PROFORMA INVOICE", pageWidth - margin, 42, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`#${params.quote.quoteNumber}`, pageWidth - margin, 60, { align: "right" });
  doc.text(`Valid Until: ${formatDateOnly(params.quote.validUntil)}`, pageWidth - margin, 76, {
    align: "right"
  });

  let y = 136;
  doc.setFillColor(244, 247, 245);
  doc.roundedRect(margin, y, contentWidth, 54, 8, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(24, 35, 29);
  doc.text(`Prepared For: ${params.quote.customerName}`, margin + 14, y + 20);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Prepared By: ${params.quote.createdBy} • Date: ${formatDateOnly(params.quote.createdAt)} • Status: ${params.quote.status}`,
    margin + 14,
    y + 38
  );
  y += 74;

  doc.setFillColor(18, 60, 45);
  doc.rect(margin, y, contentWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("ITEM", margin + 10, y + 15);
  doc.text("QTY", margin + contentWidth * 0.56, y + 15, { align: "right" });
  doc.text("UNIT PRICE", margin + contentWidth * 0.77, y + 15, { align: "right" });
  doc.text("TOTAL", pageWidth - margin - 10, y + 15, { align: "right" });
  y += 26;

  doc.setFont("helvetica", "normal");
  doc.setTextColor(24, 35, 29);
  const parsedItems = parseQuoteItems(params.quote.itemsSummaryJson);
  parsedItems.forEach((it) => {
    const unitPrice = it.unitSellingPriceMinor ?? it.unitPriceMinor;
    doc.text(it.productName.slice(0, 38), margin + 10, y + 14);
    doc.text(String(it.quantity), margin + contentWidth * 0.56, y + 14, { align: "right" });
    doc.text(formatMoney(unitPrice, currency), margin + contentWidth * 0.77, y + 14, {
      align: "right"
    });
    doc.text(formatMoney(it.lineTotalMinor, currency), pageWidth - margin - 10, y + 14, {
      align: "right"
    });
    doc.setDrawColor(231, 239, 234);
    doc.line(margin, y + 22, pageWidth - margin, y + 22);
    y += 24;
  });

  y += 14;
  const totals: Array<[string, string, boolean]> = [
    ["Subtotal", formatMoney(params.quote.subtotalMinor, currency), false],
    ...(params.quote.discountMinor > 0
      ? ([["Discount", `-${formatMoney(params.quote.discountMinor, currency)}`, false]] as Array<
          [string, string, boolean]
        >)
      : []),
    ...(params.quote.taxMinor > 0
      ? ([["Tax / VAT", formatMoney(params.quote.taxMinor, currency), false]] as Array<
          [string, string, boolean]
        >)
      : []),
    ["Quoted Total", formatMoney(params.quote.totalMinor, currency), true]
  ];
  totals.forEach(([label, val, bold]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 12 : 10);
    doc.setTextColor(bold ? 18 : 85, bold ? 60 : 102, bold ? 45 : 93);
    doc.text(label, pageWidth - margin - 160, y);
    doc.text(val, pageWidth - margin - 10, y, { align: "right" });
    y += bold ? 20 : 16;
  });

  y += 20;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.5);
  doc.setTextColor(85, 102, 93);
  doc.text(
    params.quote.notes
      ? `Note: ${params.quote.notes.slice(0, 90)}`
      : params.receiptFooter || "Quotation only — subject to stock availability.",
    pageWidth / 2,
    y,
    { align: "center" }
  );

  doc.save(`Proforma_${params.quote.quoteNumber}.pdf`);
}

export function buildWhatsAppQuoteUrl(params: {
  business: Business | null;
  quote: QuoteRecord;
  receiptFooter: string;
}): string {
  const cur = params.business?.currencyCode ?? "NGN";
  const parsedItems = parseQuoteItems(params.quote.itemsSummaryJson);
  const lines = [
    `*PROFORMA QUOTE — ${params.business?.name || "IBKHABUDGET"}*`,
    `Quote: *#${params.quote.quoteNumber}*`,
    `Customer: ${params.quote.customerName}`,
    `Valid Until: ${formatDateOnly(params.quote.validUntil)}`,
    `--------------------------------`,
    ...parsedItems.map(
      (i) => `${i.productName} x${i.quantity} = ${formatMoney(i.lineTotalMinor, cur)}`
    ),
    `--------------------------------`,
    `Quoted Total: *${formatMoney(params.quote.totalMinor, cur)}*`,
    params.quote.notes || params.receiptFooter || "Reply to confirm this order!"
  ];
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function exportCashShiftZReportPdf(params: {
  business: Business | null;
  branchName: string;
  shift: CashShift;
}): void {
  const s = params.shift;
  const cur = params.business?.currencyCode ?? "NGN";
  exportTablePdf({
    business: params.business,
    title: `Cash Shift Z-Report`,
    subtitle: `Branch: ${params.branchName} • Cashier: ${s.operatorName} • ${formatDateTime(s.openedAt)} → ${s.closedAt ? formatDateTime(s.closedAt) : "OPEN"}`,
    headers: ["Reconciliation Line", "Amount"],
    rows: [
      ["Opening Float", formatMoney(s.openingFloatMinor, cur)],
      ["Cash Sales Collected", formatMoney(s.cashSalesMinor, cur)],
      ["Bank Transfer Collected", formatMoney(s.transferTotalMinor, cur)],
      ["Card / Split Collected", formatMoney(s.cardTotalMinor, cur)],
      ["Expenses / Cash Paid Out", `-${formatMoney(s.cashExpensesMinor, cur)}`],
      ["Expected Drawer Cash", formatMoney(s.expectedCashMinor, cur)],
      ["Counted Physical Cash", formatMoney(s.countedCashMinor, cur)],
      ["Over / Short Variance", formatMoney(s.varianceMinor, cur)]
    ],
    summaryHighlights: [
      ["Expected Cash", formatMoney(s.expectedCashMinor, cur)],
      ["Counted Cash", formatMoney(s.countedCashMinor, cur)],
      ["Variance", formatMoney(s.varianceMinor, cur)],
      ["Status", s.status]
    ],
    rightAlignedColumns: [1]
  });
}
