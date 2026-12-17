"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseQuoteItems = parseQuoteItems;
function parseQuoteItems(itemsSummaryJson) {
    if (!itemsSummaryJson)
        return [];
    try {
        const raw = JSON.parse(itemsSummaryJson);
        if (!Array.isArray(raw))
            return [];
        return raw
            .filter((it) => typeof it === "object" && it !== null)
            .map((it) => {
            const qty = Number(it.quantity ?? 0);
            const unitPrice = Number(it.unitSellingPriceMinor ?? it.unitPriceMinor ?? 0);
            const lineTotal = Number(it.lineTotalMinor ?? Math.round(qty * unitPrice));
            return {
                productId: String(it.productId ?? ""),
                productName: String(it.productName ?? "Item"),
                quantity: Number.isFinite(qty) ? qty : 0,
                unitPriceMinor: Number.isFinite(unitPrice) ? Math.round(unitPrice) : 0,
                unitSellingPriceMinor: Number.isFinite(unitPrice) ? Math.round(unitPrice) : 0,
                lineTotalMinor: Number.isFinite(lineTotal) ? Math.round(lineTotal) : 0
            };
        });
    }
    catch {
        return [];
    }
}
