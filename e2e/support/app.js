import fs from 'fs';
export const seed = () => JSON.parse(fs.readFileSync('.run/seed.json', 'utf8')); export const API = 'http://localhost:5601';
const j = JSON.stringify, meta = '{"version":-1,"rehydrated":true}';
/** localStorage of a signed-in browser, the same way redux-persist stores it. */
export const session = (role) => { const s = seed(), r = s.roles[role]; if (!r) return null; const none = { adminToken: null, userToken: null, employeeToken: null, vendorToken: null };
    if (role === 'admin') return j({ auth: j({ ...none, adminToken: r.token }), admin: j({ admin: { token: r.token, user: { id: s.ids.admin, firstName: 'Asha', lastName: 'Admin', email: r.email, role: 'admin' } }, isAuthenticated: true }), _persist: meta });
    if (role === 'vendor') return j({ auth: j({ ...none, vendorToken: r.token }), vendorAuth: j({ vendor: r.vendor, isAuthenticated: true }), _persist: meta });
    return j({ auth: j({ ...none, employeeToken: r.token }), employeeAuth: j({ employee: r.employee, isAuthenticated: true }), _persist: meta }); };
export const signIn = async (context, role) => { const v = session(role); await context.addInitScript((x) => { if (x && !sessionStorage.getItem('e2e')) { localStorage.clear(); localStorage.setItem('persist:root', x); sessionStorage.setItem('e2e', '1'); } }, v); };
export const api = async (method, path, role, body) => { const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(role && { Authorization: 'Bearer ' + seed().roles[role].token }) }, body: body && j(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
