import { readFileSync } from "node:fs";

import { expect, type Page, test } from "./fixtures";

import { SALES_MESSAGE } from "@/lib/sales/contact";
import { salesPageHref } from "@/lib/sales/gate";

import { DEMO, DEMO_PASSWORD, expectTapTarget, signIn } from "./helpers";

// Sprint 21d: a página de vendas e a política de privacidade. Só leitura. O lado depende das variáveis do servidor
// (src/lib/sales/gate.ts), que o spec lê do mesmo lugar. Os dois lados, com um número fictício:
//   npx playwright test sales
//   SALES_PAGE=on NEXT_PUBLIC_SALES_WHATSAPP=<número> npx playwright test sales

/** Como o Next: a variável de ambiente ganha do .env.local. */
function serverEnv(name: string): string | undefined {
  if (process.env[name] !== undefined) return process.env[name];
  try {
    return new RegExp(`^${name}=(.*)$`, "m").exec(readFileSync(".env.local", "utf8"))?.[1];
  } catch {
    return undefined;
  }
}
const whatsapp = salesPageHref({
  SALES_PAGE: serverEnv("SALES_PAGE"),
  NEXT_PUBLIC_SALES_WHATSAPP: serverEnv("NEXT_PUBLIC_SALES_WHATSAPP"),
});

const main = (page: Page) => page.getByRole("main");
const wantToKnow = (page: Page) => page.getByRole("link", { name: /^Quero conhecer/ });

test.describe("desligada", () => {
  test.skip(whatsapp !== null, "a página de vendas está ligada neste servidor");

  test("a página inicial é a de antes, e a política não existe", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Em fase piloto, com acesso por convite.")).toBeVisible();
    await expect(wantToKnow(page)).toHaveCount(0);
    await expect(page.locator('a[href*="wa.me"], a[href="/privacidade"]')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await main(page).getByRole("link", { name: "Criar conta" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    expect((await page.goto("/privacidade"))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  });

  test("quem já entrou vê Abrir o painel", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Criar conta" })).toHaveCount(0);
    await main(page).getByRole("link", { name: "Abrir o painel" }).click();
    await expect(page).toHaveURL(/\/app/);
  });
});

test.describe("ligada", () => {
  test.skip(whatsapp === null, "a página de vendas está desligada neste servidor");

  test("a visita não deixa nada no aparelho e não chama outro site", async ({ page, baseURL }) => {
    const outside: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.protocol.startsWith("http") && url.origin !== new URL(baseURL!).origin)
        outside.push(request.url());
    });
    for (const path of ["/", "/privacidade"]) {
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForLoadState("networkidle");
      await expect(page.locator("form, input, iframe")).toHaveCount(0);
    }
    expect(outside).toEqual([]);
    expect(await page.context().cookies()).toEqual([]);
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  });

  test("Quero conhecer abre o WhatsApp com a mensagem", async ({ page }) => {
    await page.goto("/");
    await expect(wantToKnow(page)).toHaveCount(2);
    for (const link of await wantToKnow(page).all()) {
      const href = (await link.getAttribute("href"))!;
      expect(href).toBe(whatsapp);
      expect(new URL(href).searchParams.get("text")).toBe(SALES_MESSAGE);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  test("preços, telas, perguntas e política de privacidade", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Menos burocracia. Mais Jiu-Jitsu." }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Ver os preços" }).click();
    const plans = page.locator("#precos").getByRole("listitem");
    for (const [name, students, price] of [
      ["Belt Start", 50, "79,90"],
      ["Belt Pro", 200, "149,90"],
      ["Belt Elite", 500, "299,90"],
    ] as const) {
      const plan = plans.filter({ has: page.getByRole("heading", { name, exact: true }) });
      await expect(plan).toContainText(`Até ${students} alunos ativos`);
      await expect(plan).toContainText(price);
      await expect(plan).toContainText("Todos os recursos");
    }

    for (const image of await main(page).getByRole("img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
      expect((await image.getAttribute("alt"))!.length).toBeGreaterThan(20);
    }

    // Pelo teclado, sem depender do mouse.
    const question = page.locator("summary", { hasText: "E se a academia passar do limite" });
    const answer = page.getByText("Nada trava. Você continua cadastrando alunos");
    await expect(answer).toBeHidden();
    await question.focus();
    await page.keyboard.press("Enter");
    await expect(answer).toBeVisible();

    await page.getByRole("link", { name: "Política de privacidade" }).click();
    await expect(page).toHaveURL(/\/privacidade$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Política de privacidade" }),
    ).toBeVisible();
    await expect(page.getByRole("note")).toContainText("Rascunho");
  });

  test("cabe em 360 px, com toque de 44 px, no Claro, no Escuro e no Azul", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const [theme, background] of [
      ["light", "rgb(255, 255, 255)"],
      ["dark", "rgb(23, 24, 27)"],
      ["blue", "rgb(11, 20, 36)"],
    ] as const) {
      await page.context().addCookies([{ name: "beltflow-theme", value: theme, url: baseURL! }]);
      for (const path of ["/", "/privacidade"]) {
        await page.goto(path);
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
          background,
        );
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
        for (const control of await page.locator("header a, main a, main summary, footer a").all())
          if (await control.isVisible()) await expectTapTarget(control);
      }
    }
  });

  test("a imagem de compartilhamento existe e tem o tamanho que diz", async ({ page, request }) => {
    await page.goto("/");
    const meta = (property: string) =>
      page.locator(`meta[property="${property}"]`).getAttribute("content");
    expect(await meta("og:title")).toBe(await page.title());
    // O endereço é o de NEXT_PUBLIC_SITE_URL; aqui vale o arquivo, servido por este servidor.
    const response = await request.get(new URL((await meta("og:image"))!).pathname);
    expect(response.headers()["content-type"]).toBe("image/png");
    const png = await response.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)].map(String)).toEqual([
      await meta("og:image:width"),
      await meta("og:image:height"),
    ]);
    // Acima de uns 300 KB, o WhatsApp deixa a prévia sem imagem.
    expect(png.length).toBeLessThan(300_000);
  });

  test("quem já entrou continua com Abrir o painel", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto("/");
    await expect(wantToKnow(page)).toHaveCount(0);
    await main(page).getByRole("link", { name: "Abrir o painel" }).click();
    await expect(page).toHaveURL(/\/app/);
  });
});
