// Profit on parts.
//   sales   what customers were billed for parts, after the discount on the part itself
//   discount  ₹ off the WHOLE bill (discount or coupon). Shown apart: it is not a loss on the parts
//   cost    what those very parts cost Repairo Moto (PartUse, average cost when they were taken)
//   profit  sales - cost. Counted on the bill date. Cancelled and draft bills never count.
// Parts typed by hand, not taken from the inventory, have no known cost. They are shown apart, not guessed.
import Order from '../Models/orderModel.js';
import ManualInvoice from '../Models/manualInvoiceModel.js';
import Part from '../Models/partModel.js';
import PartUse from '../Models/partUseModel.js';
import PartPurchase from '../Models/partPurchaseModel.js';
import StockMovement from '../Models/stockMovementModel.js';
import { effectiveUnitPrice, num, round2 } from '../Utils/itemPrice.js';
import { bucketKeyIST, bucketKeys, getGranularity, pctChange } from '../Utils/reportRange.js';
import { dateIn } from './revenueService.js';

const BILLED = ['Invoice Generated', 'Completed'];
const FIELDS = 'partsUsed serviceProvided total invoiceDate createdAt';

const lineValue = (l) => effectiveUnitPrice(l, { billed: true }) * (num(l.quantity) || 1);

/** One bill → its inventory parts with sale and cost, and the value of its hand-typed parts. */
const readBill = (bill, uses, { billed = true } = {}) => {
    const all = [...(bill.partsUsed || []), ...(bill.serviceProvided || [])].reduce((t, l) => t + lineValue(l), 0);
    const discount = billed && bill.total?.total != null ? Math.max(0, round2(all - num(bill.total.total))) : 0;
    const parts = new Map();
    let untracked = 0;
    for (const line of bill.partsUsed || []) {
        const sales = lineValue(line);
        const use = line.partId && uses.get(`${bill._id}:${line.partId}`);
        if (!use?.quantity) { untracked += sales; continue; }
        const row = parts.get(String(line.partId)) || { partId: String(line.partId), name: line.partName, quantity: use.quantity, sales: 0, cost: use.cost };
        row.sales += sales;
        parts.set(row.partId, row);
    }
    return { parts: [...parts.values()], untracked, discount };
};

const loadBills = async (start, end) => {
    const [orders, invoices] = await Promise.all([
        Order.find({ $and: [{ status: { $in: BILLED }, 'partsUsed.0': { $exists: true } }, dateIn(start, end, 'invoiceDate', 'createdAt')] })
            .select(`${FIELDS} orderId name paymentStatus`).lean(),
        ManualInvoice.find({ $and: [{ status: { $in: ['paid', 'unpaid'] }, 'partsUsed.0': { $exists: true } }, dateIn(start, end, 'invoiceDate', 'createdAt')] })
            .select(`${FIELDS} invoiceNumber customerDetails.name status`).lean(),
    ]);
    const bills = [
        ...orders.map((o) => ({ ...o, kind: 'order', ref: o.orderId, customer: o.name, paid: o.paymentStatus === 'paid' })),
        ...invoices.map((m) => ({ ...m, kind: 'invoice', ref: m.invoiceNumber, customer: m.customerDetails?.name, paid: m.status === 'paid' })),
    ];
    const uses = await PartUse.find({ sourceId: { $in: bills.map((b) => b._id) } }).lean();
    const byKey = new Map(uses.map((u) => [`${u.sourceId}:${u.partId}`, u]));
    return bills
        .map((b) => ({ kind: b.kind, id: b._id, ref: b.ref, customer: b.customer || '', paid: b.paid, at: b.invoiceDate || b.createdAt, ...readBill(b, byKey) }))
        .sort((a, b) => b.at - a.at);
};

const sumOf = (rows) => {
    const sales = round2(rows.reduce((t, r) => t + r.sales, 0));
    const cost = round2(rows.reduce((t, r) => t + r.cost, 0));
    return { sales, cost, profit: round2(sales - cost) };
};

export const stockSummary = async () => {
    const [s] = await Part.aggregate([
        { $match: { isActive: true } },
        {
            $group: {
                _id: null, items: { $sum: 1 }, units: { $sum: '$quantity' },
                value: { $sum: '$stockValue' }, sellValue: { $sum: { $multiply: ['$quantity', '$sellPrice'] } },
                out: { $sum: { $cond: [{ $eq: ['$quantity', 0] }, 1, 0] } },
                low: { $sum: { $cond: [{ $and: [{ $gt: ['$minStock', 0] }, { $lte: ['$quantity', '$minStock'] }] }, 1, 0] } },
            },
        },
    ]);
    const { items = 0, units = 0, value = 0, sellValue = 0, out = 0, low = 0 } = s || {};
    return { items, units: round2(units), value: round2(value), sellValue: round2(sellValue), out, low };
};

export const getPartsReport = async ({ start, end, prevStart, prevEnd }, group) => {
    const [bills, before, purchases, unpaid, moved, stock] = await Promise.all([
        loadBills(start, end),
        loadBills(prevStart, prevEnd),
        PartPurchase.find({ status: 'received', purchaseDate: { $gte: start, $lt: end } }).select('vendorName total mrpTotal').lean(),
        PartPurchase.aggregate([{ $match: { status: 'received', vendorPaid: false } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
        StockMovement.aggregate([
            { $match: { type: { $in: ['correction', 'written_off'] }, createdAt: { $gte: start, $lt: end } } },
            { $group: { _id: '$type', cost: { $sum: '$cost' } } },
        ]),
        stockSummary(),
    ]);
    const movedCost = (type) => round2(moved.find((m) => m._id === type)?.cost || 0);
    const lines = bills.flatMap((b) => b.parts.map((p) => ({ ...p, at: b.at })));
    const total = sumOf(lines);
    const previous = sumOf(before.flatMap((b) => b.parts));

    const byPart = new Map();
    for (const l of lines) {
        const row = byPart.get(l.partId) || { partId: l.partId, name: l.name, quantity: 0, sales: 0, cost: 0 };
        row.quantity += l.quantity; row.sales += l.sales; row.cost += l.cost;
        byPart.set(l.partId, row);
    }
    const byVendor = new Map();
    for (const p of purchases) {
        const row = byVendor.get(p.vendorName) || { name: p.vendorName, purchases: 0, total: 0, saved: 0 };
        row.purchases += 1; row.total += p.total; row.saved += p.mrpTotal - p.total;
        byVendor.set(p.vendorName, row);
    }
    const granularity = getGranularity(start, end, group);
    const buckets = new Map(bucketKeys(start, end, granularity).map((k) => [k, []]));
    for (const l of lines) buckets.get(bucketKeyIST(l.at, granularity))?.push(l);
    const money = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, round2(r[k])])) }));

    return {
        ...total,
        margin: total.sales ? Math.round((total.profit / total.sales) * 1000) / 10 : 0,
        change: pctChange(total.profit, previous.profit),
        discount: round2(bills.filter((b) => b.parts.length).reduce((t, b) => t + b.discount, 0)),   // whole-bill discounts on the bills above
        unpaidSales: sumOf(bills.filter((b) => !b.paid).flatMap((b) => b.parts)).sales,
        untracked: { sales: round2(bills.reduce((t, b) => t + b.untracked, 0)), bills: bills.filter((b) => b.untracked > 0).length },
        granularity,
        points: [...buckets].map(([key, rows]) => ({ key, ...sumOf(rows) })),
        parts: [...byPart.values()].map((r) => ({ ...r, quantity: round2(r.quantity), ...sumOf([r]) })).sort((a, b) => b.profit - a.profit),
        bills: bills.filter((b) => b.parts.length).slice(0, 100)
            .map(({ kind, id, ref, customer, paid, at, parts, discount }) => ({ kind, id, ref, customer, paid, at, discount, parts: parts.map((p) => p.name), ...sumOf(parts) })),
        purchases: {
            count: purchases.length,
            total: round2(purchases.reduce((t, p) => t + p.total, 0)),
            saved: round2(purchases.reduce((t, p) => t + p.mrpTotal - p.total, 0)),
            unpaid: round2(unpaid[0]?.total || 0),   // owed to vendors now, whatever the period
            vendors: money([...byVendor.values()].sort((a, b) => b.total - a.total), 'total', 'saved'),
        },
        corrections: movedCost('correction'),   // negative = parts lost or damaged
        writtenOff: Math.abs(movedCost('written_off')),   // stock of parts that were deleted
        stock,
    };
};

/** Parts money of one order, for the order page. */
export const orderPartsMoney = async (order) => {
    const uses = await PartUse.find({ sourceId: order._id }).lean();
    const billed = BILLED.includes(order.status);
    const { parts, untracked, discount } = readBill(order, new Map(uses.map((u) => [`${u.sourceId}:${u.partId}`, u])), { billed });
    return { ...sumOf(parts), untracked: round2(untracked), discount, final: billed };
};
