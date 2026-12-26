// Parts inventory, server side: stock follows the parts list of orders and bills, and the profit is right.
import { test, expect, uniq } from '../support/ui.js'; import { api, seed } from '../support/app.js';
test.describe.configure({ mode: 'serial' });
const I = seed().ids, INV = '/api/admin/inventory', today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const ok = (r) => { expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return r.body; };
const get = async (p, role = 'admin') => ok(await api('GET', p, role));
const newOrder = async (over = {}) => ok(await api('POST', '/api/admin/order/manualorder', 'admin', { name: 'Stock Test', contactNo: '9812345678', email: 's@example.test', city: 'PATNA', address: '1 Road', selectedBrand: 'Honda', selectedModel: 'Shine', cc: '125', services: ['General Service'], serviceType: 'Schedule Repair', preferredDate: today, preferredTime: '09:00 AM - 11:00 AM', issues: 'Noise', ...over })).data;
const setStatus = async (id, status) => ok(await api('PUT', `/api/admin/order/force-update-status/${id}`, 'admin', { status, reason: 'Customer asked for it', cancelReason: 'Customer asked for it' }));
const partNamed = async (name) => (await get(`${INV}/parts?q=${encodeURIComponent(name)}`)).parts.find((p) => p.name === name);
const orderOf = (id) => get(`/api/admin/order/getorderbyid/${id}`);
const buy = (body) => api('POST', `${INV}/purchases`, 'admin', { vendorId: I.vendor, purchaseDate: today, ...body });
const bill = (id, items, total) => api('PUT', `/api/admin/order/${id}/update-order/generate-invoice`, 'admin', { partsAndServices: items, total: { subTotal: total, discount: 0, total, finalPayable: total, baseAmount: total, sgstRate: 9, cgstRate: 9 }, gstInvoice: { requested: false } });
const u = uniq(), PAD = 'Brake shoe ' + u, CABLE = 'Clutch cable ' + u;
let order;

test('parts bought for an order: only the used ones go on it, the rest stay in stock', async () => {
    order = await newOrder();
    const r = ok(await buy({ orderId: order._id, lines: [{ name: PAD, quantity: 3, mrp: 200, cost: 120, useQty: 1 }, { name: CABLE, quantity: 1, mrp: 150, cost: 100, useQty: 1 }] }));
    expect(r.warning).toBe(''); expect(r.purchase.total).toBe(460); expect(r.purchase.mrpTotal).toBe(750);
    expect((await partNamed(PAD)).quantity).toBe(2); expect((await partNamed(CABLE)).quantity).toBe(0);
    const o = await orderOf(order._id); expect(o.partsUsed.map((p) => [p.partName, p.quantity, p.price])).toEqual([[PAD, 1, 200], [CABLE, 1, 150]]);
    const inv = await get(`${INV}/orders/${order._id}`); expect(inv.parts.map((p) => [p.bought, p.used, p.kept])).toEqual([[3, 1, 2], [1, 1, 0]]); expect(inv.money).toMatchObject({ sales: 350, cost: 220, profit: 130, final: false });
});
test('no purchase price reaches the customer, mechanic or vendor', async () => {
    expect(JSON.stringify((await orderOf(order._id)).partsUsed)).not.toMatch(/cost|stockValue/i);
    expect(JSON.stringify(await get(`${INV}/parts/pick?q=${u}`, 'mechanic'))).not.toMatch(/cost|stockValue|vendorRates/i);
    expect(JSON.stringify(await get('/api/vendor/getallvendor'))).not.toContain('partsDiscount');
    for (const [m, p] of [['GET', '/parts'], ['GET', '/report'], ['GET', '/purchases'], ['GET', '/vendors']]) for (const role of ['mechanic', 'telecaller']) expect((await api(m, INV + p, role)).status).toBe(403);
    expect((await api('GET', INV + '/parts', 'manager')).status).toBe(200); expect((await api('GET', INV + '/report', 'manager')).status).toBe(403); expect((await api('GET', INV + '/parts', 'vendor')).status).toBeGreaterThanOrEqual(400);
});
test('removing a part puts it back; an app that sends only names keeps the link', async () => {
    const p = `/api/admin/order/bookings/${order._id}/update-parts`;
    ok(await api('PUT', p, 'admin', { partsUsed: [{ partName: PAD, quantity: 2 }] }));
    expect((await partNamed(PAD)).quantity).toBe(1); expect((await partNamed(CABLE)).quantity).toBe(1);
    ok(await api('PUT', p, 'admin', { partsUsed: [{ partName: PAD, quantity: 2 }] })); expect((await partNamed(PAD)).quantity).toBe(1);
    const r = await api('PUT', p, 'admin', { partsUsed: [{ partName: PAD, quantity: 9 }] }); expect(r.status).toBe(409); expect(r.body.message).toContain('in stock');
    expect((await partNamed(PAD)).quantity).toBe(1); expect((await orderOf(order._id)).partsUsed[0].quantity).toBe(2);
});
test('cancel returns the parts, opening again takes them', async () => {
    await setStatus(order._id, 'Cancelled'); expect((await partNamed(PAD)).quantity).toBe(3);
    await setStatus(order._id, 'In Progress'); expect((await partNamed(PAD)).quantity).toBe(1);
});
test('the bill decides what was used, and the profit is sales minus cost', async () => {
    const before = (await get(`${INV}/report?period=today`)).report;
    await setStatus(order._id, 'Work Completed');
    const pad = await partNamed(PAD);
    const r = await bill(order._id, [{ type: 'part', name: PAD, partId: pad._id, quantity: 1, price: 200 }, { type: 'part', name: 'Loose bolt', partId: null, quantity: 1, price: 50 }, { type: 'service', name: 'General Service', quantity: 1, price: 250 }], 500);
    ok(r); expect((await partNamed(PAD)).quantity).toBe(2);
    const after = (await get(`${INV}/report?period=today`)).report;
    expect(after.sales - before.sales).toBeCloseTo(200, 2); expect(after.cost - before.cost).toBeCloseTo(120, 2); expect(after.profit - before.profit).toBeCloseTo(80, 2);
    expect(after.untracked.sales - before.untracked.sales).toBeCloseTo(50, 2);
    expect((await get(`${INV}/orders/${order._id}`)).money).toMatchObject({ sales: 200, cost: 120, profit: 80, final: true });
});
test('left-over parts can be used on another bike, also through a manual invoice', async () => {
    const other = await newOrder({ selectedModel: 'Activa' }), pad = await partNamed(PAD);
    ok(await api('PUT', `/api/admin/order/bookings/${other._id}/update-parts`, 'admin', { partsUsed: [{ partName: PAD, partId: pad._id, quantity: 1 }] }));
    expect((await orderOf(other._id)).partsUsed[0].price).toBe(200); expect((await partNamed(PAD)).quantity).toBe(1);
    const line = { partName: PAD, partId: pad._id, quantity: 1, price: 200, discountPrice: 0, effectivePrice: 200 };
    const inv = await api('POST', '/api/manual-invoices', 'admin', { invoiceNumber: 'T-' + u, customerDetails: { name: 'Walk in', contactNo: '9812345670', address: 'Patna', city: 'PATNA' }, vehicleDetails: { brand: 'Honda', model: 'Shine' }, partsUsed: [line], serviceProvided: [], total: { subTotal: 200, total: 200, finalPayable: 200 }, status: 'unpaid' });
    const doc = ok(inv).invoice || inv.body.data; expect((await partNamed(PAD)).quantity).toBe(0);
    ok(await api('PUT', `/api/manual-invoices/${doc._id}`, 'admin', { status: 'cancelled' })); expect((await partNamed(PAD)).quantity).toBe(1);
    ok(await api('PUT', `/api/manual-invoices/${doc._id}`, 'admin', { status: 'paid', paymentDetails: { method: 'cash', amountPaid: 200 } })); expect((await partNamed(PAD)).quantity).toBe(0);
    ok(await api('DELETE', `/api/manual-invoices/${doc._id}`, 'admin')); expect((await partNamed(PAD)).quantity).toBe(1);
});
test('ten orders at the same time cannot take the same last parts', async () => {
    const name = 'Race ' + u; const p = ok(await api('POST', `${INV}/parts`, 'admin', { name, sellPrice: 10, quantity: 4, unitCost: 5 })).part;
    const orders = await Promise.all(Array.from({ length: 10 }, () => newOrder()));
    const res = await Promise.all(orders.map((o) => api('PUT', `/api/admin/order/bookings/${o._id}/update-parts`, 'admin', { partsUsed: [{ partName: name, partId: p._id, quantity: 1 }] })));
    expect(res.filter((r) => r.status === 200)).toHaveLength(4); expect(res.filter((r) => r.status === 409)).toHaveLength(6);
    const now = await partNamed(name); expect([now.quantity, now.stockValue]).toEqual([0, 0]);
});
test('average cost, stock count, purchase cancel and the stock book agree', async () => {
    const name = 'Oil filter ' + u; ok(await buy({ lines: [{ name, quantity: 2, mrp: 100, cost: 40 }] })); const second = ok(await buy({ lines: [{ name, quantity: 2, mrp: 100, cost: 60 }] })).purchase;
    let p = await partNamed(name); expect([p.quantity, p.stockValue, p.avgCost]).toEqual([4, 200, 50]);
    expect((await api('POST', `${INV}/parts/${p._id}/adjust`, 'admin', { quantity: 3 })).status).toBe(400);
    ok(await api('POST', `${INV}/parts/${p._id}/adjust`, 'admin', { quantity: 3, reason: '1 damaged' })); p = await partNamed(name); expect([p.quantity, p.stockValue]).toEqual([3, 150]);
    ok(await api('POST', `${INV}/purchases/${second._id}/cancel`, 'admin')); p = await partNamed(name); expect([p.quantity, p.stockValue]).toEqual([1, 30]);
    expect((await api('POST', `${INV}/purchases/${second._id}/cancel`, 'admin')).status).toBe(409);
    const h = (await get(`${INV}/parts/${p._id}/history`)).history; expect(h).toHaveLength(4); expect(h.reduce((t, x) => t + x.quantity, 0)).toBe(1); expect(h.reduce((t, x) => t + x.cost, 0)).toBeCloseTo(30, 2);
});
test('a used purchase cannot be cancelled; bad input is refused', async () => {
    const name = 'Used ' + u, o = await newOrder(); const pu = ok(await buy({ orderId: o._id, lines: [{ name, quantity: 1, mrp: 10, cost: 5, useQty: 1 }] })).purchase;
    const r = await api('POST', `${INV}/purchases/${pu._id}/cancel`, 'admin'); expect(r.status).toBe(409); expect(r.body.message).toContain('already used');
    expect((await get(`${INV}/purchases?q=${encodeURIComponent(name)}`)).purchases[0].status).toBe('received');
    for (const lines of [[], [{ name: 'x y', quantity: 0, cost: 1 }], [{ name: 'x y', quantity: 1 }], [{ name: 'x y', quantity: 1, cost: -1 }], [{ name: 'x y', quantity: 1, cost: 1 }, { name: 'X Y', quantity: 1, cost: 1 }]]) expect((await buy({ lines })).status).toBe(400);
    expect((await buy({ orderId: o._id, lines: [{ name: 'x y', quantity: 1, cost: 1, useQty: 2 }] })).status).toBe(400); expect((await buy({ purchaseDate: '2099-01-01', lines: [{ name: 'x y', quantity: 1, cost: 1 }] })).status).toBe(400);
    expect((await api('POST', `${INV}/parts`, 'admin', { name: name.toUpperCase() })).status).toBe(409);
});
test('the vendor tie-up: discount is saved, and the vendor price list fills the purchase', async () => {
    ok(await api('PUT', `${INV}/vendors/${I.vendor}`, 'admin', { partsDiscount: 20 })); expect((await get(`${INV}/vendors`)).vendors.find((v) => v._id === I.vendor).partsDiscount).toBe(20);
    expect((await api('PUT', `${INV}/vendors/${I.vendor}`, 'admin', { partsDiscount: 120 })).status).toBe(400);
    const o = await newOrder(), name = 'Mirror ' + u; ok(await api('PUT', `/api/admin/order/updateVendor/${o._id}`, 'admin', { vendorId: I.vendor }));
    ok(await api('PUT', `/api/admin/order/bookings/${o._id}/update-parts`, 'admin', { partsUsed: [{ partName: name, quantity: 2 }] }));
    ok(await api('PUT', `/api/admin/order/bookings/${o._id}/update-parts-price`, 'vendor', { partsUsed: [{ partName: name, quantity: 2, price: 300, discountPrice: 10, discountType: 'Percentage' }], pricing: {} }));
    const s = (await get(`${INV}/orders/${o._id}`)).suggested; expect(s[0]).toMatchObject({ name, quantity: 2, mrp: 300, cost: 270 });
    ok(await buy({ orderId: o._id, lines: s })); const line = (await orderOf(o._id)).partsUsed; expect(line).toHaveLength(1); expect([line[0].quantity, line[0].price]).toEqual([2, 300]); expect(line[0].partId).toBeTruthy(); expect((await partNamed(name)).quantity).toBe(0);
});
test('a purchase entered after the bill gives the cost, without changing the bill', async () => {
    const o = await newOrder(), name = 'Late ' + u; await setStatus(o._id, 'Work Completed'); ok(await bill(o._id, [{ type: 'part', name, quantity: 1, price: 90 }], 90));
    const total = (await orderOf(o._id)).total; const r = ok(await buy({ orderId: o._id, lines: [{ name, quantity: 1, mrp: 100, cost: 60, useQty: 1 }] })); expect(r.warning).toBe('');
    const after = await orderOf(o._id); expect(after.total).toEqual(total); expect(after.partsUsed[0].price).toBe(90); expect((await get(`${INV}/orders/${o._id}`)).money).toMatchObject({ sales: 90, cost: 60, profit: 30 });
});
