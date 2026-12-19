/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas das telas da Sprint 04 (graduação) para o relatório (esta pasta), com os dados
// fictícios do seed. Só leitura: nenhuma graduação é aprovada, confirmada ou anulada.
// Como usar, sempre contra o ambiente LOCAL:
//   1. npm run db:reset
//   2. npm run build && npm run start    (app em http://localhost:3000)
//   3. node docs/sprints/sprint-04/capture.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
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

/** Endereço da ficha de um aluno do seed, pelo nome, a partir da lista Graduação. */
async function studentHref(page, name) {
  await page.goto(`${ACADEMY}/graduation?q=${encodeURIComponent(name.split(" ")[0])}`);
  const link = page.getByRole("link", { name: new RegExp(name) }).first();
  return link.getAttribute("href");
}

const browser = await chromium.launch();
try {
  const owner = await signIn(browser, "demo.dono@beltflow.test", DESKTOP);
  await shot(owner, "d01-graduacao-dono", `${ACADEMY}/graduation`);
  await shot(owner, "d02-criterios-adulto-dono", `${ACADEMY}/graduation/rules?trilha=adulto`);
  await shot(owner, "d03-criterios-infantil-dono", `${ACADEMY}/graduation/rules?trilha=infantil`);
  const nina = await studentHref(owner, "Nina Anulada");
  await shot(owner, "d04-ficha-historico-anulado", `${BASE}${nina}`);
  await shot(owner, "d05-equipe-aprovador", `${ACADEMY}/team`);
  await shot(owner, "d06-inicio-dono", ACADEMY);
  await owner.context().close();

  const approver = await signIn(browser, "demo.aprovador@beltflow.test", MOBILE);
  await shot(approver, "m01-graduacao-aprovador", `${ACADEMY}/graduation`);
  const bia = await studentHref(approver, "Bia Ex-azul");
  const biaId = bia.split("/").pop();
  await shot(approver, "m02-aprovar-marrom", `${ACADEMY}/graduation/${biaId}/approve`);
  const marco = (await studentHref(approver, "Marco Marrom")).split("/").pop();
  await shot(approver, "m03-aviso-do-aprovador", `${ACADEMY}/graduation/${marco}/approve`);
  await approver.goto(`${ACADEMY}/graduation#a-confirmar`);
  const confirm = approver.getByRole("link", { name: /^Confirmar faixa atual/ }).first();
  await shot(approver, "m04-confirmar-faixa", `${BASE}${await confirm.getAttribute("href")}`);
  await approver.context().close();

  const instructor = await signIn(browser, "demo.professor@beltflow.test", MOBILE);
  await shot(instructor, "m05-graduacao-professor-sem-marca", `${ACADEMY}/graduation`);
  await instructor.context().close();

  const financial = await signIn(browser, "demo.financeiro@beltflow.test", MOBILE);
  await shot(financial, "m06-alunos-financeiro", `${ACADEMY}/students`);
  await financial.context().close();
} finally {
  await browser.close();
}
