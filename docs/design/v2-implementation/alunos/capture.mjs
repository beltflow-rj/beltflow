/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2, frente Alunos: a lista, a ficha, o cadastro, a edição e a edição do
// responsável, antes e depois, no computador e no celular, com os dados fictícios do seed.
// Só leitura: o script só abre páginas, nunca envia formulário.
// Como usar, contra o ambiente LOCAL com o seed (app em http://localhost:3000):
//   node docs/design/v2-implementation/alunos/capture.mjs antes
//   node docs/design/v2-implementation/alunos/capture.mjs depois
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

/** Endereço da ficha do primeiro aluno da busca. */
async function studentHref(page, q) {
  await page.goto(`${ACADEMY}/students?q=${encodeURIComponent(q)}`);
  return page.getByRole("main").getByRole("listitem").first().getByRole("link").getAttribute("href");
}

const browser = await chromium.launch();
try {
  for (const [device, options] of [
    ["computador", DESKTOP],
    ["celular", MOBILE],
  ]) {
    const page = await signIn(browser, "demo.dono@beltflow.test", options);
    // Eduarda: menor com responsável vinculado (ficha completa). 0001: adulto com aulas.
    const minor = await studentHref(page, "eduarda");
    const adult = await studentHref(page, "0001");

    await page.goto(`${ACADEMY}/students`);
    await shot(page, `${PREFIX}-lista-dono-${device}`);
    await page.goto(`${ACADEMY}/students?q=zzzz-sem-aluno`);
    await shot(page, `${PREFIX}-lista-vazia-${device}`);
    await page.goto(`${BASE}${adult}`);
    await shot(page, `${PREFIX}-ficha-adulto-dono-${device}`);
    await page.goto(`${BASE}${minor}`);
    await shot(page, `${PREFIX}-ficha-menor-dono-${device}`);
    const guardian = await page
      .getByRole("link", { name: /^Editar Responsável/ })
      .first()
      .getAttribute("href");
    await page.goto(`${ACADEMY}/students/new`);
    await shot(page, `${PREFIX}-cadastro-${device}`);
    await page.goto(`${BASE}${adult}/edit`);
    await shot(page, `${PREFIX}-edicao-${device}`);
    await page.goto(`${BASE}${guardian}`);
    await shot(page, `${PREFIX}-responsavel-${device}`);
    await page.context().close();

    // Financeiro: a ficha sem observações, sem foto e sem ações de edição.
    const financial = await signIn(browser, "demo.financeiro@beltflow.test", options);
    await financial.goto(`${BASE}${adult}`);
    await shot(financial, `${PREFIX}-ficha-adulto-financeiro-${device}`);
    await financial.context().close();
  }
} finally {
  await browser.close();
}
