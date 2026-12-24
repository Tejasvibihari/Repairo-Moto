// The one meaning of a line discount, used by orders, vendor prices, bills and invoices:
//   discountType 'Percentage' → discountPrice is a percent (10 = 10% off)
//   discountType 'Flat'       → discountPrice is ₹ off the WHOLE line (all units together)
//   effectivePrice            → the final price of ONE unit. Everything that prints a price reads this.
export const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const round2 = (n) => Math.round((num(n) + Number.EPSILON) * 100) / 100;

/** Prices include GST, so the tax is taken out of the final total (after every discount and coupon): ₹400 at 18% = ₹338.98 + ₹61.02. */
export const gstInside = (total, sgstRate, cgstRate) => {
    const [s, c] = [sgstRate, cgstRate].map((r) => Math.max(0, num(r)));
    const base = Math.max(0, num(total)) / (1 + (s + c) / 100);
    return { sgstRate: s, cgstRate: c, sgst: round2(base * s / 100), cgst: round2(base * c / 100), baseAmount: round2(base) };
};

// Spellings used by clients. The website's lower-case ones are PER UNIT; they are converted to the two above.
const WEB_PERCENT = ['percent', 'percentage'];
const PER_UNIT = ['flat', 'amount'];
const qtyOf = (item) => Math.max(1, num(item.quantity) || 1);
const clamp = (n, max) => Math.min(Math.max(0, n), max);

/**
 * Clean discount fields to store on a line.
 * amountOnly: the staff app's bill screen sends ₹ off the line even when it says "Percentage".
 */
export const lineDiscount = (item, { amountOnly = false } = {}) => {
    const price = Math.max(0, num(item.price));
    const qty = qtyOf(item);
    const raw = Math.max(0, num(item.discountPrice));
    if (!raw) return { discountPrice: 0, discountType: undefined, effectivePrice: price };
    if (WEB_PERCENT.includes(item.discountType) || (!amountOnly && item.discountType === 'Percentage')) {
        const pct = clamp(raw, 100);
        return { discountPrice: pct, discountType: 'Percentage', effectivePrice: round2(price * (1 - pct / 100)) };
    }
    const off = clamp(PER_UNIT.includes(item.discountType) ? raw * qty : raw, price * qty);
    return { discountPrice: round2(off), discountType: 'Flat', effectivePrice: round2(price - off / qty) };
};

/**
 * Final unit price of a stored line, also for lines saved before effectivePrice existed.
 * billed: the line comes from a finished bill, where old versions stored ₹ off even when the type said "Percentage".
 */
export const effectiveUnitPrice = (item, { billed = false } = {}) => {
    const price = num(item.price);
    const off = num(item.discountPrice);
    if (!off) return num(item.effectivePrice) || price;
    // Old invoices saved the discount itself as the final price.
    if (num(item.effectivePrice) && num(item.effectivePrice) !== off) return num(item.effectivePrice);
    return lineDiscount(item, { amountOnly: billed }).effectivePrice;
};

/** Invoice as sent to a client: every line carries the right final price, also on old invoices. */
export const withLinePrices = (invoice) => {
    if (!invoice) return invoice;
    const fix = (items) => (items || []).map((i) => ({ ...i, effectivePrice: effectiveUnitPrice(i, { billed: true }) }));
    return { ...invoice, partsUsed: fix(invoice.partsUsed), serviceProvided: fix(invoice.serviceProvided) };
};

const BILLED = ['Invoice Generated', 'Completed'];
/** Invoice lines made from an order. */
export const invoiceLines = (order) => {
    const billed = BILLED.includes(order.status);
    const line = (i) => ({
        quantity: i.quantity,
        price: i.price,
        discountPrice: i.discountPrice ?? 0,
        discountType: i.discountType ?? '',
        effectivePrice: effectiveUnitPrice(i, { billed }),
    });
    return {
        partsUsed: (order.partsUsed || []).map((p) => ({ partName: p.partName, ...line(p) })),
        serviceProvided: (order.serviceProvided || []).map((s) => ({ serviceName: s.serviceName, ...line(s) })),
    };
};
