import { expect, type Page, test } from "@playwright/test";

import {
  type BillingAcademy,
  billingBanner,
  billingFeedback,
  createBillingAcademy,
  historySection,
  invoiceCard,
  nextMonth,
  openSheet,
  PLATFORM_ACADEMIES_URL,
  planSection,
  platformSubscriptionUrl,
  reactivateIfSuspended,
  subscriptionSettingsUrl,
  SUSPENDED_MESSAGE,
} from "./billing-helpers";
import {
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  formAlert,
  openAppMenu,
  PASSWORD,
  SUPER_ADMIN,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { loginAs } from "./portal-helpers";

// Sprint 09a — Assinaturas da BeltFlow pela tela (contrato 09a, seção 3). Roda no projeto
// "desktop"; o celular (375 px) fica em billing-mobile.spec.ts. Cada teste que muda a assinatura
// usa uma academia descartável (billing-helpers.ts): a Academia Demo fica "Piloto" e só é lida.

/** Abre uma folha pelo botão e espera o formulário dela. */
async function openBillingSheet(page: Page, name: string | RegExp) {
  const trigger = page.getByRole("button", { name }).first();
  await waitForHydration(trigger);
  await trigger.click();
  const sheet = openSheet(page);
  await expect(sheet).toBeVisible();
  return sheet;
}

test.describe("Sprint 09a — Assinaturas", () => {
  test.skip(({ isMobile }) => isMobile, "O celular roda em billing-mobile.spec.ts.");

  let academy: BillingAcademy;

  test.beforeEach(async () => {
    test.setTimeout(180_000);
    academy = await createBillingAcademy(uniqueSuffix());
  });

  test.afterEach(async () => {
    if (academy) await reactivateIfSuspended(academy.academyId);
  });

  test("plataforma: números, filtros, fatura, pagamento parcial e total, suspensão e reativação", async ({
    page,
  }) => {
    const month = nextMonth();
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // Menu da plataforma: Assinaturas, Planos e Cobrança.
    await page.goto("/platform");
    const menu = await openAppMenu(page, "Menu principal");
    await menu.getByRole("link", { name: "Assinaturas" }).click();
    await page.waitForURL((url) => url.pathname === PLATFORM_ACADEMIES_URL);
    await expect(page.getByRole("heading", { name: "Assinaturas", level: 1 })).toBeVisible();

    // Os números no topo: MRR contratado com o anualizado, recebido, em aberto e testes acabando.
    const numbers = page.getByRole("region", { name: "Números da plataforma" });
    await expect(numbers).toContainText("MRR contratado");
    await expect(numbers).toContainText(/Anualizado: R\$/);
    await expect(numbers).toContainText("Recebido no mês");
    await expect(numbers).toContainText("Em aberto");
    await expect(numbers).toContainText("Testes acabando");

    // Uma ação laranja só: "Gerar faturas do mês" (abre a folha; aqui não gera para todas).
    const generateAll = page.getByRole("button", { name: "Gerar faturas do mês" });
    await expect(generateAll).toHaveAttribute("data-variant", "action");
    await expect(page.locator('main [data-variant="action"]')).toHaveCount(1);
    const allSheet = await openBillingSheet(page, "Gerar faturas do mês");
    await expect(allSheet.getByLabel("Mês de competência")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(allSheet).toBeHidden();

    // Filtro por situação: a academia nova está "Em teste", sem nome de aluno (só a contagem).
    const filters = page.getByRole("search", { name: "Filtrar academias" });
    await filters.getByLabel("Situação").selectOption({ label: "Em teste" });
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/situacao=trial/);
    const item = page.locator(`li[data-academy-slug="${academy.slug}"]`);
    await expect(item).toContainText("Em teste");
    await expect(item).toContainText(/0 de \d+ alunos ativos/);
    await filters.getByLabel("Situação").selectOption({ label: "Suspensa" });
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/situacao=suspended/);
    await expect(item).toHaveCount(0);

    // A assinatura da academia.
    await page.goto(platformSubscriptionUrl(academy.slug));
    await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
    await expect(planSection(page)).toContainText("Em teste");

    // Gerar a fatura do mês seguinte só desta academia (o teste já termina antes dele).
    let sheet = await openBillingSheet(page, "Gerar fatura");
    await sheet.getByLabel("Mês de competência").fill(month);
    await sheet.getByRole("button", { name: "Gerar faturas" }).click();
    await expect(billingFeedback(page)).toHaveText("1 fatura gerada.");
    const invoice = invoiceCard(page, month);
    await expect(invoice).toContainText("Em aberto");

    // Gerar de novo não duplica.
    sheet = await openBillingSheet(page, "Gerar fatura");
    await sheet.getByLabel("Mês de competência").fill(month);
    await sheet.getByRole("button", { name: "Gerar faturas" }).click();
    await expect(billingFeedback(page)).toContainText("Nenhuma fatura nova");
    await expect(invoiceCard(page, month)).toHaveCount(1);

    // Pagamento parcial: a fatura fica "Paga em parte".
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await sheet.getByLabel("Valor pago (R$)").fill("10,00");
    await sheet.getByLabel("Forma de pagamento").selectOption({ label: "Pix" });
    await sheet.getByLabel("Referência (opcional)").fill("E2E-PARCIAL");
    await sheet.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(billingFeedback(page)).toHaveText("Pagamento registrado.");
    await expect(invoice).toContainText("Paga em parte");
    await expect(invoice).toContainText("R$ 10,00");

    // Valor acima do saldo é recusado no campo.
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await sheet.getByLabel("Valor pago (R$)").fill("99999,00");
    await sheet.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(sheet.getByLabel("Valor pago (R$)")).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Escape");

    // O resto (o valor sugerido é o saldo): a fatura fica "Paga".
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await sheet.getByLabel("Forma de pagamento").selectOption({ label: "Transferência" });
    await sheet.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(billingFeedback(page)).toHaveText("Pagamento registrado.");
    await expect(invoice.getByText("Paga", { exact: true })).toBeVisible();
    await expect(invoice.getByRole("button", { name: /^Registrar pagamento/ })).toHaveCount(0);
    await expect(historySection(page)).toContainText("Registrou pagamento");
    // A plataforma vê quem da equipe fez; nada de centavos crus no histórico.
    await expect(historySection(page)).toContainText("R$ 69,90 na fatura de");
    await expect(historySection(page)).not.toContainText("6990");

    // Suspender pede motivo e confirmação.
    sheet = await openBillingSheet(page, "Suspender");
    await sheet.getByLabel("Motivo da suspensão").selectOption({ label: "Falta de pagamento" });
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText(academy.name);
    await sheet.getByRole("button", { name: "Confirmar suspensão" }).click();
    await expect(billingFeedback(page)).toContainText("Academia suspensa");
    await expect(planSection(page)).toContainText("Suspensa");
    await expect(planSection(page)).toContainText("Falta de pagamento");

    // Com a academia suspensa, a equipe vê a faixa e a gravação é recusada com a mensagem.
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    await expect(billingBanner(page)).toContainText("Academia suspensa: somente leitura");
    await expect(billingBanner(page).getByRole("link", { name: "Ver assinatura" })).toHaveCount(0);
    await page.goto(`/app/${academy.slug}/settings`);
    await expect(billingBanner(page)).toBeVisible();
    await page.getByLabel("Cidade (opcional)").fill("Cidade Suspensa");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(formAlert(page)).toHaveText(SUSPENDED_MESSAGE);

    // O dono lê a assinatura (leitura não é bloqueada).
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(subscriptionSettingsUrl(academy.slug));
    await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Suspensa");
    await expect(invoiceCard(page, month)).toContainText("Paga");

    // Reativar também pede motivo e confirmação; a equipe volta a gravar.
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(platformSubscriptionUrl(academy.slug));
    sheet = await openBillingSheet(page, "Reativar");
    await sheet.getByLabel("Motivo").fill("Pagamento conferido no extrato");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await sheet.getByRole("button", { name: "Confirmar reativação" }).click();
    await expect(billingFeedback(page)).toContainText("Academia reativada");
    await expect(planSection(page)).not.toContainText("Suspensa");
    await expect(historySection(page)).toContainText("Pagamento conferido no extrato");

    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}/settings`);
    await expect(billingBanner(page)).toHaveCount(0);
    await page.getByLabel("Cidade (opcional)").fill("Cidade Reativada");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.locator("form [role=status]")).toHaveText("Configurações salvas.");
  });

  test("suspender sem motivo em “Outro” é recusado; voltar da confirmação não grava", async ({
    page,
  }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(platformSubscriptionUrl(academy.slug));

    let sheet = await openBillingSheet(page, "Suspender");
    await sheet.getByLabel("Motivo da suspensão").selectOption({ label: "Pedido da academia" });
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await sheet.getByRole("button", { name: "Voltar" }).click();
    await expect(sheet.getByLabel("Motivo da suspensão")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(planSection(page)).toContainText("Em teste");

    sheet = await openBillingSheet(page, "Suspender");
    await sheet.getByLabel("Motivo da suspensão").selectOption({ label: "Outro" });
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await sheet.getByRole("button", { name: "Confirmar suspensão" }).click();
    await expect(sheet.getByLabel("Observação")).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Escape");
    await expect(planSection(page)).toContainText("Em teste");
  });

  test("dono vê a assinatura e a faixa de teste; admin não vê nem pelo endereço", async ({
    page,
  }) => {
    // Dono da academia descartável: "Em teste", com a faixa dos dias que faltam só quando faltam
    // 7 ou menos (a academia nova tem os dias padrão, então a faixa não aparece).
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const nav = await openAppMenu(page);
    await nav.getByRole("link", { name: "Assinatura" }).click();
    await page.waitForURL((url) => url.pathname === subscriptionSettingsUrl(academy.slug));
    const main = page.getByRole("main");
    await expect(main).toContainText("Em teste");
    await expect(main).toContainText(/faltam \d+ dias|falta 1 dia/i);
    await expect(main).toContainText(/0 de \d+ alunos ativos/);
    await expect(main.locator("[data-payment-instructions]")).toBeVisible();
    // Sem botão "Pagar" (B10): o pagamento é registrado pela equipe BeltFlow.
    await expect(main.getByRole("button", { name: /pagar/i })).toHaveCount(0);
    await expect(main.getByRole("link", { name: /^pagar/i })).toHaveCount(0);

    // Admin: sem item no menu e 404 pelo endereço.
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const adminNav = await openAppMenu(page);
    await expect(adminNav.getByRole("link", { name: "Assinatura" })).toHaveCount(0);
    await page.goto(subscriptionSettingsUrl(academy.slug));
    await expectNotFound(page);
  });
});

test.describe("Sprint 09a — Assinatura da Academia Demo (Piloto)", () => {
  test.skip(({ isMobile }) => isMobile, "O celular roda em billing-mobile.spec.ts.");

  test("dono vê o piloto sem fatura; professor e financeiro não veem; plataforma não abre para o dono", async ({
    page,
  }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/settings`);
    await page
      .getByRole("link", { name: /^Assinatura/ })
      .first()
      .click();
    await page.waitForURL((url) => url.pathname === subscriptionSettingsUrl("academia-demo"));
    await expect(page.getByRole("main")).toContainText("Piloto");
    // O piloto não mostra faixa de aviso.
    await expect(billingBanner(page)).toHaveCount(0);

    // A plataforma não existe para o dono.
    await page.goto(PLATFORM_ACADEMIES_URL);
    await expectNotFound(page);
    await page.goto(platformSubscriptionUrl("academia-demo"));
    await expectNotFound(page);

    for (const email of [DEMO.admin, DEMO.instructor, DEMO.financial]) {
      await loginAs(page, email, DEMO_PASSWORD);
      await page.goto(subscriptionSettingsUrl("academia-demo"));
      await expectNotFound(page);
    }
  });

  test("planos e cobrança: catálogo versionado e instruções de pagamento", async ({ page }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform/plans");
    await expect(page.getByRole("heading", { name: "Planos", level: 1 })).toBeVisible();
    for (const code of ["start", "pro", "elite"]) {
      await expect(page.locator(`li[data-plan-code="${code}"]`)).toHaveCount(1);
    }
    // Recurso que ainda não existe no app não aparece como incluso.
    await expect(page.getByRole("main")).not.toContainText(/domínio personalizado|automações/i);
    const sheet = await openBillingSheet(page, /^Nova versão do /);
    await expect(sheet.getByLabel("Mensalidade (R$)")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/platform/billing-settings");
    await expect(page.getByRole("heading", { name: "Cobrança", level: 1 })).toBeVisible();
    await expect(page.getByLabel("Instruções de pagamento")).toBeVisible();
    await expect(page.getByLabel("Contato de suporte")).toBeVisible();
  });
});
