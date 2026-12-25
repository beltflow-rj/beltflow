import { expect, type Page, test } from "./fixtures";

import {
  type BillingAcademy,
  billingBanner,
  billingFeedback,
  confirmPayment,
  createBillingAcademy,
  generateWithPreview,
  invoiceCard,
  nextMonth,
  openSheet,
  PLATFORM_ACADEMIES_URL,
  planSection,
  platformSubscriptionUrl,
  reactivateIfSuspended,
  readOnlyNotice,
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
    // O formulário de filtro só tem o plano; a situação vem das pílulas (UX-B4).
    const filters = page.getByRole("search", { name: "Filtrar academias" });
    const planSelect = filters.getByLabel("Plano");
    await expectWithinScreenWidth(page, planSelect);
    await expectTapTarget(planSelect);
    await expect(filters.getByLabel("Situação")).toHaveCount(0);
    const byStatus = page.getByRole("navigation", { name: "Academias por situação" });
    for (const link of await byStatus.getByRole("link").all()) {
      await expectTapTarget(link);
    }

    // No celular a lista vem antes dos números (UX-B4).
    const listTop = await page.getByRole("heading", { name: /^Academias/, level: 2 }).boundingBox();
    const numbersTop = await page
      .getByRole("region", { name: "Números da plataforma" })
      .boundingBox();
    expect(listTop && numbersTop && listTop.y < numbersTop.y).toBe(true);

    await byStatus.getByRole("link", { name: /^Em teste/ }).click();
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
    await generateWithPreview(sheet, nextMonth(), 1);
    await expect(billingFeedback(page)).toContainText(/^1 fatura de .+ gerada: /);
    await expectNoHorizontalScroll(page);

    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await expectWithinScreenWidth(page, sheet);
    for (const label of ["Valor pago (R$)", "Data do pagamento", "Forma de pagamento"]) {
      const field = sheet.getByLabel(label);
      await expectWithinScreenWidth(page, field);
      await expectTapTarget(field);
    }
    await sheet.getByLabel("Valor pago (R$)").fill("5,00");
    const review = sheet.getByRole("button", { name: "Revisar pagamento" });
    await expectTapTarget(review);
    await review.click();
    const confirmPay = sheet.getByRole("button", { name: "Confirmar pagamento" });
    await expectWithinScreenWidth(page, confirmPay);
    await expectTapTarget(confirmPay);
    await sheet.getByRole("button", { name: "Voltar" }).click();
    await confirmPayment(sheet, academy.name);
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

    // A faixa da academia suspensa no celular, para a equipe; o cadastro mostra na hora, perto
    // de onde a pessoa tocaria, que a academia está suspensa (UX-A2).
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const banner = billingBanner(page);
    await expect(banner).toContainText("Academia suspensa: somente leitura");
    await expectWithinScreenWidth(page, banner);
    await expectNoHorizontalScroll(page);
    await page.goto(`/app/${academy.slug}/students/new`);
    const notice = readOnlyNotice(page);
    await expect(notice).toContainText("Academia suspensa");
    await expectWithinScreenWidth(page, notice);
    await expect(page.getByRole("button", { name: "Cadastrar aluno" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    // O dono: a faixa leva a "Como pagar", com alvo de 44 px (UX-A3).
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const howToPay = billingBanner(page).getByRole("link", { name: "Como pagar" });
    await expectWithinScreenWidth(page, howToPay);
    await expectTapTarget(howToPay);
    await howToPay.click();
    await page.waitForURL((url) => url.pathname === subscriptionSettingsUrl(academy.slug));
    await expect(page.getByRole("main")).toContainText("Pedido da academia");
    await expectNoHorizontalScroll(page);
  });

  test("a folha fecha com a resposta: a confirmação, no alto, fica com o foco e à vista", async ({
    page,
  }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(platformSubscriptionUrl(academy.slug));
    const sheet = await openBillingSheet(page, "Gerar fatura");
    await generateWithPreview(sheet, nextMonth(), 1);
    await expect(billingFeedback(page)).toContainText(/^1 fatura de .+ gerada: /);
    // Ao acabar de sair da tela, a folha devolve o foco ao botão que a abriu, mais abaixo. Aqui, não.
    await expect(sheet).toBeHidden();
    await page.waitForTimeout(300);
    await expect(billingFeedback(page)).toBeFocused();
    await expect(billingFeedback(page)).toBeInViewport({ ratio: 1 });
    // Fechada à mão, sim.
    const again = await openBillingSheet(page, "Gerar fatura");
    await page.keyboard.press("Escape");
    await expect(again).toBeHidden();
    await expect(page.getByRole("button", { name: "Gerar fatura" })).toBeFocused();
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
