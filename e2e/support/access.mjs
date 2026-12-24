// Every protected endpoint (read from the route files) as every role and signed out. Empty bodies / unknown ids, so nothing real changes.
import fs from 'fs'; import { api, seed } from './app.js';
const R = '../server/Routes/', idx = fs.readFileSync('../server/index.js', 'utf8'), perms = await import('../../server/Utils/permissions.js').catch(() => null);
const file = {}; for (const f of fs.readdirSync(R)) file[f] = fs.readFileSync(R + f, 'utf8');
const mounts = [...idx.matchAll(/app\.use\(["']([^"']+)["'],\s*(\w+)\)/g)].map(([, base, v]) => { const m = idx.match(new RegExp(`import[^;]*\\b${v}\\b[^;]*from\\s*["']\\.\\/Routes\\/([^"']+)["']`)); return m && [base.replace(/\/$/, ''), m[1], v]; }).filter(Boolean);
const roles = [null, 'customer', 'vendor', 'mechanic', 'delivery', 'telecaller', 'employee', 'washer', 'office', 'manager', 'opsmanager', 'admin'], me = seed();
const perm = Object.fromEntries(Object.entries(me.roles).map(([k, r]) => [k, r.employee?.access?.permissions || []]));
const rows = []; let n = 0;
for (const [base, f, v] of mounts) { const t = file[f].replace(/\/\/.*$/gm, ''); const all = [...t.matchAll(/router\.use\(([\s\S]*?)\);/g)].map((m) => m[1]).join(' ');
  for (const m of t.matchAll(/(\w+)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]*)["'`]\s*,([\s\S]*?)\);/g)) { const guard = all + m[4], need = [...guard.matchAll(/(?:requirePermission|staffNeeds)\(([^)]*)\)/g)].flatMap((x) => [...x[1].matchAll(/'([^']+)'/g)].map((y) => y[1]));
    const p = base + m[3].replace(/:\w+/g, '000000000000000000000000'); if (/debug|webhook|signout|signin|signup|sign-in|sign-up|otp|forgot|reset-password/i.test(p)) continue; n++;
    const got = await Promise.all(roles.map(async (r) => { const x = await api(m[2].toUpperCase(), p, r, m[2] === 'get' || m[2] === 'delete' ? undefined : {}).catch(() => ({ status: 0 })); return x.status; }));
    rows.push({ m: m[2], p: base + m[3], need, admin: /requireAdminRole/.test(guard), open: got[0] !== 401 && got[0] !== 403, got: Object.fromEntries(roles.map((r, i) => [r || 'none', got[i]])) }); } }
fs.writeFileSync('.run/access.json', JSON.stringify(rows)); console.log(n, 'endpoints x', roles.length);
console.log('\nOPEN WITHOUT SIGN-IN'); rows.filter((r) => r.open).forEach((r) => console.log(r.m, r.p, r.got.none));
console.log('\nMISMATCH role/permission'); for (const r of rows.filter((x) => x.need.length)) for (const k of roles.slice(1)) { const s = r.got[k], inn = s !== 401 && s !== 403, want = k === 'admin' || r.need.some((q) => perm[k].includes(q)); if (inn !== want && !(k === 'customer' || k === 'vendor') || (inn && ['customer', 'vendor'].includes(k))) console.log(k, r.m, r.p, s, r.need.join('|')); }
console.log('\nADMIN ONLY reached by others'); rows.filter((r) => r.admin).forEach((r) => roles.slice(0, -1).forEach((k) => { const s = r.got[k || 'none']; if (s !== 401 && s !== 403) console.log(k, r.m, r.p, s); }));
console.log('\n500s'); rows.forEach((r) => { const b = Object.entries(r.got).filter(([, s]) => s >= 500 || s === 0); if (b.length) console.log(r.m, r.p, b.map((x) => x.join(':')).join(' ').slice(0, 90)); });
