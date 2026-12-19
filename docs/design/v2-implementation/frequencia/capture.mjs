/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2, frente "Turmas e Frequência": a tela Frequência (hoje e ontem), a
// chamada de uma aula, a lista de turmas, a página de uma turma e o cadastro, no computador e no
// celular, com os dados fictícios do seed. Só leitura: nenhuma marcação, nenhum envio de
// formulário (a chamada é só aberta e fotografada).
// Como usar, contra o ambiente LOCAL já no ar (http://localhost:3000, com o seed):
//   node docs/design/v2-implementation/frequencia/capture.mjs antes
//   node docs/design/v2-implementation/frequencia/capture.mjs depois
// O primeiro argumento vira o prefixo dos arquivos.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const PREFIX = process.argv[2] ?? "depois";
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const MOBILE = {
  ...COMMON,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DESKTOP = { ...COMMON, viewport: { width: 1440, height: 960 } };

/** Data (AAAA-MM-DD) de `daysAgo` dias atrás no fuso da academia. */
function academyDate(daysAgo) {
  const date = new Date(Date.now() - daysAgo * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(date);
}

async function signIn(browser, email, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

/** Captura a página inteira; avisa se ela rola na horizontal (largura maior que a janela). */
async function shot(page, name, { fullPage = true } = {}) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log("ok", name);
}

/** Primeiro link de chamada (/attendance/<uuid>) da página aberta, ou null. */
async function firstRollHref(page) {
  const link = page.locator('main a[href*="/attendance/"]').first();
  return (await link.count()) > 0 ? link.getAttribute("href") : null;
}

async function run(page, device, who) {
  const tag = (name) => `${PREFIX}-${name}-${who}-${device}`;
  await page.goto(`${ACADEMY}/attendance`);
  await shot(page, tag("frequencia-hoje"));
  const todayRoll = await firstRollHref(page);

  await page.goto(`${ACADEMY}/attendance?date=${academyDate(1)}`);
  await shot(page, tag("frequencia-ontem"));
  const yesterdayRoll = await firstRollHref(page);

  if (who === "dono") {
    if (yesterdayRoll) {
      await page.goto(`${BASE}${yesterdayRoll}`);
      await shot(page, tag("chamada-fechada"));
    }
    if (todayRoll && todayRoll !== yesterdayRoll) {
      await page.goto(`${BASE}${todayRoll}`);
      await shot(page, tag("chamada-hoje"));
    }
    await page.goto(`${ACADEMY}/classes`);
    await shot(page, tag("turmas"));
    const classHref = await page
      .locator('main a[href*="/classes/"]:not([href$="/new"])')
      .first()
      .getAttribute("href");
    if (classHref) {
      await page.goto(`${BASE}${classHref}`);
      await shot(page, tag("turma"));
    }
    await page.goto(`${ACADEMY}/classes/new`);
    await shot(page, tag("nova-turma"));
  }
}

const browser = await chromium.launch();
try {
  for (const [who, email] of [
    ["dono", "demo.dono@beltflow.test"],
    ["professor", "demo.professor@beltflow.test"],
  ]) {
    for (const [device, options] of [
      ["computador", DESKTOP],
      ["celular", MOBILE],
    ]) {
      const page = await signIn(browser, email, options);
      await run(page, device, who);
      await page.context().close();
    }
  }
} finally {
  await browser.close();
}
