/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2, frente Graduações e Certificados: a tela Graduações, avaliar um aluno,
// confirmar a faixa, os critérios, os certificados, o modelo do certificado e a seção Graduação da
// ficha, no computador e no celular, com os dados fictícios do seed. Só leitura: o script só abre
// páginas (nenhum formulário é enviado, nada é emitido, aprovado nem salvo).
// Como usar, sempre contra o ambiente LOCAL (app em http://localhost:3000, com o seed):
//   node docs/design/v2-implementation/graduacoes/capture.mjs antes
//   node docs/design/v2-implementation/graduacoes/capture.mjs depois
//   O primeiro argumento vira o prefixo dos arquivos.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:3000";
const ACADEMY = `${BASE}/app/academia-demo`;
const PASSWORD = "BeltFlow2026";
const PREFIX = process.argv[2] ?? "depois";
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

/** Captura a página inteira; avisa se ela rola na horizontal (largura maior que a janela). */
async function shot(page, name) {
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  console.log("ok", name);
}

/** Primeiro link da página cujo nome começa com o texto (ex.: "Avaliar "), ou null. */
async function firstHref(page, prefix) {
  const link = page.getByRole("main").getByRole("link", { name: new RegExp(`^${prefix}`) });
  if ((await link.count()) === 0) return null;
  return link.first().getAttribute("href");
}

const browser = await chromium.launch();
try {
  // Os links do aluno saem da própria tela Graduações (dono, que avalia e vê tudo).
  const probe = await signIn(browser, "demo.dono@beltflow.test", DESKTOP);
  await probe.goto(`${ACADEMY}/graduation`);
  await probe.waitForLoadState("networkidle");
  const approve = await firstHref(probe, "Avaliar ");
  const confirm = await firstHref(probe, "Confirmar faixa atual");
  const student = approve ? approve.replace(/\/graduation\/([^/]+)\/approve$/, "/students/$1") : null;
  await probe.context().close();

  const pages = [
    ["graduacoes", `${ACADEMY}/graduation`],
    ["avaliar", approve ? `${BASE}${approve}` : null],
    ["confirmar-faixa", confirm ? `${BASE}${confirm}` : null],
    ["criterios", `${ACADEMY}/graduation/rules`],
    ["certificados", `${ACADEMY}/graduation/certificates`],
    ["modelo-certificado", `${ACADEMY}/settings/certificate`],
    ["ficha-graduacao", student ? `${BASE}${student}` : null],
  ];

  for (const [device, options] of [
    ["computador", DESKTOP],
    ["celular", MOBILE],
  ]) {
    const page = await signIn(browser, "demo.dono@beltflow.test", options);
    for (const [name, url] of pages) {
      if (!url) {
        console.warn(`sem link para ${name}`);
        continue;
      }
      await page.goto(url);
      if (name === "ficha-graduacao") {
        const section = page.getByRole("heading", { level: 2, name: "Graduação" });
        if (await section.count()) await section.first().scrollIntoViewIfNeeded();
      }
      await shot(page, `${PREFIX}-${name}-dono-${device}`);
    }
    await page.context().close();

    // Professor sem a marca "Aprova graduações": só lê.
    const instructor = await signIn(browser, "demo.professor@beltflow.test", options);
    await instructor.goto(`${ACADEMY}/graduation`);
    await shot(instructor, `${PREFIX}-graduacoes-professor-${device}`);
    await instructor.context().close();
  }
} finally {
  await browser.close();
}
