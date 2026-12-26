// The only place that changes stock.
//
// An order's (or manual invoice's) parts list says what the customer pays for. A line with a `partId` comes
// from the inventory. setUsage() compares that list with what was already taken for it (PartUse) and moves
// only the difference. So a part that was bought but not used simply stays in stock, removing a line puts the
// part back, and saving the same list twice changes nothing.
//
// Cost is the average cost of the stock at the moment a part is taken.
// The database has no multi-document transactions here, so every step is one conditional update that repeats
// when somebody else changed the part first, and a failed step undoes the ones before it.
import mongoose from 'mongoose';
import Part from '../Models/partModel.js';
import PartUse from '../Models/partUseModel.js';
import StockMovement from '../Models/stockMovementModel.js';
import { num, round2 } from '../Utils/itemPrice.js';

/** A problem the person can solve; its message is shown as it is. */
export class StockError extends Error {
    constructor(message, status = 409) { super(message); this.status = status; this.isStockError = true; }
}

export const round3 = (n) => Math.round((num(n) + Number.EPSILON) * 1000) / 1000;   // quantities (litres can be 0.5)
const RETRIES = 25;

/** Change one part. `next(part)` returns the fields to set, or throws. Resolves to { before, after }. */
const changePart = async (partId, next) => {
    for (let i = 0; i < RETRIES; i += 1) {
        const before = await Part.findById(partId).lean();
        if (!before) throw new StockError('This part is not in the inventory any more.', 404);
        const set = next(before);
        const done = await Part.updateOne({ _id: partId, quantity: before.quantity, stockValue: before.stockValue }, { $set: set });
        if (done.matchedCount) return { before, after: { ...before, ...set } };
    }
    throw new StockError('This part is being changed by someone else. Please try again.');
};

const putIn = (partId, quantity, cost, extra = {}) => changePart(partId, (p) => ({
    ...extra, quantity: round3(p.quantity + quantity), stockValue: round2(p.stockValue + cost),
}));

/** Takes parts out at average cost, or at `exactCost` when a purchase is cancelled. */
const takeOut = (partId, quantity, exactCost) => changePart(partId, (p) => {
    if (p.quantity < quantity) {
        throw new StockError(p.quantity
            ? `Only ${p.quantity} ${p.unit} of "${p.name}" in stock, ${quantity} needed. Record the purchase first.`
            : `"${p.name}" is out of stock. Record the purchase first.`);
    }
    const left = round3(p.quantity - quantity);
    const cost = exactCost ?? (p.stockValue * quantity) / p.quantity;
    return { quantity: left, stockValue: left ? Math.max(0, round2(p.stockValue - cost)) : 0 };
});

const movement = ({ before, after }, type, { ref, note, actor } = {}) => ({
    _id: new mongoose.Types.ObjectId(),
    partId: before._id, partName: before.name, type,
    quantity: round3(after.quantity - before.quantity),
    cost: round2(after.stockValue - before.stockValue),
    balance: after.quantity,
    ref, note: note || '',
    by: actor ? { id: actor.userId, name: actor.name } : undefined,
});

/**
 * Runs steps in order. Each step does its work and returns its own undo function. When one fails, the ones
 * before it are undone. Resolves to a function that undoes everything.
 */
const runSteps = async (steps) => {
    const undos = [];
    const undoAll = async () => {
        for (const undo of undos.splice(0).reverse()) {
            await undo().catch((e) => console.error('[stock] undo failed, please check the stock:', e.message));
        }
    };
    try {
        for (const step of steps) undos.push(await step());
        return undoAll;
    } catch (error) {
        await undoAll();
        throw error;
    }
};

const record = (rows) => async () => {
    const list = rows();
    if (list.length) await StockMovement.insertMany(list);
    return () => StockMovement.deleteMany({ _id: { $in: list.map((m) => m._id) } });
};

// ── Parts used on an order or manual invoice ─────────────────────────────────

const changeUse = async (source, partId, from, delta, cost) => {
    const filter = { sourceId: source.id, partId, quantity: from };
    try {
        const done = await PartUse.updateOne(filter,
            { $set: { quantity: round3(from + delta) }, $inc: { cost: round2(cost) }, $setOnInsert: { kind: source.kind } },
            { upsert: from === 0 });
        if (done.matchedCount || done.upsertedCount) return;
    } catch (error) {
        if (error.code !== 11000) throw error;   // 11000: another request made the record first
    }
    throw new StockError('The parts were changed by someone else at the same time. Please refresh and try again.');
};

/**
 * Make the stock match the parts list of `source` = { kind: 'order' | 'invoice', id, label }.
 * Pass [] to put everything back. Resolves to a function that undoes the change.
 */
export const setUsage = async (source, lines, actor, note) => {
    const want = new Map();
    for (const l of lines || []) {
        if (l.partId) want.set(String(l.partId), round3((want.get(String(l.partId)) || 0) + num(l.quantity)));
    }
    const uses = await PartUse.find({ sourceId: source.id }).lean();
    const have = new Map(uses.map((u) => [String(u.partId), u]));
    const changes = [...new Set([...want.keys(), ...have.keys()])]
        .map((partId) => ({ partId, from: have.get(partId)?.quantity || 0, use: have.get(partId), to: want.get(partId) || 0 }))
        .map((c) => ({ ...c, delta: round3(c.to - c.from) }))
        .filter((c) => c.delta)
        .sort((a, b) => b.delta - a.delta);   // take first: that is the step that can fail

    const ref = { kind: source.kind, id: source.id, label: source.label };
    const rows = [];
    return runSteps([
        ...changes.map(({ partId, from, to, use, delta }) => async () => {
            if (delta > 0) {
                const moved = await takeOut(partId, delta);
                const cost = round2(moved.before.stockValue - moved.after.stockValue);
                try { await changeUse(source, partId, from, delta, cost); }
                catch (error) { await putIn(partId, delta, cost); throw error; }
                rows.push(movement(moved, 'used', { ref, note, actor }));
                return async () => { await changeUse(source, partId, to, -delta, -cost); await putIn(partId, delta, cost); };
            }
            const back = -delta;
            const cost = to ? round2((use.cost * back) / from) : use.cost;
            await changeUse(source, partId, from, delta, -cost);
            const moved = await putIn(partId, back, cost);
            rows.push(movement(moved, 'returned', { ref, note, actor }));
            return async () => { await takeOut(partId, back, cost); await changeUse(source, partId, to, back, cost); };
        }),
        record(() => rows),
    ]);
};

/** Throws when there is not enough stock for this list. For work that must not start and then stop halfway. */
export const checkUsage = async (source, lines) => {
    const linked = (lines || []).filter((l) => l.partId);
    if (!linked.length) return;
    const ids = linked.map((l) => l.partId);
    const [parts, uses] = await Promise.all([
        Part.find({ _id: { $in: ids } }).lean(), PartUse.find({ sourceId: source.id, partId: { $in: ids } }).lean(),
    ]);
    for (const p of parts) {
        const sum = (list) => list.filter((x) => String(x.partId) === String(p._id)).reduce((t, x) => t + num(x.quantity), 0);
        const short = round3(sum(linked) - sum(uses) - p.quantity);
        if (short > 0) throw new StockError(`Not enough "${p.name}" in stock: ${short} ${p.unit} more needed. Record the purchase first.`);
    }
};

/** Move the stock, then save the order or invoice. When the save fails, the stock goes back. */
export const saveWithStock = async (source, lines, actor, save) => {
    const undo = await setUsage(source, lines, actor);
    try { return await save(); } catch (error) { await undo(); throw error; }
};

export const orderSource = (order) => ({ kind: 'order', id: order._id, label: order.orderId });
export const invoiceSource = (invoice) => ({ kind: 'invoice', id: invoice._id, label: invoice.invoiceNumber });

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/**
 * Sets a checked `partId` on lines sent by a client.
 *   partId: '<id>'      taken from the inventory
 *   partId: null        not from the inventory
 *   partId left out     older app version: a line that keeps its name keeps its link
 */
export const linkLines = async (lines, sent, current = []) => {
    const ids = lines.map((line, i) => {
        const raw = sent[i]?.partId;
        if (raw === undefined) return current.find((c) => c.partId && sameName(c.partName, line.partName))?.partId;
        return raw ? String(raw?._id || raw) : undefined;
    });
    const used = [...new Set(ids.filter(Boolean).map(String))];
    const parts = used.every((id) => mongoose.isValidObjectId(id)) ? await Part.find({ _id: { $in: used } }).select('sellPrice').lean() : [];
    if (parts.length !== used.length) {
        throw new StockError('A chosen part is not in the inventory any more. Remove it and choose it again.', 400);
    }
    const priceOf = new Map(parts.map((p) => [String(p._id), p.sellPrice]));
    return lines.map((line, i) => {
        const partId = ids[i] || undefined;
        const noPrice = partId && !num(line.price) && (sent[i]?.price == null || sent[i].price === '');
        // chosen without a price (the mechanic's list has no price field): the selling price from the inventory
        const price = noPrice ? priceOf.get(String(partId)) : null;
        return { ...line, ...(price != null && { price, effectivePrice: price }), partId };
    });
};

/** After an order's status changed: a cancelled order gives its parts back, a re-opened one takes them again. */
export const onOrderStatusChanged = async (order) => {
    if (order.status === 'Cancelled') { await setUsage(orderSource(order), [], null, 'Order cancelled'); return; }
    if (!order.partsUsed?.some((p) => p.partId)) return;
    try {
        await setUsage(orderSource(order), order.partsUsed, null);
    } catch (error) {
        if (!error.isStockError) throw error;
        // Re-opened, but the parts were used elsewhere meanwhile: keep the lines, without a stock link.
        await setUsage(orderSource(order), [], null);
        await order.constructor.updateOne({ _id: order._id }, { $unset: { 'partsUsed.$[].partId': 1 } });
    }
};

// ── Purchases and corrections ────────────────────────────────────────────────

/** Purchase lines [{ partId, quantity, mrp, cost }] go into stock. Resolves to an undo function. */
export const receivePurchase = (purchase, actor) => {
    const ref = { kind: 'purchase', id: purchase._id, label: purchase.number };
    const rows = [];
    return runSteps([
        ...purchase.lines.map((l) => async () => {
            const cost = round2(l.cost * l.quantity);
            const moved = await putIn(l.partId, l.quantity, cost, { lastCost: l.cost, isActive: true, ...(l.mrp > 0 && { sellPrice: l.mrp }) });
            rows.push(movement(moved, 'purchase', { ref, actor, note: purchase.vendorName }));
            return () => takeOut(l.partId, l.quantity, cost);
        }),
        record(() => rows),
    ]);
};

/** Take a wrongly entered purchase out again. Fails when its parts were already used. */
export const reversePurchase = (purchase, actor) => {
    const ref = { kind: 'purchase', id: purchase._id, label: purchase.number };
    const rows = [];
    return runSteps([
        ...purchase.lines.map((l) => async () => {
            const cost = round2(l.cost * l.quantity);
            const moved = await takeOut(l.partId, l.quantity, cost).catch((error) => {
                throw error.isStockError
                    ? new StockError(`"${l.name}" from this purchase is already used. Take it off the order or bill first, then cancel the purchase.`)
                    : error;
            });
            rows.push(movement(moved, 'purchase_cancelled', { ref, actor }));
            return () => putIn(l.partId, l.quantity, round2(moved.before.stockValue - moved.after.stockValue));
        }),
        record(() => rows),
    ]);
};

/**
 * Set the stock to what was counted on the shelf. Missing parts leave at average cost (a loss in the report);
 * extra ones come in at average cost, or at `unitCost` (first stock of a new part).
 */
export const setCount = async (partId, counted, { actor, note, type = 'correction', unitCost } = {}) => {
    const moved = await changePart(partId, (p) => {
        const quantity = round3(counted);
        const each = unitCost ?? (p.quantity ? p.stockValue / p.quantity : p.lastCost);
        return {
            quantity,
            stockValue: quantity ? round2(p.stockValue + (quantity - p.quantity) * each) : 0,
            ...(unitCost !== undefined && { lastCost: unitCost }),
        };
    });
    if (moved.after.quantity !== moved.before.quantity) await StockMovement.create(movement(moved, type, { actor, note }));
    return moved.after;
};
