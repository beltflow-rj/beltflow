/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 13: mede o contraste (axe-core, WCAG AA) nas telas de verdade, nas três versões visuais, no
// computador e no celular, e guarda as capturas das principais. Só leitura, contra o app LOCAL com o seed.
//   node docs/design/temas/check.mjs [http://localhost:3100] [pasta para a captura de todas as telas]
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const OUT = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? "http://localhost:3100";
const ALL = process.argv[3];
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const PASSWORD = "BeltFlow2026";
const A = "/app/academia-demo";
const P = "/portal/academia-demo";
// Cada linha é uma sessão: a pessoa e as telas. "lista > padrão" abre o primeiro link da lista que combina.
const PEOPLE = [
  ["", ["/", "/login", "/signup", "/forgot-password", "/portal/termos-e-privacidade"]],
  [
    "demo.dono@beltflow.test",
    [
      A,
      "/actions",
      "/students",
      "/students/new",
      "/students/import",
      "/students/photos",
      "/students/import/undo",
      "/leads",
      "/leads/new",
      "/leads/quarantine",
      "/classes",
      "/classes/new",
    ],
  ],
  [
    "demo.dono@beltflow.test",
    [
      "/attendance",
      "/announcements",
      "/announcements/new",
      "/graduation",
      "/graduation/confirm",
      "/graduation/rules",
      "/graduation/certificates",
      "/finance",
      "/finance/plans",
      "/finance/plans/new",
      "/results",
      "/results/before",
      "/championships",
      "/championships/medals",
      "/championships/new",
    ],
  ],
  [
    "demo.dono@beltflow.test",
    [
      "/instructors",
      "/team",
      "/settings",
      "/settings/actions",
      "/settings/certificate",
      "/settings/export",
      "/settings/history",
      "/settings/site",
      "/settings/subscription",
      "/account",
    ],
  ],
  [
    "demo.dono@beltflow.test",
    [
      " > /actions/[0-9a-f-]{36}",
      "/students > /students/[0-9a-f-]{36}",
      "/leads > /leads/[0-9a-f-]{36}",
      "/classes > /classes/[0-9a-f-]{36}",
      "/attendance > /attendance/[0-9a-f-]{36}",
      "/announcements > /announcements/[0-9a-f-]{36}/edit",
      "/championships > /championships/[0-9a-f-]{36}",
      "/results > /results/[a-z-]+$",
      "/finance/plans > /finance/plans/[0-9a-f-]{36}",
    ],
  ],
  [
    "superadmin@beltflow.test",
    [
      "/platform",
      "/platform/academies",
      "/platform/plans",
      "/platform/messages",
      "/platform/championships",
      "/platform/championships/new",
      "/platform/billing-settings",
      "/platform/academies/academia-demo/subscription",
      "/platform/academies/academia-demo/site",
    ],
  ],
  [
    "demo.aluno@beltflow.test",
    [
      P,
      "/recados",
      "/frequencia",
      "/graduacao",
      "/mensalidades",
      "/certificados",
      "/campeonatos",
      "/horarios",
      "/account",
    ],
  ],
];
const full = (email, url) => {
  if (url.startsWith(A) || url.startsWith("/platform") || url === "/account" || !email || url === P)
    return url;
  return (email.startsWith("demo.aluno") ? P : A) + url;
};
const SHOTS = { [A]: "visao-geral", "/account": "minha-conta", [`${A}/graduation`]: "graduacoes" };

const browser = await chromium.launch();
let failures = 0;
let measured = 0;
const jobs = ["light", "dark", "blue"].flatMap((theme) =>
  PEOPLE.map(([email, urls]) => async () => {
    const context = await browser.newContext({
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      bypassCSP: true,
      // O modo do aparelho sempre ao contrário da versão: ele não pode decidir nada.
      colorScheme: theme === "light" ? "dark" : "light",
    });
    await context.addCookies([{ name: "beltflow-theme", value: theme, url: BASE }]);
    const page = await context.newPage();
    if (email) {
      await page.goto(`${BASE}/login`);
      await page.getByLabel("E-mail").fill(email);
      await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    }
    for (const entry of urls) {
      const [list, pattern] = entry.split(" > ");
      let url = full(email, list);
      if (pattern) {
        const links = async (from) => {
          await page.goto(BASE + from, { waitUntil: "networkidle" });
          return page.$$eval("main a[href]", (as) => as.map((a) => a.getAttribute("href")));
        };
        const matches = (hrefs) => hrefs.find((href) => new RegExp(`^${A}${pattern}`).test(href));
        const hrefs = await links(url);
        let found = matches(hrefs);
        // Hoje pode não ter chamada aberta: procura nos dias anteriores da própria tela.
        for (const day of hrefs.filter((href) => href.includes("/attendance?date=")).reverse())
          found ??= matches(await links(day));
        if (!found) {
          console.log(`sem link ${entry}`);
          continue;
        }
        url = found.split("?")[0];
      }
      const response = await page.goto(BASE + url, { waitUntil: "networkidle" });
      if (!response?.ok()) {
        failures += 1;
        console.log(`NÃO ABRIU ${theme} ${email} ${url}: ${response?.status()}`);
        continue;
      }
      await page.addStyleTag({ content: "*{animation:none!important;transition:none!important}" });
      await page.addScriptTag({ path: AXE });
      for (const [device, width] of [
        ["computador", 1440],
        ["celular", 390],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        const found = await page.evaluate(async () => {
          const { violations } = await globalThis.axe.run(document, {
            runOnly: ["color-contrast"],
          });
          return violations.flatMap((v) =>
            v.nodes.map((n) => `${n.target.join(" ")} | ${n.any[0]?.message}`),
          );
        });
        measured += 1;
        const applied = await page.evaluate(() => document.documentElement.dataset.theme);
        if (applied !== theme) found.push(`versão errada: ${applied}`);
        failures += found.length;
        for (const line of found) console.log(`${theme} ${device} ${url}: ${line}`);
        if (ALL) {
          const name = `${theme}-${email.split("@")[0] || "publico"}${url.replace(/[^a-z-]+/gi, "_")}-${device}`;
          await page.screenshot({ path: path.join(ALL, `${name}.png`), fullPage: true });
        }
        if (SHOTS[url] && !email.startsWith("demo.aluno"))
          await page.screenshot({
            path: path.join(OUT, `pronto-${theme}-${SHOTS[url]}-${device}.png`),
          });
      }
    }
    await context.close();
  }),
);
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  }),
);
await browser.close();
console.log(`${measured} medições, ${failures} problemas.`);
process.exitCode = failures ? 1 : 0;
