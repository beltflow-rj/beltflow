// O contraste das três versões visuais, em todas as telas que uma conta de teste alcança pelos links. Só o app LOCAL.
//   node scripts/theme-contrast.mjs http://localhost:3000 demo.dono@beltflow.test /app/academia-demo /account
// Mede só texto (axe-core, WCAG AA): ícone e desenho pedem os olhos. Não preenche formulário. No Git Bash do
// Windows, antes: export MSYS_NO_PATHCONV=1 (sem isso, "/app" vira uma pasta).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { chromium } from "@playwright/test";

const [base = "http://localhost:3000", email, ...start] = process.argv.slice(2);
if (new URL(base).hostname !== "localhost" || !email?.endsWith("@beltflow.test") || !start.length)
  throw new Error(
    "Uso: theme-contrast.mjs http://localhost:<porta> <conta>@beltflow.test /tela ...",
  );

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const screen = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" };
/** Uma tela por tipo: a ficha de um aluno vale pela de todos. */
const kind = (path) =>
  path
    .replace(/\?.*/, "")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "ID")
    .replace(/\d{4}-\d{2}(-\d{2})?/g, "DATA");

const browser = await chromium.launch();
const context = await browser.newContext(screen);
const page = await context.newPage();
const open = async (target, path) => {
  const response = await target.goto(base + path);
  await target.waitForLoadState("networkidle");
  return response;
};
await open(page, "/login");
await page.getByLabel("E-mail").fill(email);
await page.getByLabel("Senha").fill("BeltFlow2026");
await page.getByRole("button", { name: "Entrar" }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));
await page.waitForLoadState("networkidle");

const routes = new Map();
const failed = [];
const queue = [...start];
while (queue.length > 0) {
  const path = queue.shift();
  if (routes.has(kind(path))) continue;
  routes.set(kind(path), path);
  try {
    const response = await open(page, path);
    if (response && response.status() >= 500) failed.push(`${path}: ${response.status()}`);
    const links = await page.$$eval("a[href]:not([download])", (all) => all.map((a) => a.href));
    for (const link of links.map((href) => new URL(href)))
      if (
        link.origin === base &&
        !/^\/auth|export|pdf|print|certificate\/preview/.test(link.pathname)
      )
        queue.push(link.pathname + link.search);
  } catch (error) {
    failed.push(`${path}: ${error.message.split("\n")[0]}`);
  }
}
const storageState = await context.storageState();

const problems = new Map();
let measured = 0;
const jobs = ["light", "dark", "blue"].flatMap((theme) =>
  [...routes.values()].map((path) => ({ theme, path })),
);
async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const own = await browser.newContext({ ...screen, storageState });
    try {
      await own.addCookies([{ name: "beltflow-theme", value: job.theme, url: base }]);
      const tab = await own.newPage();
      await open(tab, job.path);
      await tab.evaluate(axe);
      const nodes = await tab.evaluate(async () => {
        for (const details of document.querySelectorAll("details")) details.open = true;
        const { violations } = await globalThis.axe.run(document, { runOnly: ["color-contrast"] });
        return violations.flatMap((violation) =>
          violation.nodes.map(
            (node) => `${node.any[0]?.data?.contrastRatio} ${node.html.slice(0, 160)}`,
          ),
        );
      });
      measured += 1;
      for (const node of nodes) problems.set(`${job.theme} ${node}`, job.path);
    } catch (error) {
      failed.push(`${job.theme} ${job.path}: ${error.message.split("\n")[0]}`);
    } finally {
      await own.close();
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();

for (const [problem, path] of problems) console.error(`CONTRASTE  ${path}  ${problem}`);
for (const failure of failed) console.error(`NÃO MEDIDA  ${failure}`);
process.stdout.write(`${routes.size} telas, ${measured} medições, ${problems.size} problemas.\n`);
if (measured === 0 || problems.size > 0 || failed.length > 0) process.exitCode = 1;
