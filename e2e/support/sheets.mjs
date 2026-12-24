import { chromium } from '@playwright/test'; import cfg from '../playwright.config.js'; import fs from 'fs'; import path from 'path';
const b = await chromium.launch(cfg.use.launchOptions), p = await b.newPage({ viewport: { width: 1980, height: 800 } });
const all = fs.readdirSync('.run/shots'); const g = (r, ph) => all.filter((f) => f.startsWith(r + '-') && f.endsWith('-phone.png') === !!ph).sort();
const sheet = async (n, out, w = 654, a = 'auto') => { await p.goto('file:///' + path.resolve('.run/shots/' + n[0]).replace(/\\/g, '/')); fs.writeFileSync('.run/s.html', `<body style="margin:0;display:flex;flex-wrap:wrap;font:13px Arial;color:red">${n.map((f) => `<div style="width:${w}px;margin:2px">${f.slice(0, -4)}<img src="shots/${f}" style="width:100%;border:1px solid #999;display:block"></div>`).join('')}`); await p.goto('file:///' + path.resolve('.run/s.html').replace(/\\/g, '/')); await p.screenshot({ path: `.run/${out}.jpg`, type: 'jpeg', quality: 80, fullPage: true }); };
const a = g('admin'); for (let i = 0; i < a.length; i += 9) await sheet(a.slice(i, i + 9), 'A' + i / 9);
await sheet([...g('vendor'), ...g('mechanic'), ...g('employee')], 'V0'); await sheet(g('telecaller'), 'T0');
await sheet([...g('opsmanager').filter((f) => /manage-order|invoice\.|generate|manager-orders|-model/.test(f)), ...g('office').filter((f) => /blog|area|vendor|all-user/.test(f))], 'M0');
await sheet(g('public').filter((f) => !/policy|terms/.test(f)), 'P0');
const ph = g('admin', 1); for (let i = 0; i < ph.length; i += 18) await sheet(ph.slice(i, i + 18), 'H' + i / 18, 215); await sheet([...g('public', 1).filter((f) => !/policy|terms/.test(f)), ...g('vendor', 1)], 'H2', 215); await sheet([...g('telecaller', 1), ...g('mechanic', 1)], 'H3', 215); await b.close();
