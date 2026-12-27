import Order from '../Models/orderModel.js';
import ManualInvoice from '../Models/manualInvoiceModel.js';
import { effectiveUnitPrice } from '../Utils/itemPrice.js';
import { bucketKeyIST } from '../Utils/reportRange.js';

// ─────────────────────────────────────────────────────────────────────────────
// The one place that decides what counts as revenue.
//
//   received  money actually taken, on the day it was PAID
//   billed    value of the bills made, on the INVOICE date
//   due       what is still unpaid on those bills
//
// Bookings (app, website, or entered by staff) live in Order, hand-made bills in ManualInvoice.
// The Invoice collection is only the printed copy of a paid Order, so it is never added here:
// that would count the same money twice. Cancelled and draft bills never count.
// ─────────────────────────────────────────────────────────────────────────────

const num = (v) => Number(v) || 0;
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Date range on the first of `fields` that has a value (older records miss some dates).
export const dateIn = (start, end, ...fields) => ({
    $or: fields.map((field, i) => ({
        ...Object.fromEntries(fields.slice(0, i).map((f) => [f, null])),
        [field]: { $gte: start, $lt: end },
    })),
});

const ORDER_FIELDS = 'orderId name city userId channel paymentStatus paymentMethod amountPaid total paymentDate invoiceDate createdAt assignedMechanics serviceProvided partsUsed';
const MANUAL_FIELDS = 'invoiceNumber customerDetails channel status paymentDetails total invoiceDate createdAt mechanic mechanics serviceProvided partsUsed';

const orderPayable = (o) => (o.paymentMethod === 'referral' ? 0 : num(o.total?.finalPayable) || num(o.total?.total));
const orderReceived = (o) => num(o.amountPaid) || (o.paymentStatus === 'paid' ? orderPayable(o) : 0);
const manualPayable = (m) => num(m.total?.finalPayable) || num(m.total?.total);
const manualReceived = (m) => num(m.paymentDetails?.amountPaid) || (m.status === 'paid' ? manualPayable(m) : 0);

const WHERE = {
    customer_app: 'Customer app',
    customer_web: 'Website booking',
    staff_app: 'Booked by staff, app',
    staff_web: 'Booked by staff, website',
};
// Paid in full: what is missing compared with the bill lines is a discount, not money still to come.
const orderSettled = (o) => o.paymentStatus === 'paid';
const manualSettled = (m) => m.status === 'paid';
const orderPlace = (o) => WHERE[o.channel] || (o.userId ? 'Customer booking, older' : 'Booked by staff, older');
const manualPlace = (m) => ({ staff_app: 'Manual invoice, app', staff_web: 'Manual invoice, website' }[m.channel] || 'Manual invoice, older');

const names = (list) => (list || []).map((n) => String(n || '').trim()).filter(Boolean);
const lines = (doc) => [
    ...(doc.serviceProvided || []).map((s) => ({ name: s.serviceName, ...s })),
    ...(doc.partsUsed || []).map((p) => ({ ...p, name: 'Parts' })),
].map((l) => {
    const unit = effectiveUnitPrice(l, { billed: true });
    return { name: String(l.name || '').replace(/\s+/g, ' ').trim() || 'Other', value: unit * (num(l.quantity) || 1) };
});

const fromOrder = (o) => ({
    kind: 'orders', id: o._id, ref: o.orderId, customer: o.name, city: o.city,
    at: o.paymentDate || o.invoiceDate || o.createdAt, amount: orderReceived(o),
    method: o.paymentMethod, mechanics: names(o.assignedMechanics), place: orderPlace(o), lines: lines(o), settled: orderSettled(o),
});
const fromManual = (m) => ({
    kind: 'manual', id: m._id, ref: m.invoiceNumber, customer: m.customerDetails?.name, city: m.customerDetails?.city,
    at: m.paymentDetails?.paymentDate || m.invoiceDate || m.createdAt, amount: manualReceived(m),
    method: m.paymentDetails?.method, mechanics: names(m.mechanics?.length ? m.mechanics.map((x) => x.name) : [m.mechanic?.name]), place: manualPlace(m), lines: lines(m), settled: manualSettled(m),
});

/**
 * Payments received in [start, end), newest first.
 * `orders` / `manual` are extra Mongo filters; pass null to leave that kind out.
 */
export const getReceipts = async ({ start, end, orders = {}, manual = {} }) => {
    const [o, m] = await Promise.all([
        orders && Order.find({
            $and: [orders, { status: { $ne: 'Cancelled' } }, { $or: [{ amountPaid: { $gt: 0 } }, { paymentStatus: 'paid' }] },
                dateIn(start, end, 'paymentDate', 'invoiceDate', 'createdAt')],
        }).select(ORDER_FIELDS).lean(),
        manual && ManualInvoice.find({
            $and: [manual, { $or: [{ status: 'paid' }, { status: 'unpaid', 'paymentDetails.amountPaid': { $gt: 0 } }] },
                dateIn(start, end, 'paymentDetails.paymentDate', 'invoiceDate', 'createdAt')],
        }).select(MANUAL_FIELDS).lean(),
    ]);
    return [...(o || []).map(fromOrder), ...(m || []).map(fromManual)]
        .filter((r) => r.amount > 0)
        .sort((a, b) => b.at - a.at);
};

/** Bills made in [start, end): value, how much is still due, and how many. */
export const getBills = async ({ start, end, orders = {}, manual = {} }) => {
    const [o, m] = await Promise.all([
        orders && Order.find({
            $and: [orders, { status: { $ne: 'Cancelled' }, 'total.total': { $gt: 0 } }, dateIn(start, end, 'invoiceDate', 'createdAt')],
        }).select('paymentStatus paymentMethod amountPaid total').lean(),
        manual && ManualInvoice.find({
            $and: [manual, { status: { $in: ['paid', 'unpaid'] } }, dateIn(start, end, 'invoiceDate', 'createdAt')],
        }).select('status paymentDetails total').lean(),
    ]);
    const sum = (docs, payable, received, settled) => docs.reduce((t, d) => {
        const due = settled(d) ? 0 : Math.max(0, payable(d) - received(d));
        return { billed: t.billed + payable(d), due: t.due + due, count: t.count + 1, dueCount: t.dueCount + (due > 0 ? 1 : 0) };
    }, { billed: 0, due: 0, count: 0, dueCount: 0 });
    return {
        orders: sum(o || [], orderPayable, orderReceived, (d) => d.paymentStatus === 'paid'),
        manual: sum(m || [], manualPayable, manualReceived, (d) => d.status === 'paid'),
    };
};

export const totals = (receipts) => {
    const t = { total: 0, orders: 0, manual: 0, ordersCount: 0, manualCount: 0 };
    for (const r of receipts) { t.total += r.amount; t[r.kind] += r.amount; t[`${r.kind}Count`] += 1; }
    return { ...t, total: round2(t.total), orders: round2(t.orders), manual: round2(t.manual) };
};

/** Money per time bucket. `keys` comes from bucketKeys(), so empty days stay in the chart. */
export const receiptsByBucket = (receipts, keys, granularity) => {
    const map = new Map(keys.map((key) => [key, []]));
    for (const r of receipts) map.get(bucketKeyIST(r.at, granularity))?.push(r);
    return [...map].map(([key, list]) => ({ key, ...totals(list) }));
};

const METHOD = { razorpay: 'Online (Razorpay)', upi: 'UPI', card: 'Card', bank_transfer: 'Bank transfer', referral: 'Referral wallet', cash: 'Cash' };
const title = (s) => { const t = String(s).toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

/** The same money split five ways. Every list adds up to the total received; `service` does so together with `discount`. */
export const breakdowns = (receipts) => {
    const group = (parts) => {
        const map = new Map();
        for (const r of receipts) {
            for (const { name, share } of parts(r)) {
                const key = name.toLowerCase();
                const row = map.get(key) || { name, orders: 0, manual: 0, ordersCount: 0, manualCount: 0 };
                row[r.kind] += r.amount * share;
                row[`${r.kind}Count`] += 1;
                map.set(key, row);
            }
        }
        return [...map.values()]
            .map((r) => ({ ...r, orders: round2(r.orders), manual: round2(r.manual) }))
            .sort((a, b) => (b.orders + b.manual) - (a.orders + a.manual));
    };
    const one = (name) => [{ name, share: 1 }];
    const sumLines = (r) => r.lines.reduce((t, l) => t + l.value, 0);
    // Discount, coupon and wallet on bills paid in full
    const off = (r) => (r.settled ? Math.max(0, sumLines(r) - r.amount) : 0);
    const discount = { orders: 0, manual: 0 };
    for (const r of receipts) discount[r.kind] += off(r);
    return {
        discount: { orders: round2(discount.orders), manual: round2(discount.manual) },
        // Lines count at their price on the bill, and the discount is shown apart. A part payment (or tax that
        // old bills added on top) is shared over the lines by value.
        service: group((r) => {
            const sum = sumLines(r);
            const full = off(r) > 0 ? r.amount : sum;
            if (!sum) return one('Not recorded');
            const byName = new Map();
            for (const l of r.lines) { const n = title(l.name); byName.set(n, (byName.get(n) || 0) + l.value / full); }
            return [...byName].map(([name, share]) => ({ name, share }));
        }),
        // Two mechanics on one job share it equally.
        mechanic: group((r) => (r.mechanics.length ? r.mechanics.map((name) => ({ name, share: 1 / r.mechanics.length })) : one('No mechanic'))),
        city: group((r) => one(r.city ? title(r.city) : 'Not recorded')),
        method: group((r) => one(METHOD[r.method] || 'Not recorded')),
        place: group((r) => one(r.place)),
    };
};

export const publicReceipt = ({ kind, id, ref, customer, at, amount, method, place }) => ({
    kind, id, ref, customer: customer || '', at, amount: round2(amount), method: METHOD[method] || 'Not recorded', place,
});
