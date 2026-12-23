// Gera os PDFs dos guias a partir dos HTML desta pasta.
// Uso, da raiz do repositório: node docs/guides/render.mjs
// Só um deles: node docs/guides/render.mjs guia-portal
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv[2];
const files = readdirSync(here).filter(
  (name) => name.endsWith(".html") && (!only || name === `${only}.html`),
);
if (files.length === 0) {
  console.error(`Não achei o guia ${only}.`);
  process.exit(1);
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const file of files) {
    await page.goto(pathToFileURL(path.join(here, file)).href, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    // Para antes de gerar um PDF com texto cortado, imagem que falta ou fonte errada.
    const problems = await page.evaluate(async () => {
      await document.fonts.ready;
      const found = [];
      if (![...document.fonts].some((font) => font.status === "loaded")) found.push("fonte");
      for (const img of document.images) if (!img.naturalWidth) found.push(`imagem ${img.src}`);
      document.querySelectorAll(".page").forEach((sheet, index) => {
        const limit = sheet.querySelector("footer").getBoundingClientRect().top;
        const body = [...sheet.children].filter((el) => el.tagName !== "FOOTER");
        const over = Math.max(...body.map((el) => el.getBoundingClientRect().bottom)) - limit;
        if (over > 0) found.push(`página ${index + 1} passa ${Math.ceil(over)} px do rodapé`);
      });
      return found;
    });
    if (problems.length > 0) {
      console.error(`${file}: ${problems.join("; ")}`);
      process.exitCode = 1;
      continue;
    }
    const pdf = file.replace(/\.html$/, ".pdf");
    await page.pdf({ path: path.join(here, pdf), preferCSSPageSize: true, printBackground: true });
    console.warn(`${pdf} pronto`);
  }
} finally {
  await browser.close();
}
