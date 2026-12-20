import { expect, test } from "@playwright/test";

import { expectNoHorizontalScroll, expectTapTarget, waitForHydration } from "./helpers";
import {
  DEMO_SLUG,
  loginAs,
  PORTAL,
  portalPdfUrl,
  portalUrl,
  SEED_STUDENTS,
  seedPortalData,
} from "./portal-helpers";

// Sprint 07a — portal no celular (plano, seção 9: P8). Só no projeto "mobile" (Pixel 7), em 375 px.
// Só lê as contas do seed: re-executável sem `npm run db:reset`.

test.describe("P8 — portal no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "O portal no celular roda no projeto mobile (Pixel 7).");

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
  });

  test("depois de entrar, a faixa e a mensalidade mais próxima estão à vista sem nenhum toque", async ({
    page,
  }) => {
    await loginAs(page, PORTAL.student);
    await page.waitForURL((url) => url.pathname === portalUrl());
    await expect(page.getByRole("heading", { level: 1, name: "Oss, Bia!" })).toBeVisible();
    // Nada foi tocado nem rolado depois do "Entrar".
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // A faixa (nome e desenho) e a mensalidade mais próxima (valor e vencimento) inteiras na tela.
    await expect(page.getByText("Roxa", { exact: true })).toBeInViewport({ ratio: 1 });
    const invoice = page
      .locator('[data-slot="card"]')
      .filter({ has: page.getByRole("heading", { name: "Mensalidade", exact: true }) });
    await expect(invoice.getByText(/^R\$\s?\d/)).toBeInViewport({ ratio: 1 });
    // "Vence em" ou, já vencida, "Venceu em".
    await expect(invoice.getByText(/^Venc(e|eu) em \d{2}\/\d{2}\/\d{4}$/)).toBeInViewport({
      ratio: 1,
    });
    await expectNoHorizontalScroll(page);
  });

  test("a aba aberta e o filho escolhido aparecem inteiros, sem rolar a página", async ({
    page,
  }) => {
    await loginAs(page, PORTAL.guardian);
    await page.waitForURL((url) => url.pathname === "/portal");
    // Lia é a segunda pílula do seletor; Mensalidades fica no fim da faixa de abas.
    await page.goto(portalUrl(DEMO_SLUG, "mensalidades", SEED_STUDENTS.lia));
    await expect(page.getByRole("heading", { level: 1, name: "Mensalidades" })).toBeVisible();
    const tab = page
      .getByRole("navigation", { name: "Portal" })
      .getByRole("link", { name: "Mensalidades" });
    await waitForHydration(tab);
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expect(tab).toBeInViewport({ ratio: 1 });
    const chosen = page
      .getByRole("navigation", { name: "Escolher aluno" })
      .locator('a[aria-current="page"]');
    await expect(chosen).toHaveAttribute("title", "Lia Ramos (fictício)");
    await expect(chosen).toBeInViewport({ ratio: 1 });
    // A pílula mostra só o primeiro nome; o nome inteiro fica no title e no nome acessível.
    await expect(chosen).toContainText("Lia");
    await expect(chosen.locator("[aria-hidden]").last()).toHaveText("Lia");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expectNoHorizontalScroll(page);
  });

  test("baixar o certificado em 2 toques a partir do Início", async ({ page }) => {
    const seed = await seedPortalData();
    await loginAs(page, PORTAL.student);
    await page.waitForURL((url) => url.pathname === portalUrl());
    let taps = 0;

    // 1. A pílula "Certificados" (a faixa de pílulas rola de lado sozinha; a página, não).
    const tab = page.getByRole("navigation", { name: "Portal" }).getByRole("link", {
      name: "Certificados",
    });
    await waitForHydration(tab);
    await expectTapTarget(tab);
    await tab.click();
    taps++;
    await page.waitForURL((url) => url.pathname === portalUrl(DEMO_SLUG, "certificados"));
    await expectNoHorizontalScroll(page);

    // 2. "Baixar PDF": abre o PDF numa aba nova.
    const download = page.getByRole("link", {
      name: `Baixar PDF do certificado nº ${seed.biaActive.number} (abre em nova aba)`,
    });
    await expectTapTarget(download);
    const pdfResponse = page
      .context()
      .waitForEvent(
        "response",
        (r) => new URL(r.url()).pathname === portalPdfUrl(seed.biaActive.id),
      );
    await download.click();
    taps++;
    const response = await pdfResponse;
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");
    // O corpo da resposta da aba nova não fica disponível (o navegador baixa o arquivo): os bytes
    // vêm do mesmo endereço, com a mesma sessão.
    const again = await page.request.get(portalPdfUrl(seed.biaActive.id));
    expect((await again.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(taps, "toques do Início até o PDF").toBeLessThanOrEqual(2);
  });
});
