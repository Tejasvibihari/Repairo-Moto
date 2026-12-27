// Parts inventory: what Repairo Moto has, what it bought and from whom, and the profit on parts.
// All stock changes go through services/stockService.js.
import mongoose from 'mongoose';
import Part from '../Models/partModel.js';
import PartUse from '../Models/partUseModel.js';
import PartPurchase from '../Models/partPurchaseModel.js';
import StockMovement from '../Models/stockMovementModel.js';
import Order from '../Models/orderModel.js';
import Vendor from '../Models/vendorModel.js';
import VendorOrder from '../Models/vendorOrderModel.js';
import { can } from '../services/roleService.js';
import { actorFromReq } from '../services/notificationService.js';
import { correctPurchaseCost, orderSource, receivePurchase, returnToVendor, reversePurchase, round3, saveWithStock, setCount, writeOff } from '../services/stockService.js';
import { getPartsReport, orderPartsMoney, stockSummary } from '../services/partsReportService.js';
import { effectiveUnitPrice, lineDiscount, num, round2 } from '../Utils/itemPrice.js';
import { nextNumber } from '../Utils/serialNumber.js';
import { PERIODS, resolveRange } from '../Utils/reportRange.js';
import { istNow } from '../Utils/bookingSlots.js';

const BILLED = ['Invoice Generated', 'Completed'];
const NAME = { locale: 'en', strength: 2 };   // names ignore upper and lower case

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const handle = (fn) => async (req, res) => {
    try { await fn(req, res); } catch (error) {
        if (error.isStockError) return fail(res, error.status, error.message);
        if (error.code === 11000 && error.keyPattern?.name) return fail(res, 409, 'A part with this name is already in the inventory.');
        if (error.name === 'ValidationError') return fail(res, 400, Object.values(error.errors)[0].message);
        console.error('[inventory]', req.method, req.path, error);
        return fail(res, 500, 'Something went wrong. Please try again.');
    }
};
const validId = (id) => mongoose.isValidObjectId(id);
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const escape = (s) => String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const like = (s) => new RegExp(escape(s), 'i');
const exactly = (s) => new RegExp(`^${escape(s)}$`, 'i');
const seesCost = (user) => can(user, 'inventory.manage') || can(user, 'inventory.profit');
const vendorNameOf = (v) => v.businessName?.trim() || [v.firstName, v.lastName].filter(Boolean).join(' ').trim() || v.email;
/** A unit is a word. A number typed there ("5") made 2 in stock read as "2 5". */
const unitOf = (v) => { const u = text(v, 20); return !u || /^[\d.,\s]+$/.test(u) ? 'pcs' : u; };
/** Totals of a purchase, without what went back to the vendor. */
const purchaseTotals = (lines) => {
    const sum = (key) => round2(lines.reduce((t, l) => t + l[key] * (l.quantity - num(l.returned)), 0));
    return { total: sum('cost'), mrpTotal: sum('mrp') };
};
/** A number from a form: undefined when left out, null when it is not a number from 0 up. */
const amount = (v, max = 10000000) => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};

const fitsBike = (part, brand, model) => !part.fits?.length
    || part.fits.some((f) => exactly(f.brand).test(brand || '') && (!f.model || !model || exactly(f.model).test(model)));

/** What a person may see of a part. Purchase prices only with the permission. */
const shape = (part, user) => {
    const { stockValue, lastCost, vendorRates, __v, ...open } = part;
    open.unit = unitOf(open.unit);
    if (!seesCost(user)) return open;
    return { ...open, stockValue, lastCost, vendorRates, avgCost: part.quantity ? round2(stockValue / part.quantity) : lastCost };
};

// ── Parts ────────────────────────────────────────────────────────────────────

const readPart = (body) => {
    const data = {};
    if (body.name !== undefined) data.name = text(body.name, 120).replace(/\s+/g, ' ');
    if (data.name !== undefined && data.name.length < 2) return { error: 'Enter the name of the part.' };
    for (const [key, max] of [['partNumber', 60], ['category', 60], ['location', 60]]) if (body[key] !== undefined) data[key] = text(body[key], max);
    if (body.unit !== undefined) data.unit = unitOf(body.unit);
    for (const [key, label] of [['sellPrice', 'selling price'], ['minStock', 'low stock level']]) {
        const n = amount(body[key]);
        if (n === null) return { error: `Enter a valid ${label}.` };
        if (n !== undefined) data[key] = n;
    }
    if (Array.isArray(body.fits)) {
        data.fits = body.fits.slice(0, 100).map((f) => ({ brand: text(f?.brand, 60), model: text(f?.model, 60) })).filter((f) => f.brand);
    }
    if (Array.isArray(body.vendorRates)) {
        const rates = body.vendorRates.map((r) => ({ vendorId: r?.vendorId, price: amount(r?.price) }));
        if (rates.some((r) => !validId(r.vendorId) || r.price == null)) return { error: 'Enter a vendor and a valid price for every vendor price.' };
        if (new Set(rates.map((r) => String(r.vendorId))).size !== rates.length) return { error: 'A vendor can have only one price for a part.' };
        data.vendorRates = rates;
    }
    return { data };
};

// GET /parts?q=&status=all|in|low|out|removed&brand=&model=&page=&limit=
export const listParts = handle(async (req, res) => {
    const { q, status, brand, model } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const and = [{ isActive: status !== 'removed' }];
    if (q) and.push({ $or: ['name', 'partNumber', 'category', 'location'].map((f) => ({ [f]: like(q) })) });
    if (status === 'in') and.push({ quantity: { $gt: 0 } });
    if (status === 'out') and.push({ quantity: 0 });
    if (status === 'low') and.push({ minStock: { $gt: 0 }, $expr: { $lte: ['$quantity', '$minStock'] } });
    if (brand) {
        and.push({ $or: [{ fits: { $size: 0 } }, { fits: { $elemMatch: { brand: exactly(brand), ...(model && { model: { $in: ['', exactly(model)] } }) } } }] });
    }
    const filter = { $and: and };
    const [parts, total, summary] = await Promise.all([
        Part.find(filter).collation(NAME).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
        Part.countDocuments(filter),
        stockSummary(),
    ]);
    if (!seesCost(req.user)) delete summary.value;
    res.json({ success: true, parts: parts.map((p) => shape(p, req.user)), summary, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

// GET /parts/pick?q=&brand=&model=   for the order, bill and invoice forms. Never includes a cost.
export const pickParts = handle(async (req, res) => {
    const { q, brand, model } = req.query;
    const found = await Part.find({ isActive: true, ...(q && { $or: [{ name: like(q) }, { partNumber: like(q) }] }) })
        .select('name partNumber unit sellPrice quantity location fits').collation(NAME).sort({ name: 1 }).limit(500).lean();
    const parts = found
        .map(({ fits, ...p }) => ({ ...p, unit: unitOf(p.unit), fitsBike: !brand || fitsBike({ fits }, brand, model) }))
        .filter((p) => q || (p.fitsBike && p.quantity > 0))
        .sort((a, b) => b.fitsBike - a.fitsBike || (b.quantity > 0) - (a.quantity > 0))
        .slice(0, 20);
    res.json({ success: true, parts });
});

// POST /parts   { name, …, quantity?, unitCost? }   quantity = what is on the shelf already
export const createPart = handle(async (req, res) => {
    const { data, error } = readPart(req.body || {});
    if (error) return fail(res, 400, error);
    if (!data.name) return fail(res, 400, 'Enter the name of the part.');
    const quantity = amount(req.body.quantity, 100000);
    const unitCost = amount(req.body.unitCost);
    if (quantity === null || unitCost === null) return fail(res, 400, 'Enter a valid stock and cost.');
    if (quantity && unitCost === undefined) return fail(res, 400, 'Enter what one of these parts cost, so the profit is right. Use 0 if it was free.');
    const same = await Part.findOne({ name: data.name }).collation(NAME).select('isActive').lean();
    if (same) return fail(res, 409, same.isActive ? 'A part with this name is already in the inventory.' : 'A deleted part has this name. Choose "Deleted" in the list and bring it back.');
    let part = (await Part.create(data)).toObject();
    if (quantity) part = await setCount(part._id, quantity, { actor: actorFromReq(req), type: 'opening', unitCost, note: 'First stock' });
    res.status(201).json({ success: true, message: 'Part added', part: shape(part, req.user) });
});

// PUT /parts/:id   the stock is not changed here: see adjustPart and purchases
export const updatePart = handle(async (req, res) => {
    if (!validId(req.params.id)) return fail(res, 404, 'Part not found.');
    const { data, error } = readPart(req.body || {});
    if (error) return fail(res, 400, error);
    if (req.body.isActive === true) data.isActive = true;
    const part = await Part.findByIdAndUpdate(req.params.id, { $set: data }, { new: true, runValidators: true }).lean();
    if (!part) return fail(res, 404, 'Part not found.');
    res.json({ success: true, message: 'Part saved', part: shape(part, req.user) });
});

// DELETE /parts/:id?writeOff=1   hidden from the lists; old bills and the report keep it.
// With stock left, writeOff=1 is needed: the stock leaves as a write-off.
export const removePart = handle(async (req, res) => {
    if (!validId(req.params.id)) return fail(res, 404, 'Part not found.');
    if (req.query.writeOff !== '1') {
        const done = await Part.updateOne({ _id: req.params.id, quantity: 0 }, { $set: { isActive: false } });
        if (!done.matchedCount) return fail(res, 409, 'There is still stock of this part. Reload the page and confirm that the stock is written off.');
        return res.json({ success: true, message: 'Part deleted' });
    }
    const gone = await writeOff(req.params.id, actorFromReq(req));
    res.json({ success: true, message: gone.quantity ? `Part deleted, ${gone.quantity} ${unitOf(gone.unit)} written off` : 'Part deleted' });
});

// POST /parts/:id/adjust   { quantity, reason }   quantity = what was counted on the shelf
export const adjustPart = handle(async (req, res) => {
    const quantity = amount(req.body?.quantity, 100000);
    const reason = text(req.body?.reason, 200);
    if (!validId(req.params.id)) return fail(res, 404, 'Part not found.');
    if (quantity == null) return fail(res, 400, 'Enter how many are on the shelf.');
    if (reason.length < 3) return fail(res, 400, 'Write why the stock changes, for example "1 damaged".');
    const part = await setCount(req.params.id, quantity, { actor: actorFromReq(req), note: reason });
    res.json({ success: true, message: 'Stock corrected', part: shape(part, req.user) });
});

// GET /parts/:id/history
export const partHistory = handle(async (req, res) => {
    if (!validId(req.params.id)) return fail(res, 404, 'Part not found.');
    const rows = await StockMovement.find({ partId: req.params.id }).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
    const cost = seesCost(req.user);
    res.json({ success: true, history: rows.map(({ cost: value, ...r }) => (cost ? { ...r, cost: value } : r)) });
});

// ── Purchases ────────────────────────────────────────────────────────────────

const bikeOf = (order) => ({ brand: order.selectedBrand, model: /^other$/i.test(order.selectedModel || '') ? order.modelName : order.selectedModel });

/** Checks the lines and finds (or prepares) the part of each. Nothing is written yet. */
const readPurchaseLines = async (sent, orderId) => {
    if (!Array.isArray(sent) || !sent.length) return { error: 'Add at least one part.' };
    if (sent.length > 100) return { error: 'A purchase can have up to 100 parts.' };
    const lines = [];
    for (const raw of sent) {
        const quantity = amount(raw?.quantity, 100000);
        const cost = amount(raw?.cost);
        const typedMrp = amount(raw?.mrp);
        const use = orderId ? amount(raw?.useQty, 100000) ?? 0 : 0;
        const part = raw?.partId
            ? validId(raw.partId) && await Part.findById(raw.partId).lean()
            : await Part.findOne({ name: text(raw?.name, 120).replace(/\s+/g, ' ') }).collation(NAME).lean();
        const name = part?.name || text(raw?.name, 120).replace(/\s+/g, ' ');
        if (name.length < 2 || (raw?.partId && !part)) return { error: 'Choose or type the name of every part.' };
        if (!quantity) return { error: `Enter how many "${name}" were bought.` };
        if (cost == null) return { error: `Enter what one "${name}" cost.` };
        // An empty MRP keeps the selling price of the part. It never becomes the price we paid.
        const mrp = typedMrp || part?.sellPrice;
        if (typedMrp === null || !mrp) return { error: `Enter the MRP of "${name}": the price for the customer.` };
        if (use == null || use > quantity) return { error: `Of "${name}", ${quantity} were bought, so at most ${quantity} can be used on this bike.` };
        if (use > 0 && use < 1) return { error: `An order needs at least 1 of "${name}".` };
        if (lines.some((l) => l.name.toLowerCase() === name.toLowerCase())) return { error: `"${name}" is in the list twice. Put it on one line.` };
        lines.push({ partId: part?._id, name, quantity: round3(quantity), cost: round2(cost), mrp: round2(mrp), use });
    }
    return { lines };
};

/**
 * Put the parts bought for an order on its parts list. Returns a sentence when something needs attention.
 * Before the bill: the used number goes on the list. After the bill nothing the customer sees changes: a
 * line with the same name is only connected to the stock, so its cost is known.
 */
const usePurchaseOnOrder = async (orderId, purchaseId, lines, actor) => {
    const wanted = lines.filter((l) => l.use > 0);
    if (!wanted.length) return '';
    const order = await Order.findById(orderId);
    if (!order) return 'The order does not exist any more, so all parts went into stock.';
    if (order.status === 'Cancelled') return 'The order is cancelled, so all parts went into stock.';
    const billed = BILLED.includes(order.status);
    const list = order.partsUsed.map((p) => p.toObject());
    const missed = [], covered = [];
    const toStock = (l) => PartPurchase.updateOne({ _id: purchaseId, 'lines.partId': l.partId }, { $set: { 'lines.$.toStock': l.use } });
    for (const l of wanted) {
        const typed = list.find((p) => !p.partId && p.partName.trim().toLowerCase() === l.name.toLowerCase());
        const linked = list.find((p) => String(p.partId || '') === String(l.partId));
        if (billed) {
            if (typed) typed.partId = l.partId;
            else { (linked ? covered : missed).push(l.name); await toStock(l); }
        } else if (typed) {
            const price = num(typed.price) || l.mrp;
            Object.assign(typed, { partId: l.partId, quantity: l.use, price }, lineDiscount({ ...typed, quantity: l.use, price }));
        } else if (linked) {
            const quantity = round3(linked.quantity + l.use);
            Object.assign(linked, { quantity }, lineDiscount({ ...linked, quantity }));
        } else {
            list.push({ partId: l.partId, partName: l.name, quantity: l.use, price: l.mrp, ...lineDiscount({ price: l.mrp, quantity: l.use }) });
        }
    }
    try {
        order.partsUsed = list;
        await saveWithStock(orderSource(order), list, actor, () => order.save());
    } catch (error) {
        if (!error.isStockError) throw error;
        return `The purchase is saved, but the order was not changed: ${error.message}`;
    }
    return [
        missed.length && `The bill of this order is already made and does not have: ${missed.join(', ')}. These went into stock.`,
        covered.length && `The bill of this order already took ${covered.join(', ')} from your stock, so what you bought now went into stock.`,
    ].filter(Boolean).join(' ');
};

// POST /purchases   { vendorId | vendorName, billNo, purchaseDate, orderId?, vendorPaid, note, lines: [{ partId | name, quantity, mrp, cost, useQty? }] }
export const createPurchase = handle(async (req, res) => {
    const body = req.body || {};
    const actor = actorFromReq(req);
    let vendor = null;
    if (body.vendorId) {
        vendor = validId(body.vendorId) && await Vendor.findById(body.vendorId).select('businessName firstName lastName email').lean();
        if (!vendor) return fail(res, 400, 'This vendor does not exist any more.');
    }
    const vendorName = vendor ? vendorNameOf(vendor) : text(body.vendorName, 120);
    if (vendorName.length < 2) return fail(res, 400, 'Choose the vendor, or type the name of the shop.');
    const today = istNow().ymd;
    const date = body.purchaseDate || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date > today) return fail(res, 400, 'Choose a purchase date, today or earlier.');
    let order = null;
    if (body.orderId) {
        order = validId(body.orderId) && await Order.findById(body.orderId).select('orderId selectedBrand selectedModel modelName').lean();
        if (!order) return fail(res, 404, 'Order not found.');
    }
    const { lines, error } = await readPurchaseLines(body.lines, order?._id);
    if (error) return fail(res, 400, error);

    for (const l of lines) {
        if (l.partId) continue;
        // A new part bought for one bike is known to fit that bike. More bikes can be added in the inventory.
        const bike = order && bikeOf(order);
        const part = await Part.create({ name: l.name, sellPrice: l.mrp, fits: bike?.brand ? [{ brand: bike.brand, model: bike.model || '' }] : [] });
        l.partId = part._id;
    }
    const purchase = new PartPurchase({
        number: await nextNumber('purchase'), vendorId: vendor?._id || null, vendorName, billNo: text(body.billNo, 60),
        purchaseDate: new Date(`${date}T12:00:00+05:30`), orderId: order?._id || null, orderNumber: order?.orderId || '',
        lines: lines.map(({ use, ...l }) => l),
        ...purchaseTotals(lines),
        vendorPaid: body.vendorPaid === true, note: text(body.note, 300), createdBy: { id: actor.userId, name: actor.name },
    });
    const undo = await receivePurchase(purchase, actor);
    try { await purchase.save(); } catch (e) { await undo(); throw e; }
    const warning = order ? await usePurchaseOnOrder(order._id, purchase._id, lines, actor) : '';
    res.status(201).json({ success: true, message: `Purchase ${purchase.number} saved`, warning, purchase });
});

// GET /purchases?q=&vendorId=&unpaid=1&page=
export const listPurchases = handle(async (req, res) => {
    const { q, vendorId, unpaid } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = {};
    if (q) filter.$or = ['number', 'billNo', 'vendorName', 'orderNumber', 'lines.name'].map((f) => ({ [f]: like(q) }));
    if (validId(vendorId)) filter.vendorId = vendorId;
    if (unpaid) Object.assign(filter, { vendorPaid: false, status: 'received' });
    const [purchases, total] = await Promise.all([
        PartPurchase.find(filter).sort({ purchaseDate: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        PartPurchase.countDocuments(filter),
    ]);
    res.json({ success: true, purchases, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

// PATCH /purchases/:id   { vendorPaid }
export const setPurchasePaid = handle(async (req, res) => {
    if (!validId(req.params.id) || typeof req.body?.vendorPaid !== 'boolean') return fail(res, 400, 'Invalid request.');
    const purchase = await PartPurchase.findOneAndUpdate({ _id: req.params.id, status: 'received' }, { $set: { vendorPaid: req.body.vendorPaid } }, { new: true }).lean();
    if (!purchase) return fail(res, 404, 'Purchase not found.');
    res.json({ success: true, message: purchase.vendorPaid ? 'Marked as paid to the vendor' : 'Marked as not paid', purchase });
});

// POST /purchases/:id/cancel   for a purchase entered by mistake
export const cancelPurchase = handle(async (req, res) => {
    if (!validId(req.params.id)) return fail(res, 404, 'Purchase not found.');
    const purchase = await PartPurchase.findOneAndUpdate({ _id: req.params.id, status: 'received' }, { $set: { status: 'cancelled' } }, { new: true }).lean();
    if (!purchase) return fail(res, 409, 'This purchase is already cancelled.');
    try { await reversePurchase(purchase, actorFromReq(req)); } catch (error) {
        await PartPurchase.updateOne({ _id: purchase._id }, { $set: { status: 'received' } });
        throw error;
    }
    res.json({ success: true, message: 'Purchase cancelled and taken out of stock', purchase });
});

/** Changes one line of a purchase together with the stock. `work(purchase, line)` moves the stock. */
const changeLine = async (req, res, prepare) => {
    const purchase = validId(req.params.id) && await PartPurchase.findOne({ _id: req.params.id, status: 'received' }).lean();
    const line = purchase && purchase.lines.find((l) => String(l.partId) === String(req.body?.partId));
    if (!line) return fail(res, 404, 'Purchase not found.');
    const { error, change, work, message } = prepare(purchase, line);
    if (error) return fail(res, 400, error);
    const lines = purchase.lines.map((l) => (l === line ? { ...l, ...change } : l));
    // Only when nobody changed it since it was read
    const saved = await PartPurchase.findOneAndUpdate({ _id: purchase._id, status: 'received', updatedAt: purchase.updatedAt }, { $set: { lines, ...purchaseTotals(lines) } }, { new: true }).lean();
    if (!saved) return fail(res, 409, 'This purchase was changed by someone else. Please try again.');
    try { await work(); } catch (e) {
        await PartPurchase.updateOne({ _id: purchase._id }, { $set: { lines: purchase.lines, total: purchase.total, mrpTotal: purchase.mrpTotal } });
        throw e;
    }
    res.json({ success: true, message, purchase: saved });
};

// POST /purchases/:id/price   { partId, cost }   the price was typed wrong
export const correctPurchasePrice = handle((req, res) => changeLine(req, res, (purchase, line) => {
    const cost = amount(req.body.cost);
    if (cost == null) return { error: 'Enter the right price for one.' };
    if (round2(cost) === line.cost) return { error: 'This is already the price.' };
    return { change: { cost: round2(cost) }, work: () => correctPurchaseCost(purchase, line, round2(cost), actorFromReq(req)), message: `Price of ${line.name} corrected` };
}));

// POST /purchases/:id/return   { partId, quantity }   unused parts go back to the vendor
export const returnPurchased = handle((req, res) => changeLine(req, res, (purchase, line) => {
    const quantity = round3(amount(req.body.quantity, 100000));
    const left = round3(line.quantity - num(line.returned));
    if (!quantity) return { error: 'Enter how many go back to the vendor.' };
    if (quantity > left) return { error: `Only ${left} of "${line.name}" are left from this purchase.` };
    return { change: { returned: round3(num(line.returned) + quantity) }, work: () => returnToVendor(purchase, line, quantity, actorFromReq(req)), message: `${quantity} × ${line.name} returned to ${purchase.vendorName}` };
}));

// ── One order ────────────────────────────────────────────────────────────────

/** Lines to start a purchase with: the vendor's price list for this order, else the parts still to be bought. */
const suggestLines = async (order) => {
    const open = order.partsUsed.filter((p) => !p.partId);
    if (!open.length) return [];
    const quote = await VendorOrder.findOne({ orderId: order._id }).lean();
    const quoted = quote?.partsUsed || [];
    // a discount on the vendor's whole list is shared by its lines
    const sum = quoted.reduce((t, l) => t + effectiveUnitPrice(l) * l.quantity, 0);
    const share = sum > 0 && num(quote.pricing?.total) > 0 ? Math.min(1, quote.pricing.total / sum) : 1;
    const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
    return Promise.all(open.map(async (p) => {
        const q = quoted.find((l) => same(l.partName, p.partName));
        const part = await Part.findOne({ name: p.partName }).collation(NAME).select('sellPrice').lean();
        return {
            partId: part?._id || null, name: p.partName, quantity: p.quantity, useQty: p.quantity,
            mrp: q?.price || part?.sellPrice || p.price || 0, cost: q ? round2(effectiveUnitPrice(q) * share) : null,
        };
    }));
};

// GET /orders/:orderId   bought, used and left over for one order
export const orderInventory = handle(async (req, res) => {
    const order = validId(req.params.orderId)
        && await Order.findById(req.params.orderId).select('orderId status vendorId selectedBrand selectedModel modelName partsUsed serviceProvided total').lean();
    if (!order) return fail(res, 404, 'Order not found.');
    const [purchases, uses] = await Promise.all([
        PartPurchase.find({ orderId: order._id, status: 'received' }).sort({ createdAt: 1 }).lean(),
        PartUse.find({ sourceId: order._id, quantity: { $gt: 0 } }).lean(),
    ]);
    const parts = new Map();
    const row = (partId, name) => {
        const key = String(partId);
        if (!parts.has(key)) parts.set(key, { partId: key, name, bought: 0, used: 0, toStock: 0, paid: 0 });
        return parts.get(key);
    };
    purchases.forEach((p) => p.lines.forEach((l) => {
        const r = row(l.partId, l.name), kept = l.quantity - num(l.returned);
        r.bought += kept; r.paid += kept * l.cost; r.toStock += Math.max(0, num(l.toStock) - num(l.returned));
    }));
    uses.forEach((u) => { const r = row(u.partId, order.partsUsed.find((p) => String(p.partId) === String(u.partId))?.partName || 'Part'); r.used += u.quantity; r.cost = u.cost; });
    const manage = can(req.user, 'inventory.manage');
    res.json({
        success: true,
        order: { _id: order._id, orderId: order.orderId, status: order.status, vendorId: order.vendorId, ...bikeOf(order) },
        // bought = for this order, kept = bought but not on this bike, fromStock = used but not bought for this order
        parts: [...parts.values()].filter((p) => p.bought || p.used).map(({ toStock, paid, cost = 0, ...p }) => {
            const kept = round3(Math.max(0, p.bought - p.used, toStock));
            return { ...p, kept, fromStock: round3(Math.max(0, p.used - (p.bought - kept))), ...(manage && { paid: round2(paid), cost: round2(cost) }) };
        }),
        purchases: purchases.map(({ _id, number, vendorName, purchaseDate, total }) => ({ _id, number, vendorName, purchaseDate, ...(manage && { total }) })),
        ...(manage && { suggested: await suggestLines(order) }),
        ...(can(req.user, 'inventory.profit') && { money: await orderPartsMoney(order) }),
    });
});

// ── Vendor tie-up ────────────────────────────────────────────────────────────

// GET /vendors
export const listVendorTerms = handle(async (req, res) => {
    const [vendors, bought] = await Promise.all([
        Vendor.find().select('businessName firstName lastName email phone +partsDiscount').lean(),
        PartPurchase.aggregate([
            { $match: { status: 'received', vendorId: { $ne: null } } },
            { $group: { _id: '$vendorId', total: { $sum: '$total' }, mrpTotal: { $sum: '$mrpTotal' }, unpaid: { $sum: { $cond: ['$vendorPaid', 0, '$total'] } } } },
        ]),
    ]);
    const money = new Map(bought.map((b) => [String(b._id), b]));
    res.json({
        success: true,
        vendors: vendors.map((v) => {
            const m = money.get(String(v._id)) || { total: 0, mrpTotal: 0, unpaid: 0 };
            return { _id: v._id, name: vendorNameOf(v), phone: v.phone || '', partsDiscount: v.partsDiscount || 0, bought: round2(m.total), saved: round2(m.mrpTotal - m.total), unpaid: round2(m.unpaid) };
        }).sort((a, b) => a.name.localeCompare(b.name)),
    });
});

// PUT /vendors/:id   { partsDiscount }
export const updateVendorTerms = handle(async (req, res) => {
    const partsDiscount = amount(req.body?.partsDiscount, 100);
    if (!validId(req.params.id)) return fail(res, 404, 'Vendor not found.');
    if (partsDiscount == null) return fail(res, 400, 'Enter a discount from 0 to 100 percent.');
    const done = await Vendor.updateOne({ _id: req.params.id }, { $set: { partsDiscount } });
    if (!done.matchedCount) return fail(res, 404, 'Vendor not found.');
    res.json({ success: true, message: 'Vendor discount saved', partsDiscount });
});

// ── Profit ───────────────────────────────────────────────────────────────────

// GET /report?period=month&from=&to=&group=
export const partsReport = handle(async (req, res) => {
    const period = PERIODS.includes(req.query.period) ? req.query.period : 'month';
    const range = resolveRange({ period, from: req.query.from, to: req.query.to });
    if (range.error) return fail(res, 400, range.error);
    res.json({
        success: true, period, range: { from: range.start, to: new Date(range.end.getTime() - 1) },
        report: await getPartsReport(range, req.query.group),
    });
});
