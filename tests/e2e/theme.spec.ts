import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers";

// Sprint 13: Claro, Escuro e Azul em Minha conta. A escolha é do aparelho: vale na hora, ao recarregar, fora
// da conta e na tela de entrada; o site público continua no Claro. O modo do aparelho não decide: aqui ele
// está sempre no escuro.
test.use({ colorScheme: "dark" });

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const WHITE = "rgb(255, 255, 255)";
const GRAPHITE = "rgb(23, 24, 27)";
const NAVY = "rgb(11, 20, 36)";
const option = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}`) });
/** O desenho do logotipo à vista: quem escolhe é a variante `dark:`, não as cores do <body>. */
const logo = (page: Page) =>
  page.locator('a[aria-label^="BeltFlow"] img:visible').first().getAttribute("src");
const openAccount = (page: Page) =>
  signIn(page, "demo.dono@beltflow.test", "BeltFlow2026", { next: "/account" });

/** Segura a gravação da escolha até `release`, que a deixa seguir ou a derruba. */
async function holdSaves(page: Page) {
  const held: { fail: () => Promise<void>; pass: () => Promise<void> }[] = [];
  await page.route("**/account", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    held.push({ fail: () => route.abort(), pass: () => route.continue() });
  });
  return held;
}

test("a pessoa escolhe a versão, e ela continua depois de sair", async ({ page }) => {
  await openAccount(page);
  expect(await background(page)).toBe(WHITE);
  expect(await logo(page)).toContain("beltflow-logo-azul.svg");
  await expect(option(page, "Claro")).toHaveAttribute("aria-pressed", "true");

  await option(page, "Azul").click();
  await expect(page.getByText("Versão Azul guardada neste aparelho.")).toBeVisible();
  expect(await background(page)).toBe(NAVY);
  expect(await logo(page)).toContain("beltflow-logo-azul-claro.svg");

  await option(page, "Escuro").click();
  await expect(page.getByText("Versão Escuro guardada neste aparelho.")).toBeVisible();
  await expect(option(page, "Escuro")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "Azul")).toHaveAttribute("aria-pressed", "false");
  expect(await background(page)).toBe(GRAPHITE);

  // A cor já vem do servidor: o HTML sai com ela, sem piscar.
  const response = await page.goto("/app/academia-demo");
  expect(await response?.text()).toMatch(/<html[^>]*data-theme="dark"/);
  expect(await background(page)).toBe(GRAPHITE);

  // No papel, sempre o Claro, e sem o menu do app.
  await page.emulateMedia({ media: "print" });
  expect(await background(page)).toBe(WHITE);
  await expect(page.locator('a[aria-label^="BeltFlow"] img:visible')).toHaveCount(0);
  await page.emulateMedia({ media: "screen" });

  await page.goto("/account");
  await page.getByRole("button", { name: "Sair" }).first().click();
  await page.waitForURL(/\/login/);
  expect(await background(page)).toBe(GRAPHITE);
  // Onde o logotipo sai no papel, ele é o do Claro.
  await page.emulateMedia({ media: "print" });
  expect(await logo(page)).toContain("beltflow-logo-azul.svg");
  await page.emulateMedia({ media: "screen" });

  // O site público fica no Claro, e a saída dele volta para a versão da pessoa.
  await page.goto("/a/nao-existe");
  expect(await background(page)).toBe(WHITE);
  await page.getByRole("link", { name: "Conheça a BeltFlow" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  expect(await background(page)).toBe(GRAPHITE);
  await page.goto("/a/nao-existe");
  await page.getByRole("link", { name: "BeltFlow, página inicial" }).first().click();
  await page.waitForURL((url) => url.pathname === "/");
  expect(await background(page)).toBe(GRAPHITE);
});

test("a cor muda antes de guardar; se guardar falhar, volta, e a tela diz", async ({ page }) => {
  await openAccount(page);
  const held = await holdSaves(page);
  await option(page, "Azul").click();
  await expect.poll(() => held.length).toBe(1);
  expect(await background(page)).toBe(NAVY);
  await held[0]!.fail();
  await expect(page.getByText("Não foi possível guardar a escolha. Tente de novo.")).toBeVisible();
  expect(await background(page)).toBe(WHITE);
  await expect(option(page, "Claro")).toHaveAttribute("aria-pressed", "true");
});

test("com a internet lenta, vale o último clique", async ({ page }) => {
  await openAccount(page);
  const held = await holdSaves(page);
  await option(page, "Azul").click();
  await option(page, "Escuro").click();
  expect(await background(page)).toBe(GRAPHITE);
  await expect.poll(() => held.length).toBe(1);
  await held[0]!.pass();
  await expect.poll(() => held.length).toBe(2);
  expect(await background(page)).toBe(GRAPHITE);
  await held[1]!.pass();
  await expect(page.getByText("Versão Escuro guardada neste aparelho.")).toBeVisible();
  await page.reload();
  expect(await background(page)).toBe(GRAPHITE);
});

test("aba parada: clicar na versão já marcada grava por cima do que outra aba mudou", async ({
  page,
}) => {
  await openAccount(page);
  const other = await page.context().newPage();
  await other.goto("/account");
  await option(other, "Escuro").click();
  await expect(other.getByText("Versão Escuro guardada neste aparelho.")).toBeVisible();

  await option(page, "Claro").click();
  await expect(page.getByText("Versão Claro guardada neste aparelho.")).toBeVisible();
  await page.reload();
  expect(await background(page)).toBe(WHITE);
});

test("outra aba mudou a versão: Minha conta mostra e pinta a guardada", async ({ page }) => {
  await openAccount(page);
  await page.goto("/app");
  const other = await page.context().newPage();
  await other.goto("/account");
  await option(other, "Escuro").click();
  await expect(other.getByText("Versão Escuro guardada neste aparelho.")).toBeVisible();

  expect(await background(page)).toBe(WHITE);
  await page.locator('a[href="/account"]:visible').first().click();
  await expect(option(page, "Escuro")).toHaveAttribute("aria-pressed", "true");
  expect(await background(page)).toBe(GRAPHITE);
});
