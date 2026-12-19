/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Capturas do design v2, frente "Configurações, Professores, Equipe, plataforma, conta e entrada":
// antes e depois, no computador (1440 px) e no celular (375 px), com os dados fictícios do seed.
// Só leitura: entra, abre as páginas e fotografa. Nenhum formulário é enviado.
// Uso, contra o ambiente LOCAL (servidor em http://localhost:3000, com o seed):
//   node docs/design/v2-implementation/configuracoes/capture.mjs antes
//   node docs/design/v2-implementation/configuracoes/capture.mjs depois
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
const SIZES = {
  computador: { ...COMMON, viewport: { width: 1440, height: 960 } },
  celular: {
    ...COMMON,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};

async function open(browser, size, email) {
  const context = await browser.newContext(SIZES[size]);
  const page = await context.newPage();
  if (email) {
    await page.goto(`${BASE}/login`);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  }
  return page;
}

/** Captura a página inteira; avisa se ela rola na horizontal (largura maior que a janela). */
async function shot(page, url, name) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) console.warn(`AVISO ${name}: rolagem horizontal de ${overflow}px`);
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-${name}.png`), fullPage: true });
  console.log("ok", name);
}

const SCREENS = [
  [
    null,
    [
      ["login", `${BASE}/login`],
      ["criar-conta", `${BASE}/signup`],
      ["esqueci-senha", `${BASE}/forgot-password`],
      ["convite-sem-login", `${BASE}/invite/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`],
      ["nao-encontrada", `${BASE}/pagina-que-nao-existe`],
    ],
  ],
  [
    "superadmin@beltflow.test",
    [
      ["minhas-academias-superadmin", `${BASE}/app`],
      ["plataforma", `${BASE}/platform`],
    ],
  ],
  [
    "demo.dono@beltflow.test",
    [
      ["configuracoes-dono", `${ACADEMY}/settings`],
      ["professores-dono", `${ACADEMY}/instructors`],
      ["equipe-dono", `${ACADEMY}/team`],
      ["conta", `${BASE}/account`],
      ["nova-senha", `${BASE}/update-password`],
      ["academia-nao-encontrada", `${ACADEMY}/students/00000000-0000-4000-8000-000000000000`],
    ],
  ],
  [
    "demo.professor@beltflow.test",
    [
      ["professores-professor", `${ACADEMY}/instructors`],
      ["equipe-professor", `${ACADEMY}/team`],
    ],
  ],
];

const browser = await chromium.launch();
try {
  for (const [email, pages] of SCREENS) {
    for (const size of Object.keys(SIZES)) {
      const page = await open(browser, size, email);
      for (const [name, url] of pages) await shot(page, url, `${name}-${size}`);
      await page.context().close();
    }
  }
} finally {
  await browser.close();
}
