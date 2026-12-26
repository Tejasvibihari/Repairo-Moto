// Parts inventory on the website, as admin, manager and mechanic.
import { test, expect, uniq } from '../support/ui.js'; import { api, seed } from '../support/app.js';
const I = seed().ids, INV = '/api/admin/inventory', shot = (page, n) => page.screenshot({ path: `.run/shots/${n}.png` });
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const newOrder = async () => (await api('POST', '/api/admin/order/manualorder', 'admin', { name: 'Web Stock', contactNo: '9812345678', city: 'PATNA', address: '1 Road', selectedBrand: 'Honda', selectedModel: 'Shine', cc: '125', services: ['General Service'], serviceType: 'Schedule Repair', preferredDate: today, preferredTime: '09:00 AM - 11:00 AM' })).body.data;
const stockOf = async (name) => (await api('GET', `${INV}/parts?q=${encodeURIComponent(name)}`, 'admin')).body.parts[0];
const makePart = async (name, over = {}) => (await api('POST', `${INV}/parts`, 'admin', { name, sellPrice: 100, quantity: 5, unitCost: 60, location: 'A1', ...over })).body.part;
const openOrder = async (page, go, order, role = 'admin') => { await page.route(/getallorder/, (r) => r.continue({ url: r.request().url().replace(/limit=\d+/, 'limit=60') })); await go(role, role === 'admin' ? '/manage-order' : '/employee/manager-orders'); await page.getByRole('row', { name: new RegExp(order.orderId) }).getByRole('button', { name: 'Manage', exact: true }).click(); await page.getByRole('button', { name: /Vendor, Parts/ }).click(); };

test('admin adds a part, corrects the count and reads its history', async ({ page, go }) => {
    const name = 'Chain kit ' + uniq(); await go('admin', '/inventory'); await page.getByRole('button', { name: 'Add a part', exact: true }).click();
    const d = page.getByRole('dialog'); await d.getByLabel('Name', { exact: true }).fill(name); await d.getByLabel(/Selling price/).fill('900'); await d.getByLabel('In stock now').fill('4'); await d.getByLabel(/cost you/).fill('600');
    await d.getByLabel('Brand', { exact: true }).selectOption('Honda'); await d.getByRole('button', { name: 'Add bike' }).click(); await shot(page, 'part-form'); await d.getByRole('button', { name: 'Save part' }).click(); await expect(d).toBeHidden();
    await page.getByPlaceholder(/Search by name/).fill(name); await expect(page.getByRole('row')).toHaveCount(2); await page.getByRole('button', { name: 'Correct stock: ' + name }).click();
    await d.getByLabel(/Counted/).fill('3'); await d.getByLabel('Why').fill('1 damaged'); await d.getByRole('button', { name: 'Correct stock' }).click(); await expect(d).toBeHidden(); await expect(page.getByRole('row').last()).toContainText('3 pcs');
    await page.getByRole('button', { name: 'History: ' + name }).click(); await expect(d).toContainText('1 damaged'); await shot(page, 'history');
});
test('admin records parts for an order; the unused one stays in stock', async ({ page, go }) => {
    const u = uniq(), name = 'Shocker ' + u, o = await newOrder(); await api('PUT', `${INV}/vendors/${I.vendor}`, 'admin', { partsDiscount: 20 });
    await openOrder(page, go, o); await page.getByRole('button', { name: 'Record parts bought' }).click(); const d = page.getByRole('dialog', { name: /Parts bought for order/ });
    await d.locator('select').first().selectOption(I.vendor); await d.getByLabel('Part 1', { exact: true }).fill(name); await d.getByLabel('Bought').fill('2'); await d.getByLabel(/Used on this bike/).fill('1'); await d.getByLabel(/MRP of one/).fill('500');
    await expect(d.getByLabel(/Our price/)).toHaveValue('400'); await expect(d).toContainText('1 stays in stock'); await shot(page, 'purchase-form'); await d.getByRole('button', { name: 'Save purchase' }).click(); await expect(d).toBeHidden();
    await expect(page.getByText(`Not used, now in your stock: ${name} (1)`)).toBeVisible(); await expect(page.getByText('Expected profit')).toBeVisible(); await shot(page, 'order-parts');
    expect((await stockOf(name)).quantity).toBe(1);
    await page.getByRole('button', { name: 'Change parts' }).click(); await page.getByLabel('Remove part 1').click(); await page.getByRole('button', { name: 'Save parts' }).click(); await expect(page.getByText('No parts on this order yet.')).toBeVisible(); expect((await stockOf(name)).quantity).toBe(2);
});
test('bill form: choose from stock, bill it, and see the profit', async ({ page, go }) => {
    const name = 'Air filter ' + uniq(), o = await newOrder(); await makePart(name); await api('PUT', `/api/admin/order/force-update-status/${o._id}`, 'admin', { status: 'Work Completed' });
    await go('admin', `/generate-invoice-form/${o._id}`); await page.getByRole('button', { name: /add part/i }).click(); await page.getByPlaceholder('Part name').last().fill(name.slice(0, 14)); await page.getByRole('option', { name: new RegExp(name) }).click(); await expect(page.getByText('From stock')).toBeVisible(); await shot(page, 'bill');
    await page.getByRole('button', { name: /save|generate/i }).last().click(); await expect.poll(async () => (await stockOf(name)).quantity).toBe(4);
    await page.goto('/inventory?tab=profit'); await page.getByLabel('Period').selectOption('today'); await expect(page.getByRole('cell', { name }).first()).toBeVisible(); await page.screenshot({ path: '.run/shots/profit.png', fullPage: true });
});
test('manual invoice: a part from stock leaves the stock', async ({ page, go }) => {
    const name = 'Spark plug ' + uniq(); await makePart(name); await go('telecaller', '/employee/invoices/create'); await page.getByRole('button', { name: /add part/i }).first().click();
    const d = page.getByRole('dialog'); await d.getByPlaceholder(/Brake Pad/).fill(name.slice(0, 15)); await page.getByRole('option', { name: new RegExp(name) }).click(); await expect(d.getByText('From stock')).toBeVisible(); await expect(d.locator('input[type=number]').nth(1)).toHaveValue('100'); await shot(page, 'manual');
});
test('mechanic chooses a part from stock and sees no cost', async ({ page, go }) => {
    const name = 'Brake wire ' + uniq(); await makePart(name); await go('mechanic', '/employee/all-booking'); await page.getByRole('button', { name: 'Edit parts' }).first().click(); await page.getByRole('button', { name: 'Add Another Part' }).click(); await page.getByPlaceholder('Part name').last().fill(name.slice(0, 15));
    await page.getByRole('option', { name: new RegExp(name) }).click(); await shot(page, 'mechanic'); await page.getByRole('button', { name: 'Save Changes' }).click(); await expect.poll(async () => (await stockOf(name)).quantity).toBe(4);
});
test('manager sees stock and purchases, not the profit', async ({ page, go }) => { await go('manager', '/employee/inventory'); await expect(page.getByRole('button', { name: 'Purchases', exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Profit', exact: true })).toHaveCount(0); await expect(page.getByRole('table')).toBeVisible(); await shot(page, 'stock'); });
test('purchases, vendors and a phone screen', async ({ page, go }) => { await api('POST', `${INV}/purchases`, 'admin', { vendorId: I.vendor, lines: [{ name: 'Lamp ' + uniq(), quantity: 2, mrp: 90, cost: 60 }] }); await go('admin', '/inventory?tab=purchases'); await expect(page.getByText('Vendor not paid', { exact: true }).first()).toBeVisible(); await shot(page, 'purchases'); await page.getByRole('button', { name: 'Vendor discounts' }).click(); await expect(page.getByLabel('Discount of Vikas Auto Parts')).toBeVisible(); await shot(page, 'vendors');
    await page.setViewportSize({ width: 390, height: 800 }); for (const t of ['stock', 'purchases', 'vendors', 'profit']) { await page.goto('/inventory?tab=' + t); await page.waitForTimeout(900); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), t).toBeLessThanOrEqual(0); await shot(page, 'phone-' + t); } });
