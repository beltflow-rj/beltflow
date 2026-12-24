// Junta as prévias de preview.mjs numa imagem só: node docs/design/temas/compare.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const src = (name) =>
  `data:image/png;base64,${readFileSync(path.join(OUT, `${name}.png`), "base64")}`;
const rows = [
  ["claro", "Claro"],
  ["escuro", "Escuro"],
  ["azul", "Azul (o que você vê hoje)"],
].map(
  ([id, label]) => `<section><h2>${label}</h2><div>
    <img src="${src(`${id}-visao-geral`)}" width="860"><img src="${src(`${id}-financeiro`)}" width="860">
    <img src="${src(`${id}-celular`)}" height="538"></div></section>`,
);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2100, height: 900 } });
await page.setContent(`<style>body{margin:32px;background:#c9ced6;font:600 26px system-ui;color:#0e1726}
  section{margin-bottom:28px}h2{margin:0 0 12px;font-size:28px}div{display:flex;gap:20px}
  img{border-radius:12px;display:block}</style>${rows.join("")}`);
await page.screenshot({ path: path.join(OUT, "comparacao.png"), fullPage: true });
await browser.close();
