/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2 "claro" (frente DESIGN-CLARO, 19/12/2026): os blocos grandes em azul-marinho
// chapado viraram claros (cartão de destaque, item ativo da barra lateral, painel das telas de entrada
// e a página inicial). Percorre Visão geral, Graduações, Frequência, a chamada, Financeiro,
// Certificados, Login e a página inicial, no computador e no celular, com os dados fictícios do seed.
// Só leitura: entra com o usuário de teste e abre páginas (GET); nunca envia outro formulário.
// Como usar, sempre contra o ambiente LOCAL já no ar (app em http://localhost:3000, com o seed):
//   node docs/design/v2-implementation/claro/capture.mjs [prefixo]
//   O prefixo (padrão "depois") vai no nome dos arquivos.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const PREFIX = process.argv[2] ?? "depois";
const COMMON = { locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "light" };
const DEVICES = {
  computador: { ...COMMON, viewport: { width: 1440, height: 960 } },
  celular: {
    ...COMMON,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};

async function shot(page, name, device) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600); // a entrada do Beltinho
  await page.screenshot({
    path: path.join(OUT, `${PREFIX}-${name}-${device}.png`),
    fullPage: true,
  });
  console.log(`${name} ${device}`);
}

async function firstHref(page, url, pattern) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  return hrefs.find((h) => h && pattern.test(h)) ?? null;
}

/**
 * Prévia do tom laranja ("Chamada em dia") sobre uma chamada do seed: troca só as classes e o texto
 * do cartão no navegador (nada é gravado). As classes do tom laranja já estão no CSS, porque o
 * componente as declara.
 */
async function orangePreview(page, url, device) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    const card = document.querySelector("[data-slot=highlight-card]");
    if (!card) return;
    const swap = (from, to) => {
      for (const c of [...card.classList])
        if (c.includes(from)) card.classList.replace(c, c.replace(from, to));
    };
    swap("highlight-border", "highlight-warm-border");
    swap("highlight-tint", "highlight-warm");
    swap("highlight-line", "highlight-warm-line");
    swap("143_179_238/0.22", "255_170_125/0.2");
    card.dataset.tone = "orange";
    const eyebrow = card.querySelector("p");
    eyebrow?.classList.replace("text-brand", "text-action-ink");
    if (eyebrow) eyebrow.textContent = "Chamada em dia";
    const title = card.querySelector("h1, h2");
    if (title) title.textContent = "14 de 18 presentes";
    const body = card.querySelector("[class*='grid-area:body']");
    if (body) body.textContent = "4 faltas registradas. Agora é só fechar a chamada.";
  });
  await page.waitForTimeout(400);
  await page.locator("[data-slot=highlight-card]").screenshot({
    path: path.join(OUT, `${PREFIX}-destaque-laranja-${device}.png`),
  });
  console.log(`destaque-laranja ${device}`);
}

const browser = await chromium.launch();
try {
  for (const [device, options] of Object.entries(DEVICES)) {
    const context = await browser.newContext(options);
    const page = await context.newPage();

    await page.goto(BASE);
    await shot(page, "inicio", device);
    await page.goto(`${BASE}/login`);
    await shot(page, "login", device);

    await page.getByLabel("E-mail").fill("demo.dono@beltflow.test");
    await page.getByLabel("Senha").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));

    const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    });
    const session =
      (await firstHref(page, `${ACADEMY}/attendance`, /\/attendance\/[0-9a-f-]{36}$/)) ??
      (await firstHref(
        page,
        `${ACADEMY}/attendance?date=${yesterday}`,
        /\/attendance\/[0-9a-f-]{36}$/,
      ));

    const pages = [
      ["visao-geral", ACADEMY],
      ["graduacoes", `${ACADEMY}/graduation`],
      ["frequencia", `${ACADEMY}/attendance`],
      ["chamada", session && `${BASE}${session}`],
      ["financeiro", `${ACADEMY}/finance`],
      ["certificados", `${ACADEMY}/graduation/certificates`],
    ];
    for (const [name, url] of pages) {
      if (!url) {
        console.warn(`sem link para ${name} no seed`);
        continue;
      }
      await page.goto(url);
      await shot(page, name, device);
    }
    if (device === "celular") {
      await page.goto(ACADEMY);
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: /menu/i }).first().click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(OUT, `${PREFIX}-menu-celular.png`) });
      console.log("menu celular");
    }
    if (session) await orangePreview(page, `${BASE}${session}`, device);
    await context.close();
  }
} finally {
  await browser.close();
}
