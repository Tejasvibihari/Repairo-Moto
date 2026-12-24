import { test as base, expect } from '@playwright/test'; import { signIn } from './app.js';
export { expect };
export const png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
/** `go(role, path)` opens a page signed in as a role; crashes on the page fail the test; third-party sites are blocked. */
export const test = base.extend({ go: async ({ page, context }, use) => { const crash = [];
    page.on('pageerror', (e) => crash.push(e.message.split('\n')[0])); await page.route((u) => !['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http'), (r) => r.abort());
    page.on('dialog', (d) => d.accept()); await use(async (role, path) => { if (role) await signIn(context, role); await page.goto(path); }); expect(crash.filter((x) => x !== 'Event'), 'page crashed').toEqual([]); } });
export const uniq = () => String(Date.now()).slice(-7) + Math.floor(Math.random() * 90 + 10);
export const field = (page, label) => page.locator('label', { hasText: label }).locator('input,select,textarea').or(page.locator('div:has(> label)', { hasText: label }).locator('input,select,textarea')).first();
