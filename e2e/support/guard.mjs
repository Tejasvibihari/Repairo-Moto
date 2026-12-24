// Loaded before the API. Nothing may leave this computer: no WhatsApp, e-mail, payments, push or maps.
import net from 'net'; import dns from 'dns'; import fs from 'fs';
const local = (h) => !h || ['localhost', '127.0.0.1', '::1'].includes(h);
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
    const o = Array.isArray(a[0]) ? a[0][0] : a[0]; const host = typeof o === 'object' ? o?.host : typeof a[1] === 'string' ? a[1] : null;
    if (!local(host)) { fs.appendFileSync('blocked.log', host + '\n'); process.nextTick(() => this.destroy(new Error('Blocked by tests: ' + host))); return this; }
    return connect.apply(this, a);
};
if (!/\/repairomoto_e2e$/.test(process.env.MONGO_URI || '')) { console.error('Tests only run on repairomoto_e2e'); process.exit(9); }
