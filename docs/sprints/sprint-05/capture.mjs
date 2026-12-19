/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas das telas da Sprint 05 (mensalidades e painel) para o relatório (esta pasta), com os
// dados fictícios do seed. Só leitura: a folha de pagamento e a confirmação da geração são
// abertas, mas nada é enviado (nenhum pagamento, geração, estorno ou cancelamento).
// Como usar, sempre contra o ambiente LOCAL:
//   1. npm run db:reset
//   2. npx next build && npx next start -p 3000    (app em http://localhost:3000)
//   3. node docs/sprints/sprint-05/capture.mjs            (todas)
//      node docs/sprints/sprint-05/capture.mjs f01 m03    (só as que começam com esses prefixos)
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const FINANCE = `${ACADEMY}/finance`;
const PASSWORD = "BeltFlow2026";
const ONLY = process.argv.slice(2);
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const MOBILE = {
  ...COMMON,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DESKTOP = { ...COMMON, viewport: { width: 1280, height: 900 } };

const wanted = (name) => ONLY.length === 0 || ONLY.some((p) => name.startsWith(p));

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
async function shot(page, name, url, { fullPage = true } = {}) {
  if (!wanted(name)) return;
  if (url) await page.goto(url);
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log("ok", name);
}

/** "AAAA-MM" de n meses atrás (no fuso de São Paulo, como a academia do seed). */
function monthAgo(n) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
  const [y, m] = today.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Ficha do aluno do seed com o pagamento estornado (mês passado, entre os que estão a receber). */
async function reversalStudentHref(page) {
  await page.goto(`${FINANCE}?month=${monthAgo(1)}&status=pending`);
  await page.waitForLoadState("networkidle");
  const hrefs = await page
    .locator("main ul li a[href*='/students/']")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  for (const href of hrefs) {
    await page.goto(`${BASE}${href}`);
    await page.waitForLoadState("networkidle");
    if ((await page.getByText(/^Estornado por/).count()) > 0) return href;
  }
  throw new Error("Nenhum aluno com estorno no seed");
}

/** Rola até a seção Mensalidades da ficha (a captura é da página inteira; isto só garante a carga). */
async function studentFinance(page, name, href) {
  if (!wanted(name)) return;
  await page.goto(`${BASE}${href}`);
  await page.getByRole("heading", { name: "Mensalidades", exact: true }).scrollIntoViewIfNeeded();
  await shot(page, name);
}

async function captureFinance(page, prefix, who, { sheet, generate }) {
  await shot(page, `${prefix}01-financeiro-${who}`, FINANCE);
  await shot(page, `${prefix}02-financeiro-mes-passado-${who}`, `${FINANCE}?month=${monthAgo(1)}`);
  if (sheet && wanted(`${prefix}03`)) {
    await page.goto(`${FINANCE}?month=${monthAgo(1)}&status=pending`);
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("button", { name: /^Registrar pagamento/ })
      .first()
      .click();
    await page.getByRole("dialog").waitFor();
    await shot(page, `${prefix}03-folha-pagamento-${who}`, null, { fullPage: false });
  }
  if (generate && wanted(`${prefix}04`)) {
    // O mês seguinte ainda não tem mensalidades: o botão de gerar existe e a confirmação abre.
    await page.goto(`${FINANCE}?month=${monthAgo(-1)}`);
    await page.getByRole("button", { name: /^Gerar mensalidades de/ }).click();
    await page.getByRole("button", { name: "Confirmar geração" }).waitFor();
    await shot(page, `${prefix}04-gerar-confirmacao-${who}`);
  }
}

const browser = await chromium.launch();
try {
  // Desktop
  const owner = await signIn(browser, "demo.dono@beltflow.test", DESKTOP);
  await captureFinance(owner, "f", "dono", { sheet: true, generate: true });
  await shot(owner, "f05-planos-dono", `${FINANCE}/plans`);
  const reversal = await reversalStudentHref(owner);
  await studentFinance(owner, "f06-ficha-mensalidades-dono", reversal);
  await shot(owner, "f07-inicio-dono", ACADEMY);
  await owner.context().close();

  const financialD = await signIn(browser, "demo.financeiro@beltflow.test", DESKTOP);
  await shot(financialD, "f08-financeiro-financeiro", FINANCE);
  await shot(financialD, "f09-inicio-financeiro", ACADEMY);
  await financialD.context().close();

  const adminD = await signIn(browser, "demo.admin@beltflow.test", DESKTOP);
  await shot(adminD, "f10-planos-admin", `${FINANCE}/plans`);
  await studentFinance(adminD, "f11-ficha-mensalidades-admin", reversal);
  await adminD.context().close();

  const instructorD = await signIn(browser, "demo.professor@beltflow.test", DESKTOP);
  await shot(instructorD, "f12-inicio-professor", ACADEMY);
  await instructorD.context().close();

  // Celular (375 px)
  const financial = await signIn(browser, "demo.financeiro@beltflow.test", MOBILE);
  await captureFinance(financial, "m", "financeiro", { sheet: true, generate: true });
  await shot(financial, "m05-planos-financeiro", `${FINANCE}/plans`);
  await studentFinance(financial, "m06-ficha-mensalidades-financeiro", reversal);
  await shot(financial, "m07-inicio-financeiro", ACADEMY);
  await financial.context().close();

  const ownerM = await signIn(browser, "demo.dono@beltflow.test", MOBILE);
  await shot(ownerM, "m08-financeiro-dono", FINANCE);
  await shot(ownerM, "m09-inicio-dono", ACADEMY);
  await ownerM.context().close();

  const adminM = await signIn(browser, "demo.admin@beltflow.test", MOBILE);
  await shot(adminM, "m10-planos-admin", `${FINANCE}/plans`);
  await studentFinance(adminM, "m11-ficha-mensalidades-admin", reversal);
  await adminM.context().close();

  const instructorM = await signIn(browser, "demo.professor@beltflow.test", MOBILE);
  await shot(instructorM, "m12-inicio-professor", ACADEMY);
  await instructorM.context().close();
} finally {
  await browser.close();
}
