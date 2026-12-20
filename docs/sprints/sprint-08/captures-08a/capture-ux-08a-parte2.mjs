/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Segunda passada da revisão de UX da Sprint 08a: as telas que dependem do estado do seed (a
// Lívia vem silenciada; o aviso da Bruna vem "feito"). Mesmo uso do capture-ux-08a.mjs.
// Grava pela interface: um "Sim, mandei" (Igor, só no desktop) e um "Registrar contato" numa
// mensalidade (desktop). O wa.me é interceptado.
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-08", "captures-08a");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const APP = `${BASE}/app/academia-demo`;
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const SIZES = {
  desktop: { ...COMMON, viewport: { width: 1440, height: 900 } },
  mobile: { ...COMMON, viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const notes = [];

async function shot(page, name, opts = {}) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 0) notes.push(`${name}: rolagem horizontal ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
  console.log("ok", name);
}
const ONLY = process.argv.slice(2);
async function step(label, fn) {
  if (ONLY.length && !ONLY.some((o) => label.includes(o))) return;
  try {
    await fn();
  } catch (e) {
    notes.push(`${label}: falhou (${e.message.split("\n")[0]})`);
  }
}
const card = (page, text) => page.locator("li[data-alert-id]").filter({ hasText: text }).first();

const browser = await chromium.launch();
for (const [size, options] of Object.entries(SIZES)) {
  const ctx = await browser.newContext(options);
  await ctx.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>wa.me interceptado</p>" }));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("E-mail").fill("demo.dono@beltflow.test");
  await page.getByLabel("Senha").fill("BeltFlow2026");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  const p = `dono-${size}`;

  await step(`${p} cartoes`, async () => {
    await page.goto(`${APP}/actions?show=snoozed`);
    await shot(page, `${p}-acoes-filtro-lembrar-depois`, { fullPage: size === "mobile" });
    const c = card(page, "Lívia");
    await c.screenshot({ path: path.join(OUT, `${p}-cartao-silenciado.png`) });
    await page.goto(`${APP}/actions?kind=absence_short`);
    const kid = card(page, "Tomás");
    await kid.scrollIntoViewIfNeeded();
    await kid.screenshot({ path: path.join(OUT, `${p}-cartao-crianca-responsavel.png`) });
    await page.goto(`${APP}/actions?kind=certificate_pending`);
    await card(page, "Otávio").screenshot({ path: path.join(OUT, `${p}-cartao-certificado-pendente.png`) });
    await page.goto(`${APP}/actions?kind=class_low_attendance`);
    await page.locator("li[data-alert-id]").first().screenshot({ path: path.join(OUT, `${p}-cartao-turma.png`) });
    await page.goto(`${APP}/actions?kind=graduation_ready`);
    await page.locator("li[data-alert-id]").first().screenshot({ path: path.join(OUT, `${p}-cartao-pronto-avaliacao.png`) });
  });

  await step(`${p} whatsapp`, async () => {
    await page.goto(`${APP}/actions?kind=absence_short`);
    const c = card(page, "Igor");
    const [popup] = await Promise.all([
      page.waitForEvent("popup", { timeout: 5000 }).catch(() => null),
      c.getByRole("link", { name: /Abrir WhatsApp/ }).click(),
    ]);
    if (popup) {
      const url = popup.url();
      notes.push(`${p}: WhatsApp abriu ${url.split("?")[0]} | texto: ${decodeURIComponent((url.split("text=")[1] ?? "").replace(/\+/g, " "))}`);
      await popup.close();
    }
    await page.bringToFront();
    await c.scrollIntoViewIfNeeded();
    await shot(page, `${p}-acoes-mandou-a-mensagem`);
    if (size === "desktop") {
      await c.getByRole("button", { name: "Sim, mandei" }).click();
      await page.waitForTimeout(1500);
      await shot(page, `${p}-acoes-mandou-sim-registrado`);
    } else {
      await c.getByRole("button", { name: "Não mandei" }).click();
      await page.waitForTimeout(300);
      await shot(page, `${p}-acoes-nao-mandei-volta`);
    }
  });

  await step(`${p} lembrar-depois`, async () => {
    await page.goto(`${APP}/actions?kind=absence_short`);
    const c = card(page, "Tomás");
    await c.getByRole("button", { name: /Lembrar depois/ }).click();
    await c.getByRole("radio", { name: "Escolher a data" }).check();
    await c.getByLabel("Data", { exact: true }).scrollIntoViewIfNeeded();
    await shot(page, `${p}-acoes-lembrar-depois-data`);
    await c.getByRole("button", { name: "Lembrar depois", exact: true }).click();
    await page.waitForTimeout(1200);
    await shot(page, `${p}-acoes-lembrar-depois-sem-data-erro`);
  });

  if (size === "desktop") {
    await step(`${p} registrar-contato-enviado`, async () => {
      await page.goto(`${APP}/actions?kind=invoice_overdue`);
      const c = page.locator("li[data-alert-id]").nth(2);
      const who = (await c.getAttribute("aria-label")) ?? "";
      await c.getByRole("button", { name: /Registrar contato/ }).click();
      await c.getByRole("radio", { name: "Telefone" }).check();
      await c.getByRole("radio", { name: "Não atendeu" }).check();
      await c.getByLabel(/Nota curta/).fill("Liguei duas vezes, caixa postal.");
      await c.getByRole("button", { name: "Registrar contato", exact: true }).click();
      await page.waitForTimeout(1800);
      await shot(page, `${p}-acoes-registrar-contato-enviado`);
      notes.push(`${p}: contato registrado em ${who}`);
    });
  }

  await step(`${p} historico`, async () => {
    await page.goto(`${APP}/actions?kind=absence_short`);
    await card(page, "Igor").getByRole("link", { name: /Ver o histórico/ }).click();
    await page.waitForURL(/actions\/[0-9a-f-]{36}/);
    await shot(page, `${p}-aviso-historico`, { fullPage: true });
    await page.goto(`${APP}/actions?show=snoozed`);
    await card(page, "Lívia").getByRole("link", { name: /Ver o histórico/ }).click();
    await page.waitForURL(/actions\/[0-9a-f-]{36}/);
    await shot(page, `${p}-aviso-historico-silenciado`, { fullPage: true });
  });

  await step(`${p} ficha-interessado`, async () => {
    let href = null;
    for (const stage of ["", "?stage=new", "?stage=contacted", "?stage=trial_scheduled"]) {
      await page.goto(`${APP}/leads${stage}`);
      const l = page.getByRole("link", { name: /Bruna Sem Retorno/ }).first();
      if (await l.count()) {
        href = await l.getAttribute("href");
        break;
      }
    }
    // Um interessado novo com aviso aberto (o da Bruna veio "feito" no seed).
    await page.goto(`${APP}/actions?kind=lead_unattended`);
    const open = page.locator("li[data-alert-id]").first();
    if (await open.count()) {
      const ficha = open.getByRole("link", { name: /ficha/i }).first();
      if (await ficha.count()) href = await ficha.getAttribute("href");
    }
    if (!href) throw new Error("nenhum interessado encontrado");
    await page.goto(`${BASE}${href}`);
    await shot(page, `${p}-ficha-interessado-avisos`);
    await shot(page, `${p}-ficha-interessado-inteira`, { fullPage: true });
  });

  await step(`${p} ficha-aluno-crianca`, async () => {
    await page.goto(`${APP}/actions?kind=absence_short`);
    const ficha = card(page, "Tomás").getByRole("link", { name: /ficha/i }).first();
    await page.goto(`${BASE}${await ficha.getAttribute("href")}`);
    await shot(page, `${p}-ficha-crianca-avisos`, { fullPage: true });
  });
  await ctx.close();
}
await browser.close();
for (const n of notes) console.log(n);
