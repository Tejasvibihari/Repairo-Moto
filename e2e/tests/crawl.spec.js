// Opens every page of every role and fails on crashes, refused API calls, broken pictures, garbage text or sideways scroll.
import { test, expect } from '@playwright/test'; import fs from 'fs'; import { signIn } from '../support/app.js'; import { ADMIN, PUBLIC, STAFF, VENDOR, staffPages } from '../support/pages.js';
const jobs = [['public', PUBLIC()], ['admin', ADMIN()], ['vendor', VENDOR()], ...Object.keys(STAFF).map((r) => [r, staffPages(r)])];
fs.mkdirSync('.run/shots', { recursive: true });
for (const [role, pages] of jobs) for (const path of pages) test(`${role} ${path.replace(/[0-9a-f]{24}/, ':id')}`, async ({ page, context }) => {
    const bad = new Set(); await signIn(context, role);
    await page.route((u) => !['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http'), (r) => r.abort());
    page.on('pageerror', (e) => bad.add('CRASH ' + e.message.split('\n')[0].slice(0, 220)));
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/Failed to load resource|ERR_|non-serializable|WebSocket/.test(t)) bad.add('console: ' + t.replace(/%s/g, '').split('\n')[0].slice(0, 200)); });
    page.on('response', (r) => { if (r.url().includes(':5601') && r.status() >= 400 && !r.url().includes('socket.io') && !(role === 'public' && path.startsWith('/order/invoice/') && r.status() === 401)) bad.add(`${r.status()} ${r.request().method()} ${r.url().slice(21).replace(/[0-9a-f]{24}/g, ':id')}`); });
    await page.goto(path); await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(500);
    const look = () => page.evaluate(() => { const m = document.querySelector('main') || document.body, t = m.innerText, o = [];
        if (t.trim().length < 25) o.push('almost empty page'); for (const re of [/\bundefined\b/, /\bNaN\b/, /Invalid Date/, /\[object Object\]/, /\bnull\b/, /₹\s*₹/]) { const x = t.match(re); if (x) o.push('text "' + x[0] + '": ' + t.slice(Math.max(0, x.index - 30), x.index + 30).replace(/\n/g, ' | ')); }
        for (const g of document.images) if (g.complete && !g.naturalWidth && g.src && /localhost/.test(g.src) && g.loading !== 'lazy') o.push('broken picture ' + g.src.replace(/^https?:\/\/[^/]+/, '').replace(/[0-9a-f]{24}/, ':id')); return o; });
    (await look()).forEach((x) => bad.add(x)); const at = new URL(page.url()).pathname; if (at !== path) bad.add('sent to ' + at);
    const name = `${role}${path.replace(/[0-9a-f]{24}/, 'id').replace(/\W+/g, '-')}`; await page.screenshot({ path: `.run/shots/${name}.png` });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(350);
    const over = await page.evaluate(() => { const m = document.querySelector('main'); return Math.max(document.documentElement.scrollWidth - innerWidth, m ? m.scrollWidth - m.clientWidth : 0); }); if (over > 3) bad.add(`phone: page is ${over}px wider than the screen`);
    await page.screenshot({ path: `.run/shots/${name}-phone.png` });
    fs.mkdirSync('.run/crawl', { recursive: true }); fs.writeFileSync(`.run/crawl/${name}.json`, JSON.stringify({ role, path, bad: [...bad] }));
    expect([...bad], [...bad].join('\n')).toEqual([]);
});
