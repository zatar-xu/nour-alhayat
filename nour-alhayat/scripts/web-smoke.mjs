import { chromium } from 'playwright';

const target = process.env.WEB_URL || 'https://zatar-xu.github.io/nour-alhayat/';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'ar-EG' });
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('requestfailed', (request) => failedRequests.push(`${request.method()} ${request.url()} :: ${request.failure()?.errorText || 'failed'}`));
try {
  const response = await page.goto(target, { waitUntil: 'networkidle', timeout: 45_000 });
  if (!response || !response.ok()) throw new Error(`Web entry HTTP ${response?.status() ?? 'no response'}`);
  await page.waitForTimeout(1500);
  const root = page.locator('#root');
  if (await root.count() !== 1) throw new Error('React root is missing');
  const rootText = (await root.innerText()).trim();
  if (rootText.length < 10) throw new Error(JSON.stringify({ message: 'React root is empty', consoleErrors, pageErrors, failedRequests, body: (await page.locator('body').innerText()).slice(0, 500), html: (await page.content()).slice(-2000) }));
  if (consoleErrors.length || pageErrors.length || failedRequests.length) throw new Error(JSON.stringify({ consoleErrors, pageErrors, failedRequests }));
  console.log(`Web smoke passed: ${target}; root text=${(await root.innerText()).trim().slice(0, 100)}`);
  for (const route of ['/bible', '/agpeya', '/hymns', '/mixer', '/settings']) {
    consoleErrors.length = 0; pageErrors.length = 0; failedRequests.length = 0;
    await page.goto(new URL(`.${route}`, target).href, { waitUntil: 'networkidle', timeout: 45_000 });
    await page.waitForTimeout(700);
    const text = (await page.locator('#root').innerText()).trim();
    if (text.length < 10 || consoleErrors.length || pageErrors.length || failedRequests.length) {
      throw new Error(JSON.stringify({ route, text: text.slice(0, 200), consoleErrors, pageErrors, failedRequests }));
    }
    console.log(`Route smoke passed: ${route}; text=${text.slice(0, 80)}`);
  }
} finally { await browser.close(); }

