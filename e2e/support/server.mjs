// Real API (server/index.js) in a temporary folder with a throwaway database. Usage: node support/server.mjs
import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), run = path.join(here, '..', '.run');
fs.mkdirSync(path.join(run, 'uploads'), { recursive: true }); fs.writeFileSync(path.join(run, 'blocked.log'), '');
const env = { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP, MONGO_URI: 'mongodb://127.0.0.1:27017/repairomoto_e2e', PORT: '5601',
    ADMIN_JWT_SECRET: 'e2e-admin', EMPLOYEE_JWT_SECRET: 'e2e-employee', USER_JWT_SECRET: 'e2e-user', VENDOR_JWT_SECRET: 'e2e-vendor', OTP_SECRET: 'e2e-otp', RAZORPAY_API_KEY: 'rzp_test_e2e', RAZORPAY_KEY_SECRET: 'dummy-secret', WHATSAPP_OTP_DEV_LOG: 'true', FRONTEND_URL: 'http://localhost:5198' };
const seed = spawn(process.execPath, [path.join(here, 'seed.mjs')], { cwd: run, env, stdio: 'inherit' });
seed.on('exit', (c) => { if (c) process.exit(c);
    const log = fs.openSync(path.join(run, 'api.log'), 'w');
    const api = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'guard.mjs')).href, path.join(here, '..', '..', 'server', 'index.js')], { cwd: run, env, stdio: ['ignore', log, log] });
    api.on('exit', (code) => { console.log('API stopped', code); process.exit(code || 1); }); process.on('exit', () => api.kill()); process.on('SIGTERM', () => process.exit()); process.on('SIGINT', () => process.exit()); });
setInterval(() => {}, 1e6);
