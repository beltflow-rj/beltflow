/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas "-depois" da rodada de correções da Sprint 08a (frente FIX-TELAS, itens 26 a 41 de
// docs/sprints/sprint-08/REVIEWS_08A.md), em 1440x900 e 375x812, só das telas que mudaram, com os
// dados fictícios do seed. Contra o ambiente LOCAL. Não grava nada pela interface (abre menus e
// formulários e fecha); o wa.me é interceptado. Como usar, da raiz do repositório:
//   1. banco local com o seed (npm run db:reset, se precisar)
//   2. npx next build && npx next start -p 3000
//   3. BASE_URL=http://localhost:3000 node docs/sprints/sprint-08/captures-08a/capture-ux-08a-depois.mjs
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-08", "captures-08a");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const APP = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const SIZES = {
  desktop: { ...COMMON, viewport: { width: 1440, height: 900 } },
  mobile: {
    ...COMMON,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};
const findings = [];

async function shot(page, name, { fullPage = false } = {}) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) findings.push(`${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}-depois.png`), fullPage });
  console.log("ok", `${name}-depois`);
}

async function step(label, fn) {
  try {
    await fn();
  } catch (error) {
    console.warn(`FALHOU ${label}: ${error.message.split("\n")[0]}`);
    findings.push(`${label}: falhou (${error.message.split("\n")[0]})`);
  }
}

async function signIn(context, email) {
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

async function menu(page, size, name) {
  if (size === "desktop") {
    const box = await page.locator("aside").first().boundingBox();
    await page.screenshot({
      path: path.join(OUT, `${name}-depois.png`),
      clip: { x: 0, y: 0, width: Math.min((box?.width ?? 280) + 8, 400), height: 900 },
    });
    console.log("ok", `${name}-depois`);
  } else {
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.waitForTimeout(400);
    await shot(page, name);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
}

const firstCard = (page) => page.locator("li[data-alert-id]").first();
/** O primeiro cartão com "Abrir WhatsApp" (o aluno adulto com telefone e sem opt-out). */
const whatsappCard = (page) =>
  page
    .locator("li[data-alert-id]")
    .filter({ has: page.getByRole("link", { name: /Abrir WhatsApp/ }) })
    .first();

const browser = await chromium.launch();
for (const [size, options] of Object.entries(SIZES)) {
  for (const [role, email] of [
    ["dono", "demo.dono@beltflow.test"],
    ["admin", "demo.admin@beltflow.test"],
    ["professor", "demo.professor@beltflow.test"],
    ["financeiro", "demo.financeiro@beltflow.test"],
    ["aprovador", "demo.aprovador@beltflow.test"],
  ]) {
    const ctx = await browser.newContext(options);
    await ctx.route("https://wa.me/**", (r) =>
      r.fulfill({ contentType: "text/html", body: "<p>wa.me interceptado</p>" }),
    );
    const page = await signIn(ctx, email);
    const p = `${role}-${size}`;

    await step(`${p} visao-geral`, async () => {
      await page.goto(APP);
      await shot(page, `${p}-visao-geral`);
    });
    await step(`${p} menu`, () => menu(page, size, `${p}-menu-contador`));
    await step(`${p} acoes`, async () => {
      await page.goto(`${APP}/actions`);
      await shot(page, `${p}-acoes-lista`);
      if (role === "dono") await shot(page, `${p}-acoes-lista-inteira`, { fullPage: true });
    });

    if (role === "dono") {
      await step(`${p} filtro-ultimo`, async () => {
        // A última pílula selecionada continua à vista no celular.
        const pills = page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link");
        await page.goto(new URL((await pills.last().getAttribute("href")) ?? "", BASE).href);
        await shot(page, `${p}-acoes-filtro-ultima-pilula`);
      });
      await step(`${p} mais`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const c = firstCard(page);
        await c.getByRole("button", { name: /^Mais/ }).click();
        await page.getByRole("menu").waitFor();
        await shot(page, `${p}-acoes-menu-mais`);
        await page.keyboard.press("Escape");
      });
      await step(`${p} cartao-turma`, async () => {
        await page.goto(`${APP}/actions?kind=class_low_attendance`);
        const c = firstCard(page);
        await c.scrollIntoViewIfNeeded();
        await c.screenshot({ path: path.join(OUT, `${p}-cartao-turma-depois.png`) });
      });
      await step(`${p} mandou-a-mensagem-recarregada`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const c = whatsappCard(page);
        const [popup] = await Promise.all([
          page.waitForEvent("popup", { timeout: 5000 }).catch(() => null),
          c.getByRole("link", { name: /Abrir WhatsApp/ }).click(),
        ]);
        await popup?.close();
        await page.bringToFront();
        await page.reload();
        await shot(page, `${p}-acoes-mandou-a-mensagem-recarregada`);
        await page.getByRole("button", { name: "Não mandei" }).first().click();
      });
      await step(`${p} aviso`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const id = await firstCard(page).getAttribute("data-alert-id");
        await page.goto(`${APP}/actions/${id}`);
        await shot(page, `${p}-aviso-historico`, { fullPage: size === "mobile" });
      });
      await step(`${p} ficha-aluno`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        await firstCard(page).getByRole("button", { name: /^Mais/ }).click();
        await page.getByRole("menuitem", { name: "Ver a ficha" }).click();
        await page.waitForURL(/\/students\//);
        await page.locator("#avisos").scrollIntoViewIfNeeded();
        await shot(page, `${p}-ficha-aluno-avisos`);
        const box = page.getByRole("checkbox", { name: /Não contatar pelo app/ });
        await box.scrollIntoViewIfNeeded();
        await shot(page, `${p}-ficha-aluno-nao-contatar`);
      });
      await step(`${p} configuracoes`, async () => {
        await page.goto(`${APP}/settings/actions`);
        await shot(page, `${p}-configuracoes-acoes-inteira`, { fullPage: true });
      });
    }

    if (role === "dono" || role === "admin") {
      await step(`${p} resultados`, async () => {
        await page.goto(`${APP}/results`);
        await shot(page, `${p}-resultados`);
        await shot(page, `${p}-resultados-inteira`, { fullPage: true });
        if (size === "mobile") {
          await page
            .getByRole("region", { name: "Frequência" })
            .locator("summary", { hasText: "Como é calculado" })
            .click();
          await shot(page, `${p}-resultados-como-e-calculado-aberto`);
        }
        for (const metric of ["delinquency_rate", "reengagement", "attendance_rate"]) {
          await page.goto(`${APP}/results/${metric}`);
          await shot(page, `${p}-resultados-registros-${metric}`, { fullPage: true });
        }
      });
    }
    if (role === "admin") {
      await step(`${p} configuracoes`, async () => {
        await page.goto(`${APP}/settings/actions`);
        await shot(page, `${p}-configuracoes-acoes`);
      });
    }
    if (role === "professor") {
      await step(`${p} resultados-404`, async () => {
        const response = await page.goto(`${APP}/results`);
        findings.push(`${p}: Resultados respondeu HTTP ${response?.status()}`);
        await shot(page, `${p}-resultados-404`);
      });
    }
    await ctx.close();
  }
}
await browser.close();
console.log("\nACHADOS:");
for (const f of findings) console.log("-", f);
