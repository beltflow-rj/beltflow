/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2 (fundação): a Visão geral antes e depois, no computador e no celular, com
// os dados fictícios do seed. Só leitura: nada é enviado.
// Como usar, sempre contra o ambiente LOCAL:
//   1. npm run db:reset
//   2. npx next build && npx next start -p 3000    (app em http://localhost:3000)
//   3. node docs/design/v2-implementation/capture.mjs antes     (estado anterior ao v2)
//      node docs/design/v2-implementation/capture.mjs depois    (estado com o v2)
//   O primeiro argumento vira o prefixo dos arquivos.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const PREFIX = process.argv[2] ?? "depois";
const MENU = process.argv.includes("--menu");
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const MOBILE = {
  ...COMMON,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DESKTOP = { ...COMMON, viewport: { width: 1440, height: 960 } };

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
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log("ok", name);
}

const browser = await chromium.launch();
try {
  for (const [who, email] of [
    ["dono", "demo.dono@beltflow.test"],
    ["professor", "demo.professor@beltflow.test"],
    ["financeiro", "demo.financeiro@beltflow.test"],
  ]) {
    const desktop = await signIn(browser, email, DESKTOP);
    await desktop.goto(ACADEMY);
    await shot(desktop, `${PREFIX}-visao-geral-${who}-computador`);
    await desktop.context().close();

    const mobile = await signIn(browser, email, MOBILE);
    await mobile.goto(ACADEMY);
    await shot(mobile, `${PREFIX}-visao-geral-${who}-celular`);
    if (MENU && who === "dono") {
      await mobile.getByRole("button", { name: "Abrir menu" }).click();
      await mobile.getByRole("dialog").waitFor();
      await mobile.waitForTimeout(400);
      await shot(mobile, `${PREFIX}-menu-celular`, { fullPage: false });
    }
    await mobile.context().close();
  }
} finally {
  await browser.close();
}
