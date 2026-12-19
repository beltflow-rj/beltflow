/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas das telas da Sprint 02 para o relatório (esta pasta), com os dados fictícios do seed e
// dos testes E2E (a ficha usada é a do primeiro "Aluno E2E"). Como usar, contra o ambiente LOCAL:
//   1. npm run db:reset e npm run test:e2e    (seed mais os alunos criados pelos testes)
//   2. npm run build && npm run start    (app em http://localhost:3000)
//   3. node docs/sprints/sprint-02/capture.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const out = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;

async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("BeltFlow2026");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function shot(page, name, url) {
  if (url) await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log("ok", name);
}

const browser = await chromium.launch();
const common = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };

// Dono, desktop claro.
const desk = await browser.newContext({
  ...common,
  viewport: { width: 1280, height: 900 },
  colorScheme: "light",
});
let page = await desk.newPage();
await login(page, "demo.dono@beltflow.test");
await page.goto(`${ACADEMY}/students?q=${encodeURIComponent("Aluno E2E")}`);
const recordHref = await page
  .getByRole("main")
  .getByRole("listitem")
  .first()
  .getByRole("link")
  .getAttribute("href");
const record = `${BASE}${recordHref}`;
await shot(page, "d03-ficha-dono", record);
await page.goto(`${ACADEMY}/students/new`);
await page.getByLabel("Data de nascimento").fill("2016-01-15");
await shot(page, "d04-cadastro-menor");
await shot(page, "d05-professores", `${ACADEMY}/instructors`);
await shot(page, "d06-configuracoes", `${ACADEMY}/settings`);

// Dono, celular 375 px.
const mob = await browser.newContext({
  ...common,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: "light",
});
page = await mob.newPage();
await login(page, "demo.dono@beltflow.test");
await shot(page, "m01-alunos", `${ACADEMY}/students`);
await shot(page, "m02-ficha-dono", record);

// Financeiro, desktop: ficha sem observações, sem foto e sem edição.
const fin = await browser.newContext({
  ...common,
  viewport: { width: 1280, height: 900 },
  colorScheme: "light",
});
page = await fin.newPage();
await login(page, "demo.financeiro@beltflow.test");
await shot(page, "d07-ficha-financeiro", record);

// Professor, modo escuro.
const dark = await browser.newContext({
  ...common,
  viewport: { width: 1280, height: 900 },
  colorScheme: "dark",
});
page = await dark.newPage();
await login(page, "demo.professor@beltflow.test");
await shot(page, "d08-ficha-professor-escuro", record);

await browser.close();
