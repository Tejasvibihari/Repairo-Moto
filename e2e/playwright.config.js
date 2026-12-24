import { defineConfig } from '@playwright/test'; import fs from 'fs'; import path from 'path';
const local = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe');
export default defineConfig({ testDir: 'tests', timeout: 60000, workers: 4, fullyParallel: true, reporter: [['./support/reporter.js'], ['json', { outputFile: '.run/results.json' }]],
    use: { baseURL: 'http://localhost:5198', viewport: { width: 1366, height: 850 }, actionTimeout: 6000, screenshot: 'only-on-failure', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ...(fs.existsSync(local) && { executablePath: local }) } } });
