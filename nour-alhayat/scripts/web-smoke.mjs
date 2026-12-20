import { chromium } from 'playwright';

const target = process.env.WEB_URL || 'https://zatar-xu.github.io/nour-alhayat/';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ar-EG' });
const consoleErrors = [];
const pageErrors = [];
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
page.on('pageerror', (error) => pageErrors.push(error.message));
try {
  const response = await page.goto(target, { waitUntil: 'networkidle', timeout: 45_000 });
  if (!response || !response.ok()) throw new Error(`Web entry HTTP ${response?.status() ?? 'no response'}`);
  await page.waitForTimeout(1500);
  const root = page.locator('#root');
  if (await root.count() !== 1) throw new Error('React root is missing');
  if ((await root.innerText()).trim().length < 10) throw new Error('React root is empty');
  if (consoleErrors.length || pageErrors.length) throw new Error(JSON.stringify({ consoleErrors, pageErrors }));
  console.log(`Web smoke passed: ${target}; root text=${(await root.innerText()).trim().slice(0, 100)}`);
} finally { await browser.close(); }

