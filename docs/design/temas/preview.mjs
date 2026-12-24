/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Prévia das três versões visuais (24/12/2026), antes de construir: as mesmas telas do app local, com o
// seed fictício, em quatro jeitos. "azul" e "claro-hoje" são o app como está; "claro" e "escuro" trocam só
// as cores no navegador, por CSS injetado. Só leitura.
//   node docs/design/temas/preview.mjs [http://localhost:3100]
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? "http://localhost:3100";

const WHITE = `:root:root {
  --background: #ffffff; --card: #ffffff; --secondary: #f3f5f8; --muted: #f3f5f8; --accent: #f3f5f8;
  --border: #e3e7ed; --brand-soft: #f1f5fb; --sidebar-active: #f1f5fb; --sidebar-active-border: #dde6f3;
  --highlight-tint: #f6f9fd; --highlight-border: #e3e7ed;
  --elevation-card: 0 1px 2px rgb(14 23 38 / 0.04), 0 8px 24px -18px rgb(14 23 38 / 0.14); }`;
const GRAPHITE = `:root:root {
  --background: #17181b; --card: #1f2125; --popover: #1f2125; --sidebar: #1f2125;
  --foreground: #eeeff1; --card-foreground: #eeeff1; --popover-foreground: #eeeff1; --sidebar-foreground: #eeeff1;
  --secondary: #2a2d32; --muted: #2a2d32; --accent: #2a2d32; --secondary-foreground: #eeeff1; --accent-foreground: #eeeff1;
  --muted-foreground: #b4b8bf; --border: #33363c; --input: #484c54;
  --brand: #a9c4f0; --primary: #a9c4f0; --primary-foreground: #17181b; --ring: #a9c4f0;
  --navy-deep: #111214; --brand-soft: #2a2d32; --info-soft: #262c36;
  --sidebar-active: #2a2d32; --sidebar-active-foreground: #eeeff1; --sidebar-active-border: #484c54;
  --highlight: #1f2125; --highlight-tint: #2a2d32; --highlight-border: #3d4046; --highlight-line: #ffffff0d; }`;
const THEMES = [
  ["azul", "dark", ""],
  ["claro-hoje", "light", ""],
  ["claro", "light", WHITE],
  ["escuro", "dark", GRAPHITE],
];
const PAGES = [
  ["visao-geral", ""],
  ["alunos", "/students"],
  ["financeiro", "/finance"],
];

const browser = await chromium.launch();
await Promise.all(
  THEMES.map(async ([theme, colorScheme, css]) => {
    const context = await browser.newContext({
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      colorScheme,
      bypassCSP: true,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/login`);
    await page.getByLabel("E-mail").fill("demo.dono@beltflow.test");
    await page.getByLabel("Senha", { exact: true }).fill("BeltFlow2026");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/app/);
    const shot = async (name, url) => {
      await page.goto(`${BASE}/app/academia-demo${url}`);
      await page.waitForLoadState("networkidle");
      if (css) await page.addStyleTag({ content: css });
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) });
      console.log(theme, name);
    };
    for (const [name, url] of PAGES) await shot(name, url);
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("celular", "");
    await context.close();
  }),
);
await browser.close();
