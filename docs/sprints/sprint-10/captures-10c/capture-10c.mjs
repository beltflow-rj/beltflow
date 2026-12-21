/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas da Sprint 10c (A1, A5 e A6) em 375x812 e 1440x900, contra o ambiente LOCAL
// (http://localhost:3000, com o app de produção no ar) e os dados fictícios do seed. Só olha:
// nenhuma gravação (a data "A partir de" é escolhida na tela, mas ninguém é matriculado).
// Como usar, da raiz do repositório:
//   node docs/sprints/sprint-10/captures-10c/capture-10c.mjs
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-10", "captures-10c");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASSWORD = "BeltFlow2026";
const DEMO = "/app/academia-demo";
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo", baseURL: BASE };
const SIZES = {
  celular: {
    ...COMMON,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  computador: { ...COMMON, viewport: { width: 1440, height: 900 } },
};

/** Hoje menos `days` no fuso da academia (AAAA-MM-DD). */
function daysAgo(days) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

async function signIn(page, email) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`gravada ${path.relative(process.cwd(), file)}`);
}

const browser = await chromium.launch();
try {
  for (const [size, options] of Object.entries(SIZES)) {
    // A6: Visão geral do financeiro, com o aviso urgente e o atalho "Ver mensalidades".
    {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await signIn(page, "demo.financeiro@beltflow.test");
      await page.goto(DEMO);
      await page.locator('[data-slot="highlight-card"]').scrollIntoViewIfNeeded();
      await shot(page, `10c-a6-financeiro-destaque-${size}`);
      await context.close();
    }
    // A1: página da turma (dono), com uma data 7 dias atrás em "A partir de".
    {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await signIn(page, "demo.dono@beltflow.test");
      await page.goto(`${DEMO}/classes`);
      await page.getByRole("link", { name: "Adulto — Fundamentos" }).first().click();
      await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);
      const field = page.getByLabel("A partir de");
      await field.scrollIntoViewIfNeeded();
      await field.fill(daysAgo(7));
      await page.getByText("Os próximos alunos entram na turma a partir de").waitFor();
      await page.evaluate(() => window.scrollBy(0, -120));
      await shot(page, `10c-a1-turma-a-partir-de-${size}`);
      await context.close();
    }
    // A5: Início do portal (aluna Bia), com um Beltinho só.
    {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await signIn(page, "demo.aluno@beltflow.test");
      await page.getByRole("heading", { level: 1 }).waitFor();
      await shot(page, `10c-a5-portal-inicio-${size}`);
      await page.getByRole("heading", { name: "Mensalidade", exact: true }).scrollIntoViewIfNeeded();
      await shot(page, `10c-a5-portal-mensalidade-${size}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
