import { chromium } from 'playwright';
const [url, out, exe] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: exe, headless: true });
const page = await b.newPage();
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.pdf({ path: out, printBackground: true, format: 'A4', margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
await b.close();
console.log('pdf done:', out);
