import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svgPath = path.join(ROOT, 'src/assets/icon.svg');
const outDir = path.join(ROOT, 'src/assets/icons');
fs.mkdirSync(outDir, { recursive: true });
const svg = fs.readFileSync(svgPath, 'utf8');
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

const browser = await chromium.launch();
for (const size of [16, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent"><img src="${dataUrl}" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px"></body></html>`
  );
  await page.screenshot({ path: path.join(outDir, `icon${size}.png`), omitBackground: true });
  await page.close();
}
await browser.close();
console.log('Generated icons in src/assets/icons/');
