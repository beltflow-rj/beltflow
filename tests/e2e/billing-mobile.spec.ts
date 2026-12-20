import { expect, type Page, test } from "@playwright/test";

import {
  type BillingAcademy,
  billingBanner,
  billingFeedback,
  createBillingAcademy,
  invoiceCard,
  nextMonth,
  openSheet,
  PLATFORM_ACADEMIES_URL,
  planSection,
  platformSubscriptionUrl,
  reactivateIfSuspended,
  subscriptionSettingsUrl,
} from "./billing-helpers";
import {
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  openAppMenu,
  PASSWORD,
  SUPER_ADMIN,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { loginAs } from "./portal-helpers";

// Sprint 09a — Assinaturas no celular (375 px): a lista da plataforma, a assinatura com as folhas,
// a tela do dono e a faixa de aviso sem rolagem lateral, com alvos de 44 px. Só no projeto
// "mobile". A academia é descartável (billing-helpers.ts).

test.use({ viewport: { width: 375, height: 812 } });

async function openBillingSheet(page: Page, name: string | RegExp) {
  const trigger = page.getByRole("button", { name }).first();
  await waitForHydration(trigger);
  await expectWithinScreenWidth(page, trigger);
  await expectTapTarget(trigger);
  await trigger.click();
  const sheet = openSheet(page);
  await expect(sheet).toBeVisible();
  return sheet;
}

test.describe("Sprint 09a — Assinaturas no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "Só no projeto mobile.");

  let academy: BillingAcademy;

  test.beforeEach(async () => {
    test.setTimeout(180_000);
    academy = await createBillingAcademy(uniqueSuffix());
  });

  test.afterEach(async () => {
    if (academy) await reactivateIfSuspended(academy.academyId);
  });

  test("plataforma em 375 px: lista, filtros, fatura, pagamento e suspensão pelas folhas", async ({
    page,
  }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(PLATFORM_ACADEMIES_URL);
    await expect(page.getByRole("heading", { name: "Assinaturas", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);

    const generateAll = page.getByRole("button", { name: "Gerar faturas do mês" });
    await expectWithinScreenWidth(page, generateAll);
    await expectTapTarget(generateAll);
    const filters = page.getByRole("search", { name: "Filtrar academias" });
    for (const label of ["Situação", "Plano"]) {
      const select = filters.getByLabel(label);
      await expectWithinScreenWidth(page, select);
      await expectTapTarget(select);
    }
    for (const link of await page
      .getByRole("navigation", { name: "Academias por situação" })
      .getByRole("link")
      .all()) {
      await expectTapTarget(link);
    }

    await filters.getByLabel("Situação").selectOption({ label: "Em teste" });
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/situacao=trial/);
    const item = page.locator(`li[data-academy-slug="${academy.slug}"]`);
    await expectWithinScreenWidth(page, item);
    await expectNoHorizontalScroll(page);

    // Assinatura: as folhas cabem na tela e os campos têm 44 px.
    await page.goto(platformSubscriptionUrl(academy.slug));
    await expect(planSection(page)).toContainText("Em teste");
    await expectNoHorizontalScroll(page);

    let sheet = await openBillingSheet(page, "Gerar fatura");
    await expectWithinScreenWidth(page, sheet);
    await sheet.getByLabel("Mês de competência").fill(nextMonth());
    await sheet.getByRole("button", { name: "Gerar faturas" }).click();
    await expect(billingFeedback(page)).toHaveText("1 fatura gerada.");
    await expectNoHorizontalScroll(page);

    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await expectWithinScreenWidth(page, sheet);
    for (const label of ["Valor pago (R$)", "Data do pagamento", "Forma de pagamento"]) {
      const field = sheet.getByLabel(label);
      await expectWithinScreenWidth(page, field);
      await expectTapTarget(field);
    }
    await sheet.getByLabel("Valor pago (R$)").fill("5,00");
    await sheet.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(billingFeedback(page)).toHaveText("Pagamento registrado.");
    const invoice = invoiceCard(page, nextMonth());
    await expect(invoice).toContainText("Paga em parte");
    await expectWithinScreenWidth(page, invoice);
    const voidPayment = invoice.getByRole("button", { name: /^Cancelar o pagamento de/ });
    await expectWithinScreenWidth(page, voidPayment);
    await expectTapTarget(voidPayment);

    sheet = await openBillingSheet(page, "Suspender");
    await sheet.getByLabel("Motivo da suspensão").selectOption({ label: "Pedido da academia" });
    const next = sheet.getByRole("button", { name: "Continuar" });
    await expectTapTarget(next);
    await next.click();
    const confirm = sheet.getByRole("button", { name: "Confirmar suspensão" });
    await expectWithinScreenWidth(page, confirm);
    await expectTapTarget(confirm);
    await confirm.click();
    await expect(planSection(page)).toContainText("Suspensa");
    await expectNoHorizontalScroll(page);

    // A faixa da academia suspensa no celular, para a equipe.
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const banner = billingBanner(page);
    await expect(banner).toContainText("Academia suspensa: somente leitura");
    await expectWithinScreenWidth(page, banner);
    await expectNoHorizontalScroll(page);
  });

  test("dono em 375 px: assinatura pelo menu, sem rolagem lateral", async ({ page }) => {
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const nav = await openAppMenu(page);
    const link = nav.getByRole("link", { name: "Assinatura" });
    await expectTapTarget(link);
    await link.click();
    await page.waitForURL((url) => url.pathname === subscriptionSettingsUrl(academy.slug));
    await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Em teste");
    await expectNoHorizontalScroll(page);
    const back = page.getByRole("main").getByRole("link", { name: "Configurações" });
    await expectTapTarget(back);
  });
});
