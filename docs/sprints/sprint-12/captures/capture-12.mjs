// Capturas da Sprint 12 com a Academia Demo local: node docs/sprints/sprint-12/captures/capture-12.mjs http://localhost:3100
import { chromium } from "@playwright/test";
const base = process.argv[2];
const dir = new URL(".", import.meta.url);
const browser = await chromium.launch();
for (const [name, width, height] of [
  ["computador", 1280, 900],
  ["celular", 375, 812],
]) {
  const page = await browser.newPage({ viewport: { width, height }, locale: "pt-BR" });
  await page.goto(`${base}/login`);
  await page.getByLabel("E-mail").fill("demo.dono@beltflow.test");
  await page.getByLabel("Senha", { exact: true }).fill("BeltFlow2026");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/app/);
  await page.goto(`${base}/app/academia-demo/results/before`);
  for (const [label, value] of [
    ["De quando são os números", "novembro de 2026"],
    ["De onde saíram", "caderno de presença"],
    ["Frequência média (%)", "62,5"],
    ["Quantas ficaram sem pagar", "12"],
    ["Quantas venceram no mês", "80"],
    ["Alunos ativos", "100"],
    ["Alunos que saíram por mês", "8"],
    ["Matrículas novas por mês", "5"],
    ["Antes do BeltFlow", "10"],
    ["Com o BeltFlow", "4"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole("button", { name: "Salvar números" }).click();
  await page.getByText("Números de antes salvos.").waitFor();
  await page.screenshot({
    path: new URL(`folha-${name}.png`, dir).pathname.slice(1),
    fullPage: true,
  });
  await page.goto(`${base}/app/academia-demo/results`);
  await page.locator('[data-reported="admin_hours"]').waitFor();
  await page.screenshot({
    path: new URL(`resultados-${name}.png`, dir).pathname.slice(1),
    fullPage: true,
  });
}
await browser.close();
