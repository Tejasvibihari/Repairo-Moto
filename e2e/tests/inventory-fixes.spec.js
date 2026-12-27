// Bugs reported on 27 Dec 2026: discounts shown as a loss, purchase prices, returns, deleting parts, booked services.
import { test, expect, uniq } from '../support/ui.js'; import { api, seed } from '../support/app.js';
const I = seed().ids, INV = '/api/admin/inventory', today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const ok = (r) => { expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return r.body; };
const call = async (m, p, b) => ok(await api(m, p, 'admin', b)), get = (p) => call('GET', p);
const newOrder = async (over = {}) => (await call('POST', '/api/admin/order/manualorder', { name: 'Fix Test', contactNo: '9812345678', email: 's@example.test', city: 'PATNA', address: '1 Road', selectedBrand: 'Honda', selectedModel: 'Shine', cc: '125', services: ['General Service'], serviceType: 'Schedule Repair', preferredDate: today, preferredTime: '09:00 AM - 11:00 AM', issues: 'Noise', ...over })).data;
const setStatus = (id, status) => call('PUT', `/api/admin/order/force-update-status/${id}`, { status, reason: 'Customer asked for it', cancelReason: 'Customer asked for it' });
const part = (name, sellPrice, quantity, unitCost) => call('POST', `${INV}/parts`, { name, sellPrice, quantity, unitCost }).then((r) => r.part);
const partNamed = async (name, status = 'all') => (await get(`${INV}/parts?status=${status}&q=${encodeURIComponent(name)}`)).parts.find((p) => p.name === name);
const buy = (lines, orderId) => call('POST', `${INV}/purchases`, { vendorId: I.vendor, purchaseDate: today, orderId, lines });
const bill = (id, items, subTotal, discount = 0) => call('PUT', `/api/admin/order/${id}/update-order/generate-invoice`, { partsAndServices: items, total: { subTotal, discount, total: subTotal - discount, finalPayable: subTotal - discount, baseAmount: subTotal, sgstRate: 9, cgstRate: 9 }, gstInvoice: { requested: false } });
const billed = async (items, subTotal, discount) => { const o = await newOrder(); await setStatus(o._id, 'Work Completed'); await bill(o._id, items, subTotal, discount); return o; };
const line = (p, quantity = 1) => ({ type: 'part', name: p.name, partId: p._id, quantity, price: p.sellPrice });
const orderInv = (id) => get(`${INV}/orders/${id}`);
const take = async (name, partId, quantity) => { const o = await newOrder(); await call('PUT', `/api/admin/order/bookings/${o._id}/update-parts`, { partsUsed: [{ partName: name, partId, quantity }] }); return o; };

test('a discount on the bill is not a loss on the parts (order 271226-008)', async () => {
    const u = uniq(), parts = [await part('Air ' + u, 210, 1, 200), await part('Bearing ' + u, 110, 1, 100), await part('Shoe ' + u, 280, 1, 287)], service = 'Fix service ' + u;
    const o = await billed([...parts.map((p) => line(p)), { type: 'service', name: service, quantity: 1, price: 299 }], 899, 100);
    expect((await orderInv(o._id)).money).toMatchObject({ sales: 600, cost: 587, profit: 13, discount: 100, final: true });
    const row = (await get(`${INV}/report?period=today`)).report.bills.find((b) => b.id === o._id); expect(row).toMatchObject({ sales: 600, cost: 587, profit: 13, discount: 100 });
    await call('PUT', `/api/admin/order/updateStatus/${o._id}`, { paymentStatus: 'paid' });   // a staff booking: no customer account
    expect((await get(`/api/admin/order/${o._id}/invoice`)).invoice.total.total).toBe(799);
    const { breakdown, revenue } = (await get('/api/admin/dashboard?period=today')).data; expect(breakdown.service.find((r) => r.name === 'Fix service ' + u).orders).toBe(299);
    const shown = breakdown.service.reduce((t, r) => t + r.orders + r.manual, 0) - breakdown.discount.orders - breakdown.discount.manual; expect(breakdown.discount.orders).toBeGreaterThanOrEqual(100); expect(Math.abs(shown - revenue.total)).toBeLessThan(0.1);
});
test('a wrong purchase price is corrected on the shelf and on the bill', async () => {
    const name = 'Reprice ' + uniq(), o = await newOrder(); const { purchase } = await buy([{ name, quantity: 3, mrp: 300, cost: 200, useQty: 1 }], o._id);
    const later = await buy([{ name, quantity: 2, mrp: 300, cost: 100 }]); void later;                       // shelf: 2 × 200 + 2 × 100
    const p = await partNamed(name); const second = await take(name, p._id, 2);                               // takes 2 at the average, 150
    await call('POST', `${INV}/purchases/${purchase._id}/price`, { partId: p._id, cost: 180 });
    expect((await orderInv(o._id)).money.cost).toBe(180); expect((await orderInv(second._id)).money.cost).toBe(280);
    const now = await partNamed(name); expect([now.quantity, now.stockValue]).toEqual([2, 280]);              // 180 + 280 + 280 = 3 × 180 + 2 × 100
    expect((await api('POST', `${INV}/purchases/${purchase._id}/price`, 'admin', { partId: p._id, cost: -1 })).status).toBe(400);
    expect((await api('POST', `${INV}/purchases/${purchase._id}/price`, 'mechanic', { partId: p._id, cost: 1 })).status).toBe(403);
});
test('bought, not used: enter 0, then return it to the vendor', async () => {
    const name = 'Unused ' + uniq(), o = await newOrder(); const { purchase } = await buy([{ name, quantity: 2, mrp: 50, cost: 40, useQty: 0 }], o._id);
    let inv = await orderInv(o._id); expect(inv.parts[0]).toMatchObject({ bought: 2, used: 0, kept: 2 }); const id = inv.parts[0].partId, url = `${INV}/purchases/${purchase._id}/return`;
    expect((await call('POST', url, { partId: id, quantity: 1 })).purchase.total).toBe(40); expect((await partNamed(name)).quantity).toBe(1);
    expect((await api('POST', url, 'admin', { partId: id, quantity: 2 })).status).toBe(400);
    const both = await Promise.all([1, 2].map(() => api('POST', url, 'admin', { partId: id, quantity: 1 }))); expect(both.map((r) => r.status).sort()[0]).toBe(200); expect(both.filter((r) => r.status < 300)).toHaveLength(1);
    const now = await partNamed(name); expect([now.quantity, now.stockValue]).toEqual([0, 0]); inv = await orderInv(o._id); expect(inv.parts).toHaveLength(0);
});
test('a purchase after the bill says where the parts went', async () => {
    const p = await part('Covered ' + uniq(), 100, 1, 60), o = await billed([line(p)], 100);
    const r = await buy([{ partId: p._id, quantity: 1, mrp: 100, cost: 60, useQty: 1 }], o._id); expect(r.warning).toContain('went into stock');
    expect((await orderInv(o._id)).parts[0]).toMatchObject({ bought: 1, used: 1, kept: 1, fromStock: 1 });
});
test('an empty MRP keeps the selling price; a new part needs one', async () => {
    const p = await part('NoMrp ' + uniq(), 210, 1, 200); await buy([{ partId: p._id, quantity: 1, mrp: '', cost: 150 }]); expect((await partNamed(p.name)).sellPrice).toBe(210);
    expect((await api('POST', `${INV}/purchases`, 'admin', { vendorId: I.vendor, lines: [{ name: 'New ' + uniq(), quantity: 1, cost: 10 }] })).status).toBe(400);
});
test('a part with stock is deleted as a write-off, and comes back when an order returns it', async () => {
    const p = await part('Delete ' + uniq(), 100, 3, 50), o = await take(p.name, p._id, 1), before = (await get(`${INV}/report?period=today`)).report.writtenOff;
    expect((await api('DELETE', `${INV}/parts/${p._id}`, 'admin')).status).toBe(409); await call('DELETE', `${INV}/parts/${p._id}?writeOff=1`);
    expect(await partNamed(p.name)).toBeFalsy(); expect((await get(`${INV}/report?period=today`)).report.writtenOff - before).toBeGreaterThanOrEqual(100);
    await setStatus(o._id, 'Cancelled'); expect((await partNamed(p.name)).quantity).toBe(1);
    await call('PUT', `${INV}/parts/${p._id}`, { unit: '5' }); expect((await partNamed(p.name)).unit).toBe('pcs');
});
test('website: deletes with stock, changes the agreed price, corrects and returns a purchase', async ({ page, go }) => {
    const u = uniq(), p = await part('Screen ' + u, 210, 2, 200), name = 'Buy ' + u; await buy([{ name, quantity: 2, mrp: 100, cost: 80 }]); await call('PUT', `${INV}/parts/${p._id}`, { vendorRates: [{ vendorId: I.vendor, price: 200 }] });
    await go('admin', '/inventory'); await page.getByPlaceholder(/Search by name/).fill(p.name); await page.getByRole('button', { name: 'Edit: ' + p.name }).click(); await page.getByLabel('Agreed price').fill('180'); await page.getByRole('button', { name: 'Save part' }).click();
    await expect(page.getByRole('row').last()).toContainText('₹180'); await page.screenshot({ path: '.run/shots/fix-stock.png' });
    await page.getByRole('button', { name: 'Record a purchase' }).click(); const d = page.getByRole('dialog'); await d.locator('select').first().selectOption(I.vendor); await d.getByLabel('Part 1', { exact: true }).fill(p.name.toLowerCase()); await expect(d.getByLabel(/Our price/)).toHaveValue('180');
    await d.getByLabel(/Our price/).fill('250'); await expect(d.getByText(/You lose ₹40/)).toBeVisible(); await d.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Delete: ' + p.name }).click(); await expect(page.getByText(/2 pcs of .* worth ₹400/)).toBeVisible(); await page.getByRole('button', { name: 'Write off and delete' }).click(); await expect(page.getByText('No part matches your search.')).toBeVisible();
    await page.goto('/inventory?tab=purchases'); await page.getByPlaceholder(/Search by part/).fill(name); await page.getByRole('button', { name: 'Correct price of ' + name }).click(); await d.getByLabel(/really paid/).fill('70'); await d.getByRole('button', { name: 'Correct price' }).click(); await expect(page.getByText('2 × ₹70')).toBeVisible();
    await page.getByRole('button', { name: `Return ${name} to vendor` }).click(); await d.getByLabel(/How many go back/).fill('1'); await d.getByRole('button', { name: 'Return parts' }).click(); await expect(page.getByText('1 returned to the vendor')).toBeVisible(); await page.screenshot({ path: '.run/shots/fix-purchases.png' }); expect((await partNamed(name)).quantity).toBe(1);
});
test('website: Bought does not change Used; the order shows parts, cost and discount', async ({ page, go }) => {
    const u = uniq(), p = await part('Own ' + u, 600, 1, 587), o = await billed([line(p), { type: 'service', name: 'Service', quantity: 1, price: 299 }], 899, 100);
    await page.route(/getallorder/, (r) => r.continue({ url: r.request().url().replace(/limit=\d+/, 'limit=100') })); await go('admin', '/manage-order'); await page.getByRole('row', { name: new RegExp(o.orderId) }).getByRole('button', { name: 'Manage', exact: true }).click(); await page.getByRole('button', { name: /Vendor, Parts/ }).click();
    await expect(page.getByText('1 from your stock')).toBeVisible(); await expect(page.getByText('₹13', { exact: true })).toBeVisible(); await expect(page.getByText(/₹100 discount on the whole bill/)).toBeVisible(); await page.getByText('Where the parts came from').scrollIntoViewIfNeeded(); await page.screenshot({ path: '.run/shots/fix-order.png' });
    await page.getByRole('button', { name: 'Record parts bought' }).click(); const d = page.getByRole('dialog', { name: /Parts bought for order/ }); await d.getByLabel('Bought').fill('2'); await expect(d.getByLabel(/Used on this bike/)).toHaveValue('1'); await expect(d.getByText('1 stays in stock')).toBeVisible();
});
test('website: the bill starts with the booked services and offers the saved ones', async ({ page, go }) => {
    const brands = await get('/api/admin/brands/getbrands'), honda = (Array.isArray(brands) ? brands : brands.brands).find((b) => b.brandName === 'Honda'), shine = honda.models.find((m) => m.name === 'Shine'), u = uniq();
    const make = async (name, price) => (await call('POST', '/api/admin/services', { targets: [{ brand: honda._id, models: [shine._id] }], name, price, estimatedMinutes: 30 })).services[0];
    const booked = await make('Booked ' + u, 299); await make('Labour ' + u, 150);
    const o = await newOrder({ serviceIds: [booked._id] }); expect(o.estimatedCost.total).toBe(299); await setStatus(o._id, 'Work Completed');
    await go('admin', `/generate-invoice-form/${o._id}`); const names = page.getByPlaceholder('Service or labour'); await expect(names).toHaveCount(1); await expect(names).toHaveValue('Booked ' + u);
    await page.getByRole('button', { name: 'Add Service' }).click(); await names.last().fill('Labour ' + u); await page.getByRole('option', { name: new RegExp('Labour ' + u) }).click(); await page.screenshot({ path: '.run/shots/fix-bill.png' });
    await page.getByRole('button', { name: /save|generate/i }).last().click(); await expect.poll(async () => (await get(`/api/admin/order/getorderbyid/${o._id}`)).total?.total).toBe(449);
});
test('a coupon stays when the bill is made again', async () => {
    const code = 'FIX' + Date.now(); await call('POST', '/api/admin/coupons/create', { code, discountType: 'flat', discountValue: 100 }); const items = [{ type: 'service', name: 'S', quantity: 1, price: 500 }];
    const r = await api('POST', '/api/admin/order/userorder', 'customer', { name: 'T', contactNo: '9876543210', address: 'x', city: 'PATNA', selectedBrand: 'Honda', selectedModel: 'Shine', cc: '125', services: ['General Service'], serviceType: 'Schedule Repair', preferredDate: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), preferredTime: '09:00 AM', coupon: code }); const o = ok(r).data;
    for (let i = 0; i < 2; i += 1) { await setStatus(o._id, 'Work Completed'); await bill(o._id, items, 500); expect((await get(`/api/admin/order/getorderbyid/${o._id}`)).total).toMatchObject({ total: 400, finalPayable: 400, couponDiscount: 100 }); }
});
