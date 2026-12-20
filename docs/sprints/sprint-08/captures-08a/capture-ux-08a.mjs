/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas da revisão de UX da Sprint 08a (Ações e Resultados), em 1440x900 e 375x812, com os
// dados fictícios do seed, para cada papel da Academia Demo. Contra o ambiente LOCAL.
// Grava pouca coisa pela interface (banco local de teste): um "Sim, mandei" e um "Registrar
// contato" no dono, e liga e desliga de volta o "Não quer mensagens". Nada é apagado.
// O wa.me é interceptado (nenhum acesso externo). Como usar, da raiz do repositório:
//   1. banco local com o seed (npm run db:reset, se precisar)
//   2. npx next build && npx next start -p 3100
//   3. node docs/sprints/sprint-08/captures-08a/capture-ux-08a.mjs [prefixos...]
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-08", "captures-08a");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const APP = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const ONLY = process.argv.slice(2);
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
const ROLES = [
  ["dono", "demo.dono@beltflow.test"],
  ["admin", "demo.admin@beltflow.test"],
  ["professor", "demo.professor@beltflow.test"],
  ["financeiro", "demo.financeiro@beltflow.test"],
  ["aprovador", "demo.aprovador@beltflow.test"],
];
const findings = [];

const wanted = (name) => ONLY.length === 0 || ONLY.some((p) => name.startsWith(p));

async function shot(page, name, { fullPage = false, clip } = {}) {
  if (!wanted(name)) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) {
    console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
    findings.push(`${name}: rolagem horizontal ${overflow}px`);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, clip });
  console.log("ok", name);
}

/** Alvos clicáveis menores que 44 px na área principal (links e botões visíveis). */
async function smallTargets(page, name) {
  const small = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("main a, main button, main [role=switch], main input[type=radio]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || el.closest("[aria-hidden=true]")) continue;
      if (el.matches("input[type=radio]")) continue; // a pílula (label) é o alvo
      if (r.height < 43.5 || r.width < 24) {
        out.push(`${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40)} (${Math.round(r.width)}x${Math.round(r.height)})`);
      }
    }
    return out;
  });
  if (small.length) findings.push(`${name}: alvos < 44px: ${small.join("; ")}`);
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

/** O primeiro cartão de aviso cujo nome acessível contém o texto. */
const card = (page, text) => page.locator(`li[data-alert-id]`).filter({ hasText: text }).first();

async function menu(page, size, name) {
  if (size === "desktop") {
    const nav = page.locator("aside").first();
    const box = await nav.boundingBox();
    await shot(page, name, box ? { clip: { x: 0, y: 0, width: Math.min(box.width + 8, 400), height: 900 } } : {});
  } else {
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.waitForTimeout(400);
    await shot(page, name);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
}

const browser = await chromium.launch();
for (const [size, options] of Object.entries(SIZES)) {
  for (const [role, email] of ROLES) {
    const ctx = await browser.newContext(options);
    await ctx.route("https://wa.me/**", (r) =>
      r.fulfill({ contentType: "text/html", body: "<p>wa.me interceptado no teste</p>" }),
    );
    const page = await signIn(ctx, email);
    const p = `${role}-${size}`;

    await step(`${p} visao-geral`, async () => {
      await page.goto(APP);
      await shot(page, `${p}-visao-geral`);
      if (role === "dono" || role === "professor") await shot(page, `${p}-visao-geral-inteira`, { fullPage: true });
    });
    await step(`${p} menu`, () => menu(page, size, `${p}-menu-contador`));

    await step(`${p} acoes`, async () => {
      await page.goto(`${APP}/actions`);
      await shot(page, `${p}-acoes-lista`);
      await shot(page, `${p}-acoes-lista-inteira`, { fullPage: true });
      await smallTargets(page, `${p}-acoes-lista`);
    });

    if (role === "dono") {
      // Filtros: cada pílula de tipo e a dos silenciados.
      await step(`${p} filtros`, async () => {
        for (const kind of ["absence_long", "invoice_overdue", "lead_unattended", "class_low_attendance"]) {
          await page.goto(`${APP}/actions?kind=${kind}`);
          await shot(page, `${p}-acoes-filtro-${kind}`, { fullPage: size === "mobile" });
        }
        await page.goto(`${APP}/actions?show=snoozed`);
        await shot(page, `${p}-acoes-filtro-lembrar-depois`);
        // Estado vazio de um filtro (um tipo sem aviso aberto, pela URL).
        await page.goto(`${APP}/actions?kind=graduation_ready`);
        await shot(page, `${p}-acoes-filtro-vazio-ou-graduacao`);
      });

      // O cartão de perto e as partes que abrem dentro dele.
      await step(`${p} cartao`, async () => {
        await page.goto(`${APP}/actions?kind=absence_long`);
        const c = card(page, "Lívia");
        await c.scrollIntoViewIfNeeded();
        await c.screenshot({ path: path.join(OUT, `${p}-cartao-possivel-abandono.png`) });
        await page.goto(`${APP}/actions?kind=absence_short`);
        const kid = card(page, "Tomás");
        if (await kid.count()) {
          await kid.scrollIntoViewIfNeeded();
          await kid.screenshot({ path: path.join(OUT, `${p}-cartao-crianca-responsavel.png`) });
        }
      });
      await step(`${p} registrar-contato`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const c = card(page, "Rafael");
        await c.getByRole("button", { name: /Registrar contato/ }).click();
        await c.getByRole("button", { name: "Registrar contato", exact: true }).scrollIntoViewIfNeeded();
        await shot(page, `${p}-acoes-registrar-contato-aberto`);
        await smallTargets(page, `${p}-registrar-contato`);
      });
      await step(`${p} whatsapp`, async () => {
        await page.goto(`${APP}/actions?kind=absence_long`);
        const c = card(page, "Lívia");
        const [popup] = await Promise.all([
          page.waitForEvent("popup", { timeout: 5000 }).catch(() => null),
          c.getByRole("link", { name: /Abrir WhatsApp/ }).click(),
        ]);
        if (popup) {
          findings.push(`${p}: WhatsApp abriu ${popup.url().split("?")[0]} (texto: ${decodeURIComponent(popup.url().split("text=")[1] ?? "").slice(0, 200)})`);
          await popup.close();
        }
        await page.bringToFront();
        await c.scrollIntoViewIfNeeded();
        await shot(page, `${p}-acoes-mandou-a-mensagem`);
        if (size === "desktop") {
          await c.getByRole("button", { name: "Sim, mandei" }).click();
          await page.waitForTimeout(1200);
          await shot(page, `${p}-acoes-mandou-sim-registrado`);
        } else {
          await c.getByRole("button", { name: "Não mandei" }).click();
          await shot(page, `${p}-acoes-nao-mandei-volta`);
        }
      });
      await step(`${p} lembrar-depois`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const c = card(page, "Igor");
        await c.getByRole("button", { name: /Lembrar depois/ }).click();
        await shot(page, `${p}-acoes-lembrar-depois-aberto`);
        await c.getByText("Escolher a data").click();
        await shot(page, `${p}-acoes-lembrar-depois-data`);
        await c.getByRole("button", { name: "Lembrar depois", exact: true }).click();
        await page.waitForTimeout(800);
        await shot(page, `${p}-acoes-lembrar-depois-sem-data-erro`);
      });
      await step(`${p} dispensar`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const c = card(page, "Igor");
        await c.getByRole("button", { name: /Dispensar/ }).click();
        await shot(page, `${p}-acoes-dispensar-aberto`, { fullPage: size === "mobile" });
        await c.getByRole("button", { name: "Dispensar", exact: true }).click();
        await page.waitForTimeout(800);
        await shot(page, `${p}-acoes-dispensar-sem-motivo-erro`, { fullPage: size === "mobile" });
      });
      if (size === "desktop") {
        await step(`${p} registrar-contato-enviado`, async () => {
          await page.goto(`${APP}/actions?kind=invoice_overdue`);
          const c = page.locator("li[data-alert-id]").first();
          await c.getByRole("button", { name: /Registrar contato/ }).click();
          await c.getByText("Telefone", { exact: true }).click().catch(() => {});
          await c.getByText("Não atendeu", { exact: true }).click().catch(() => {});
          await c.getByRole("button", { name: "Registrar contato", exact: true }).click();
          await page.waitForTimeout(1200);
          await shot(page, `${p}-acoes-registrar-contato-enviado`);
        });
      }
      // Histórico de um aviso (o da Lívia, que já tem a ação do WhatsApp no desktop).
      await step(`${p} historico`, async () => {
        await page.goto(`${APP}/actions?kind=absence_long`);
        await card(page, "Lívia").getByRole("link", { name: /Ver o histórico/ }).click();
        await page.waitForURL(/actions\/[0-9a-f-]{36}/);
        await shot(page, `${p}-aviso-historico`, { fullPage: true });
        await smallTargets(page, `${p}-aviso-historico`);
        // Um aviso de interessado (o seed tem um "feito").
        await page.goto(`${APP}/actions?kind=lead_unattended`);
        const lead = page.locator("li[data-alert-id]").first();
        if (await lead.count()) {
          await lead.getByRole("link", { name: /Ver o histórico/ }).click();
          await page.waitForURL(/actions\/[0-9a-f-]{36}/);
          await shot(page, `${p}-aviso-historico-interessado`, { fullPage: true });
        }
      });
      // Ficha do aluno com avisos e o interruptor.
      await step(`${p} ficha-aluno`, async () => {
        await page.goto(`${APP}/actions?kind=absence_short`);
        const href = await card(page, "Rafael").getByRole("link").filter({ hasText: /ficha|Ver/i }).first().getAttribute("href").catch(() => null);
        let studentHref = href && href.includes("/students/") ? href : null;
        if (!studentHref) {
          await page.goto(`${APP}/students?q=Rafael`);
          studentHref = await page.getByRole("link", { name: /Rafael Sumido/ }).first().getAttribute("href");
        }
        await page.goto(`${BASE}${studentHref}`);
        await shot(page, `${p}-ficha-aluno-avisos`);
        await shot(page, `${p}-ficha-aluno-inteira`, { fullPage: true });
        const sw = page.getByRole("switch", { name: /Não quer mensagens/ }).first();
        await sw.scrollIntoViewIfNeeded();
        await shot(page, `${p}-ficha-aluno-nao-quer-mensagens-desligado`);
        await sw.click();
        await page.waitForTimeout(1200);
        await page.getByRole("switch", { name: /Não quer mensagens/ }).first().scrollIntoViewIfNeeded();
        await shot(page, `${p}-ficha-aluno-nao-quer-mensagens-ligado`);
        // O cartão de aviso dessa pessoa, já sem o WhatsApp.
        await page.goto(`${APP}/actions?kind=absence_short`);
        const c = card(page, "Rafael");
        await c.scrollIntoViewIfNeeded();
        await c.screenshot({ path: path.join(OUT, `${p}-cartao-nao-quer-mensagens.png`) });
        // Desliga de volta.
        await page.goto(`${BASE}${studentHref}`);
        await page.getByRole("switch", { name: /Não quer mensagens/ }).first().click();
        await page.waitForTimeout(1000);
      });
      await step(`${p} ficha-interessado`, async () => {
        await page.goto(`${APP}/leads?stage=new`);
        const href = await page.getByRole("link", { name: /Bruna Sem Retorno/ }).first().getAttribute("href");
        await page.goto(`${BASE}${href}`);
        await shot(page, `${p}-ficha-interessado-avisos`);
        await shot(page, `${p}-ficha-interessado-inteira`, { fullPage: true });
      });
      await step(`${p} configuracoes-acoes`, async () => {
        await page.goto(`${APP}/settings/actions`);
        await shot(page, `${p}-configuracoes-acoes`);
        await shot(page, `${p}-configuracoes-acoes-inteira`, { fullPage: true });
        await smallTargets(page, `${p}-configuracoes-acoes`);
      });
    }

    if (role === "admin") {
      await step(`${p} configuracoes-acoes`, async () => {
        const r = await page.goto(`${APP}/settings/actions`);
        await shot(page, `${p}-configuracoes-acoes`, { fullPage: true });
        findings.push(`${p}: settings/actions status ${r?.status()}`);
      });
    }

    // Resultados: todos tentam (financeiro, professor e aprovador devem ver 404).
    await step(`${p} resultados`, async () => {
      const r = await page.goto(`${APP}/results`);
      await shot(page, `${p}-resultados`);
      if (role === "dono" || role === "admin") {
        await shot(page, `${p}-resultados-inteira`, { fullPage: true });
        await smallTargets(page, `${p}-resultados`);
        const prev = page.getByRole("link", { name: /anterior|Mês anterior/i }).first();
        if (await prev.count()) {
          await prev.click();
          await page.waitForLoadState("networkidle");
          await shot(page, `${p}-resultados-mes-anterior`, { fullPage: true });
        }
        await page.goto(`${APP}/results`);
        for (const metric of ["reengagement", "attendance_rate", "delinquency_rate"]) {
          const href = await page.locator(`[data-metric=${metric}] a`).last().getAttribute("href");
          if (!href) continue;
          await page.goto(`${BASE}${href}`);
          await shot(page, `${p}-resultados-registros-${metric}`, { fullPage: true });
          await page.goto(`${APP}/results`);
        }
      } else {
        findings.push(`${p}: /results status ${r?.status()}`);
      }
    });

    await ctx.close();
  }
}

// Carregando: a página de Ações com a rede lenta (o que aparece antes da resposta).
await step("carregando", async () => {
  const ctx = await browser.newContext(SIZES.mobile);
  const page = await signIn(ctx, "demo.dono@beltflow.test");
  await page.goto(APP);
  const client = await ctx.newCDPSession(page);
  await client.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 2500,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  });
  const link = page.getByRole("button", { name: "Abrir menu" });
  await link.click();
  await page.getByRole("link", { name: /^Ações/ }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, "dono-mobile-acoes-carregando.png") });
  console.log("ok carregando");
  await ctx.close();
});

await browser.close();
console.log("\n--- Observações automáticas ---");
for (const f of findings) console.log(f);
