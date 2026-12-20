// Gera os PNGs das maquetes: node docs/design/certificado/capture.mjs
// Usa o Chromium do Playwright já instalado no projeto (npx playwright install chromium).
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "png");
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1300, height: 900 } });
for (const key of ["classic", "modern", "minimal"]) {
  await page.goto(pathToFileURL(join(here, `${key}.html`)).href);
  await page.waitForSelector("body[data-ready='1']");
  const results = await page.evaluate(() => window.CERT_RESULTS);
  for (const id of ["adulto", "infantil", "limite"]) {
    await page.locator(`#${id} svg.cert`).screenshot({ path: join(out, `${key}-${id}.png`) });
  }
  console.warn(key, JSON.stringify(results));
}
await browser.close();
