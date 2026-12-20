/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Revisão visual geral do design v2 (frente DESIGN-COMPARTILHADO): percorre as telas do app com os
// dados fictícios do seed, no computador e no celular, tira a captura da página inteira e mede o
// que precisa ser igual entre as telas (título, raio dos cartões, títulos de seção, botões, rolagem
// horizontal). Só leitura: só abre páginas (GET) e segue links; nunca envia formulário.
// Como usar, sempre contra o ambiente LOCAL já no ar (app em http://localhost:3000, com o seed):
//   node docs/design/v2-implementation/compartilhado/capture.mjs [prefixo] [--only=nome,nome]
//   O prefixo (padrão "depois") vai no nome dos arquivos; --sem-captura só mede.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const SLUG = "academia-demo";
const ACADEMY = `${BASE}/app/${SLUG}`;
const PASSWORD = "BeltFlow2026";
const PREFIX = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "depois";
const ONLY = process.argv
  .find((a) => a.startsWith("--only="))
  ?.slice(7)
  .split(",");
const NO_SHOTS = process.argv.includes("--sem-captura");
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

/** Primeiro link da página cujo href casa com o padrão (para achar ids do seed sem gravar nada). */
async function firstHref(page, url, pattern) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  return hrefs.find((h) => h && pattern.test(h)) ?? null;
}

/** Medidas que devem ser iguais entre as telas. */
async function measure(page) {
  return page.evaluate(() => {
    const px = (v) => Math.round(parseFloat(v));
    const h1 = document.querySelector("main h1");
    const h1s = h1 ? getComputedStyle(h1) : null;
    const radii = new Set();
    for (const c of document.querySelectorAll('main [data-slot="card"]'))
      radii.add(px(getComputedStyle(c).borderTopLeftRadius));
    const h2 = new Set();
    for (const h of document.querySelectorAll("main h2"))
      if (!h.closest('[data-slot="highlight-card"]'))
        h2.add(`${px(getComputedStyle(h).fontSize)}/${getComputedStyle(h).fontWeight}`);
    const buttons = new Set();
    for (const b of document.querySelectorAll("main button, main a[data-slot=button]")) {
      const r = b.getBoundingClientRect();
      if (!r.height) continue;
      buttons.add(
        `${Math.round(r.height)}:${px(getComputedStyle(b).borderTopLeftRadius) >= 20 ? "pill" : px(getComputedStyle(b).borderTopLeftRadius)}`,
      );
    }
    const main = document.querySelector("main");
    const first = main?.firstElementChild;
    return {
      h1: h1s ? `${px(h1s.fontSize)}/${h1s.fontWeight}` : "-",
      mainLeft: first ? Math.round(first.getBoundingClientRect().left) : "-",
      cardRadius: [...radii].join(","),
      h2: [...h2].join(" "),
      buttons: [...buttons].sort().join(" "),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

async function visit(page, name, url, device) {
  if (ONLY && !ONLY.some((o) => name.includes(o))) return;
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  const m = await measure(page);
  console.log(
    [
      name.padEnd(34),
      device.padEnd(10),
      `h1 ${m.h1}`.padEnd(10),
      `left ${m.mainLeft}`.padEnd(9),
      `card ${m.cardRadius}`.padEnd(12),
      `h2 ${m.h2}`.padEnd(26),
      m.overflow > 0 ? `ROLAGEM ${m.overflow}px` : "",
      `btn ${m.buttons}`,
    ].join(" "),
  );
  if (!NO_SHOTS)
    await page.screenshot({
      path: path.join(OUT, `${PREFIX}-${name}-${device}.png`),
      fullPage: true,
    });
}

/**
 * Prévia do destaque laranja ("Chamada em dia", ref-v2-05) sobre uma chamada do seed: o seed não tem
 * chamada aberta com todos marcados, então a prévia troca só as classes e o texto do cartão no
 * navegador (nada é gravado) e captura o cartão.
 */
async function orangePreview(page, url, device) {
  if (ONLY && !ONLY.some((o) => "destaque-laranja".includes(o))) return;
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    const card = document.querySelector("[data-slot=highlight-card]");
    if (!card) return;
    for (const c of [...card.classList]) if (c.startsWith("bg-[radial")) card.classList.remove(c);
    card.classList.add(
      "bg-[radial-gradient(70%_80%_at_92%_18%,rgb(255_170_125/0.5),transparent_62%),linear-gradient(135deg,var(--action-hover)_0%,#a8391a_100%)]",
    );
    const eyebrow = card.querySelector("p");
    eyebrow.classList.replace("text-[#ffb59e]", "text-white");
    eyebrow.textContent = "Chamada em dia";
    card.querySelector("h2").textContent = "14 de 18 presentes";
    const body = card.querySelector("[class*='grid-area:body']");
    body?.classList.replace("text-white/90", "text-white");
    if (body) body.textContent = "4 faltas registradas. Agora é só fechar a chamada.";
  });
  await page.waitForTimeout(300);
  if (!NO_SHOTS)
    await page.locator("[data-slot=highlight-card]").screenshot({
      path: path.join(OUT, `${PREFIX}-destaque-laranja-chamada-em-dia-${device}.png`),
    });
}

const browser = await chromium.launch();
try {
  const desktop = await signIn(browser, "demo.dono@beltflow.test", DESKTOP);
  const mobile = await signIn(browser, "demo.dono@beltflow.test", MOBILE);

  // Ids do seed, achados pelos links das listas.
  const student = await firstHref(desktop, `${ACADEMY}/students`, /\/students\/[0-9a-f-]{36}$/);
  const cls = await firstHref(desktop, `${ACADEMY}/classes`, /\/classes\/[0-9a-f-]{36}$/);
  const plan = await firstHref(
    desktop,
    `${ACADEMY}/finance/plans`,
    /\/finance\/plans\/[0-9a-f-]{36}$/,
  );
  const approve = await firstHref(
    desktop,
    `${ACADEMY}/graduation`,
    /\/graduation\/[0-9a-f-]{36}\/approve$/,
  );
  const confirm = await firstHref(
    desktop,
    `${ACADEMY}/graduation`,
    /\/graduation\/[0-9a-f-]{36}\/confirm$/,
  );
  const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  const session =
    (await firstHref(desktop, `${ACADEMY}/attendance`, /\/attendance\/[0-9a-f-]{36}$/)) ??
    (await firstHref(
      desktop,
      `${ACADEMY}/attendance?date=${yesterday}`,
      /\/attendance\/[0-9a-f-]{36}$/,
    ));
  const guardian = student
    ? await firstHref(desktop, `${BASE}${student}`, /\/guardians\/[0-9a-f-]{36}\/edit$/)
    : null;

  const pages = [
    ["visao-geral", ACADEMY],
    ["alunos", `${ACADEMY}/students`],
    ["aluno-ficha", student && `${BASE}${student}`],
    ["aluno-novo", `${ACADEMY}/students/new`],
    ["aluno-editar", student && `${BASE}${student}/edit`],
    ["responsavel-editar", guardian && `${BASE}${guardian}`],
    ["turmas", `${ACADEMY}/classes`],
    ["turma", cls && `${BASE}${cls}`],
    ["turma-nova", `${ACADEMY}/classes/new`],
    ["frequencia", `${ACADEMY}/attendance`],
    ["chamada", session && `${BASE}${session}`],
    ["graduacoes", `${ACADEMY}/graduation`],
    ["graduacao-aprovar", approve && `${BASE}${approve}`],
    ["graduacao-confirmar", confirm && `${BASE}${confirm}`],
    ["graduacao-regras", `${ACADEMY}/graduation/rules`],
    ["certificados", `${ACADEMY}/graduation/certificates`],
    ["financeiro", `${ACADEMY}/finance`],
    ["planos", `${ACADEMY}/finance/plans`],
    ["plano", plan && `${BASE}${plan}`],
    ["plano-novo", `${ACADEMY}/finance/plans/new`],
    ["professores", `${ACADEMY}/instructors`],
    ["equipe", `${ACADEMY}/team`],
    ["configuracoes", `${ACADEMY}/settings`],
    ["conta", `${BASE}/account`],
  ];
  for (const [name, url] of pages) {
    if (!url) {
      console.warn(`sem link para ${name} no seed`);
      continue;
    }
    await visit(desktop, name, url, "computador");
    await visit(mobile, name, url, "celular");
  }
  if (session) {
    await orangePreview(desktop, `${BASE}${session}`, "computador");
    await orangePreview(mobile, `${BASE}${session}`, "celular");
  }

  const admin = await signIn(browser, "superadmin@beltflow.test", DESKTOP);
  await visit(admin, "plataforma", `${BASE}/platform`, "computador");
  const adminMobile = await signIn(browser, "superadmin@beltflow.test", MOBILE);
  await visit(adminMobile, "plataforma", `${BASE}/platform`, "celular");
} finally {
  await browser.close();
}
