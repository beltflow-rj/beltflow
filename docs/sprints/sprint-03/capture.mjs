/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas das telas da Sprint 03 para o relatório (esta pasta), com os dados fictícios do seed.
// Como usar, sempre contra o ambiente LOCAL:
//   1. npm run db:reset    (banco local limpo, só dados fictícios)
//   2. npm run build && npm run start    (app em http://localhost:3000)
//   3. node docs/sprints/sprint-03/capture.mjs
// O script faz uma chamada em andamento na aula das 07:00 de hoje do "Treino livre", como o
// professor faria no tatame (marca todos, ajusta uma falta e uma justificada, inclui um avulso).
// Depois, simula uma marcação que cai com a conexão depois de o professor sair da chamada pelo
// voltar do navegador: o aviso no topo da academia e a linha "Sem confirmação" ao voltar. No fim,
// "Tentar de novo" salva a marcação, e a chamada termina sem pendência.
// Para rodar de novo, faça outro db:reset antes.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, expect } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const USERS = {
  owner: "demo.dono@beltflow.test",
  instructor: "demo.professor@beltflow.test",
  financial: "demo.financeiro@beltflow.test",
};
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const MOBILE = {
  ...COMMON,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DESKTOP = { ...COMMON, viewport: { width: 1280, height: 900 } };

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

async function shot(page, name, url) {
  if (url) await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  console.log("ok", name);
}

/** Espera o React hidratar o elemento (antes disso, o toque não grava nada). */
async function hydrated(locator) {
  await expect
    .poll(() =>
      locator.evaluate((element) =>
        Object.keys(element).some((key) => key.startsWith("__reactProps$")),
      ),
    )
    .toBe(true);
}

/** Abre (ou continua) a chamada das 07:00 de hoje do Treino livre e devolve a URL dela. */
async function openTodayRoll(page) {
  await page.goto(`${ACADEMY}/attendance`);
  const slot = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: "Treino livre", exact: true }) })
    .filter({ hasText: "07:00–" })
    .first();
  const action = slot
    .getByRole("button", { name: /^Abrir chamada/ })
    .or(slot.getByRole("link", { name: /^Continuar chamada/ }))
    .first();
  await hydrated(action);
  await action.click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  return page.url();
}

/** Marca todos, ajusta uma falta e uma justificada e inclui a matrícula 0002 como avulso. */
async function fillRoll(page) {
  const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
  const markAll = page.getByRole("button", { name: "Marcar todos presentes" });
  await hydrated(markAll);
  await markAll.click();
  await expect(page.getByText("Salvando…")).toHaveCount(0);
  await rows.nth(1).getByRole("button", { name: "Falta", exact: true }).click();
  await rows.nth(2).getByRole("button", { name: "Justificada", exact: true }).click();
  await page.getByRole("button", { name: "Incluir avulso" }).click();
  await page.getByLabel("Buscar aluno para incluir como avulso").fill("0002");
  await page.getByRole("button", { name: /Matrícula 0002/ }).click();
  await page.getByRole("button", { name: "Fechar busca de avulso" }).click();
  await expect(page.getByText("Salvando…")).toHaveCount(0);
  // "Salvo" some 2,5 s depois da última gravação: a captura sai sem os indicadores.
  await page.waitForTimeout(3000);
}

/**
 * Uma marcação que não chega ao servidor depois de o professor sair da chamada pelo voltar do
 * navegador (como o gesto de voltar do Android): o aviso no topo da academia, a volta para a
 * chamada com a linha "Sem confirmação" e, no fim, "Tentar de novo".
 */
async function unsavedMarkFlow(page, rollUrl) {
  const row = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem").nth(3);
  const absent = row.getByRole("button", { name: "Falta", exact: true });
  await hydrated(absent);
  // Segura a gravação (Server Action: POST na própria página da chamada) até derrubar a conexão.
  let release = () => {};
  const decided = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(rollUrl, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await decided;
    return route.abort("internetdisconnected");
  });
  await absent.click();
  await expect(row.getByText("Salvando…")).toBeVisible();
  await page.goBack();
  await page.waitForURL(/\/attendance$/);
  release();
  const notice = page.getByRole("alert").filter({ hasText: "Chamada de Treino livre" });
  await expect(notice).toBeVisible();
  // A tela Chamada termina de carregar antes da foto (sem os blocos cinza de carregamento).
  await expect(page.getByRole("heading", { level: 1, name: "Chamada" })).toBeVisible();
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
  await shot(page, "m05-aviso-marcacao-nao-salva");

  await page.unroute(rollUrl);
  await notice.getByRole("link", { name: /^Voltar para a chamada/ }).click();
  await page.waitForURL(rollUrl);
  await expect(row.getByText("Sem confirmação: Falta.")).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "m06-linha-sem-confirmacao.png") });
  console.log("ok", "m06-linha-sem-confirmacao");

  await row.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(row.getByText("Sem confirmação: Falta.")).toHaveCount(0);
  await expect(page.getByText("Salvando…")).toHaveCount(0);
  await page.waitForTimeout(3000);
}

async function studentWithAttendance(page) {
  await page.goto(`${ACADEMY}/students?q=0001`);
  const href = await page
    .getByRole("main")
    .getByRole("listitem")
    .first()
    .getByRole("link")
    .first()
    .getAttribute("href");
  return `${BASE}${href}`;
}

// Navegador em português: os campos nativos de data e hora saem como o usuário brasileiro vê
// (18/12/2026), e não no idioma do sistema.
const browser = await chromium.launch({ args: ["--lang=pt-BR"] });
try {
  // Professor no celular (375 px), tema claro: início, chamada em andamento e a tela Chamada.
  let page = await signIn(browser, USERS.instructor, { ...MOBILE, colorScheme: "light" });
  await shot(page, "m01-inicio-professor", ACADEMY);
  const rollUrl = await openTodayRoll(page);
  await fillRoll(page);
  await shot(page, "m02-chamada-professor");
  await unsavedMarkFlow(page, rollUrl);
  await shot(page, "m03-chamada-de-hoje", `${ACADEMY}/attendance`);

  // A mesma chamada no tema escuro.
  page = await signIn(browser, USERS.instructor, { ...MOBILE, colorScheme: "dark" });
  await shot(page, "m04-chamada-professor-escuro", rollUrl);

  // Dono no desktop: turmas, página da turma, nova turma e a ficha com Turmas e Frequência.
  page = await signIn(browser, USERS.owner, { ...DESKTOP, colorScheme: "light" });
  await shot(page, "d01-turmas", `${ACADEMY}/classes`);
  await page
    .getByRole("main")
    .getByRole("link", { name: /Adulto/ })
    .first()
    .click();
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);
  await shot(page, "d02-turma-dono");
  await shot(page, "d03-nova-turma", `${ACADEMY}/classes/new`);
  const student = await studentWithAttendance(page);
  await shot(page, "d04-ficha-frequencia-dono", student);

  // Financeiro no desktop: só o percentual na ficha e a Chamada sem contagens nem ações.
  page = await signIn(browser, USERS.financial, { ...DESKTOP, colorScheme: "light" });
  await shot(page, "d05-ficha-financeiro", student);
  await shot(page, "d06-chamada-financeiro", `${ACADEMY}/attendance`);
} finally {
  await browser.close();
}
