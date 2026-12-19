/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2, frente Financeiro: a tela Financeiro, os Planos e o Painel da academia na
// Visão geral, no computador e no celular, com os dados fictícios do seed. Só leitura: o script
// só abre páginas e rola; não clica em nada que emita, pague ou salve.
// Como usar, contra o servidor LOCAL já no ar (http://localhost:3000, com o seed):
//   node docs/design/v2-implementation/financeiro/capture.mjs antes
//   node docs/design/v2-implementation/financeiro/capture.mjs depois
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
async function shot(page, name) {
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  console.log("ok", name);
}

const PAGES = [
  ["financeiro", `${ACADEMY}/finance`],
  ["planos", `${ACADEMY}/finance/plans`],
  ["visao-geral", ACADEMY],
];

const browser = await chromium.launch();
try {
  for (const [who, email, pages] of [
    ["dono", "demo.dono@beltflow.test", PAGES],
    ["admin", "demo.admin@beltflow.test", PAGES.slice(0, 1)],
  ]) {
    for (const [device, options] of [
      ["computador", DESKTOP],
      ["celular", MOBILE],
    ]) {
      const page = await signIn(browser, email, options);
      for (const [name, url] of pages) {
        await page.goto(url);
        await shot(page, `${PREFIX}-${name}-${who}-${device}`);
      }
      await page.context().close();
    }
  }
} finally {
  await browser.close();
}
