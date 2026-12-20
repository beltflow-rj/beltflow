/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas "-depois" das correções de UX da Sprint 07b (site público, CRM e Configurações → Site),
// em 1440x900 e 375x812, com os dados fictícios do seed. Só leitura: abre telas e digita em campos,
// mas nunca envia formulário (nenhum pedido, contato, etapa ou conversão é gravado).
// Como usar, sempre contra o ambiente LOCAL (rode da raiz do repositório):
//   1. npm run db:reset
//   2. npx next build && npx next start -p 3000
//   3. node docs/sprints/sprint-07/captures-07b/capture-ux-depois.mjs [prefixos...]
import path from "node:path";

import { chromium } from "@playwright/test";

const OUT = path.join(process.cwd(), "docs", "sprints", "sprint-07", "captures-07b");
const BASE = "http://localhost:3000";
const SITE = `${BASE}/a/academia-demo`;
const LEADS = `${BASE}/app/academia-demo/leads`;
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

const wanted = (name) => ONLY.length === 0 || ONLY.some((p) => name.startsWith(p));

async function shot(page, name, { fullPage = false } = {}) {
  if (!wanted(name)) return;
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}-depois.png`), fullPage });
  console.log("ok", name);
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

/** O endereço da ficha de um interessado do seed, pelo nome (na lista da etapa). */
async function leadHref(page, name, stage) {
  await page.goto(stage ? `${LEADS}?stage=${stage}` : LEADS);
  const link = page.getByRole("link", { name: new RegExp(name) }).first();
  return link.getAttribute("href");
}

const browser = await chromium.launch();
for (const [size, options] of Object.entries(SIZES)) {
  // Site público (sem sessão).
  const visitor = await browser.newContext(options);
  const page = await visitor.newPage();
  await page.goto(SITE);
  await shot(page, `site-${size}-primeira-dobra`);
  await shot(page, `site-${size}-pagina-inteira`, { fullPage: true });
  // Formulário: erros do envio vazio, depois o nome corrigido (o erro dele some).
  const form = page.locator('form[action$="/interesse"]');
  const submit = form.getByRole("button", { name: "Enviar pedido" });
  await submit.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await submit.click();
  await form.getByLabel("Seu nome").fill("M");
  await form.getByLabel("Seu nome").scrollIntoViewIfNeeded();
  await shot(page, `site-${size}-formulario-erros`);
  await form.getByLabel("Seu nome").fill("Maria Fictícia");
  await shot(page, `site-${size}-formulario-erro-corrigido`);
  // "Para mim" com 15 anos: o aviso com o botão que troca.
  await page.goto(SITE);
  await page.reload();
  await form.getByRole("radio", { name: "Para mim" }).check();
  await form.getByLabel("Idade de quem vai treinar").fill("15");
  await form.getByRole("button", { name: /Trocar para/ }).scrollIntoViewIfNeeded();
  await shot(page, `site-${size}-formulario-menor-para-mim`);
  await page.goto(`${SITE}/obrigado`);
  await shot(page, `site-${size}-obrigado`);
  await page.goto(`${BASE}/a/academia-vizinha`);
  await shot(page, `site-${size}-404`);
  await visitor.close();

  // CRM e Configurações (dono).
  const team = await browser.newContext(options);
  const app = await signIn(team, "demo.dono@beltflow.test");
  await app.goto(LEADS);
  await shot(app, `crm-${size}-interessados-lista`, { fullPage: size === "mobile" });
  for (const [name, stage, label] of [
    ["Carla Interessada", "new", "ficha-novo"],
    ["Paulo Contatado", "contacted", "ficha-contatado"],
    ["Igor Agendado", "trial_scheduled", "ficha-aula-agendada"],
    ["Lúcia Perdida", "lost", "ficha-perdido"],
  ]) {
    const href = await leadHref(app, name, stage);
    if (!href) {
      console.warn(`AVISO: ${name} não encontrado`);
      continue;
    }
    await app.goto(`${BASE}${href}`);
    await shot(app, `crm-${size}-${label}`, { fullPage: true });
  }
  const minor = await leadHref(app, "Marcos Pai Interessado", "new");
  if (minor) {
    await app.goto(`${BASE}${minor}/convert`);
    await shot(app, `crm-${size}-virou-aluno-crianca`, { fullPage: true });
  }
  await app.goto(`${BASE}/app/academia-demo/settings/site`);
  await shot(app, `crm-${size}-configuracoes-site`, { fullPage: true });
  await team.close();
}
await browser.close();
