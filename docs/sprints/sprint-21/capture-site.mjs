/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 21d: as telas do app na página de vendas (public/brand/telas) e a imagem de compartilhamento.
// Só leitura, contra o app LOCAL com o seed (Academia Demo, dados fictícios). Olhe as imagens antes de commitar:
// o banco local guarda também o que os testes criaram.
//   node docs/sprints/sprint-21/capture-site.mjs http://localhost:3131
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = process.argv[2] ?? "http://localhost:3131";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Só no local.");
const A = "/app/academia-demo";
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 740 };

const browser = await chromium.launch();

async function session(email, viewport, deviceScaleFactor) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("BeltFlow2026");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

/** Grava a parte à vista. */
async function shoot(page, url, name, width) {
  await page.goto(BASE + url);
  await page.waitForLoadState("networkidle");
  const png = await page.screenshot({ animations: "disabled" });
  const out = path.join(ROOT, "public/brand/telas", `${name}.webp`);
  const { size } = await sharp(png).resize({ width }).webp({ quality: 82 }).toFile(out);
  console.log(name, `${Math.round(size / 1024)} KB`, url);
}

const desk = await session("demo.dono@beltflow.test", DESKTOP, 2);
await shoot(desk, `${A}/graduation`, "graduacoes", 1600);

const phone = await session("demo.dono@beltflow.test", PHONE, 2);
await shoot(phone, `${A}/finance/overdue`, "atrasados", 780);
// A turma infantil do seed, já fechada: o dono ainda corrige, e os botões aparecem. Fora da véspera e do Natal.
await phone.goto(`${BASE}${A}/classes`);
await phone
  .getByRole("link", { name: /Kids — 6 a 11 anos/ })
  .first()
  .click();
await phone.waitForURL(/\/classes\/[0-9a-f-]{36}$/);
const roll = await phone
  .locator('main li a[href*="/attendance/"]')
  .filter({ hasNotText: /2[45]\/12|2[45] de dezembro/ })
  .first()
  .getAttribute("href");
await shoot(phone, roll, "chamada", 780);

// O alto da página no celular: a mesma tela Graduações, na altura em que o cartão de destaque cabe inteiro.
await phone.setViewportSize({ width: 390, height: 590 });
await shoot(phone, `${A}/graduation`, "graduacoes-celular", 780);

const student = await session("demo.aluno@beltflow.test", PHONE, 2);
await shoot(student, "/portal/academia-demo/graduacao", "portal", 780);

// A imagem de compartilhamento: 1200 × 630, em PNG (o WhatsApp não mostra WebP em todo aparelho).
const data = (file, type) =>
  `data:${type};base64,${readFileSync(path.join(ROOT, file)).toString("base64")}`;
const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.setContent(`<style>
  @font-face { font-family: M; font-weight: 200 800; src: url(${data("brand/fonts/Manrope-Variable-latin.woff2", "font/woff2")}); }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #f3f7fd; color: #0e1726; font: 800 66px/1.06 M; letter-spacing: -0.03em; }
  .logo { position: absolute; left: 64px; top: 64px; height: 58px; }
  p { position: absolute; left: 64px; bottom: 64px; margin: 0; width: 500px; }
  .screen { position: absolute; left: 610px; top: 64px; width: 960px; border-radius: 24px; border: 1px solid #dfe6f0; box-shadow: 0 24px 60px -24px rgb(14 23 38 / 0.35); }
</style>
<img class="logo" src="${data("public/brand/beltflow-logo-azul.svg", "image/svg+xml")}">
<p>Menos burocracia. Mais Jiu-Jitsu.</p>
<img class="screen" src="${data("public/brand/telas/graduacoes.webp", "image/webp")}">`);
await card.evaluate(() => document.fonts.ready);
await card.waitForTimeout(300);
await sharp(await card.screenshot())
  .png({ palette: true, quality: 90 })
  .toFile(path.join(ROOT, "public/brand/beltflow-compartilhar.png"));
console.log("beltflow-compartilhar.png");
await browser.close();
