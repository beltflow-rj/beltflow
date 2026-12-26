import { expect, type Page, test } from "./fixtures";

import {
  type BillingAcademy,
  billingFeedback,
  confirmPayment,
  createBillingAcademy,
  generateWithPreview,
  historySection,
  invoiceCard,
  nextMonth,
  openSheet,
  PLATFORM_ACADEMIES_URL,
  planSection,
  platformSubscriptionUrl,
  subscriptionSettingsUrl,
} from "./billing-helpers";
import {
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  PASSWORD,
  signIn,
  SUPER_ADMIN,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { loginAs, otherSession } from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 21c — a personalização de R$ 100,00 na fatura, a chave dos e-mails de cobrança e o que a Plataforma diz da geração
// automática. Inteiro no computador e no celular (360 px). A academia é descartável. A rotina em si é do pgTAP (80) e do
// supabase/tests/concurrency/platform_invoices.mjs; o envio, do scripts/rehearsal/invoice-emails.mjs.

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

test.describe("Sprint 21c — Faturas da BeltFlow", () => {
  let academy: BillingAcademy;

  test.beforeEach(async ({ page, isMobile }) => {
    test.setTimeout(180_000);
    if (isMobile) await page.setViewportSize({ width: 360, height: 780 });
    academy = await createBillingAcademy(uniqueSuffix());
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
  });

  test("a personalização: lançada antes da fatura, entra nela, o dono vê a linha, e paga não sai", async ({
    page,
    browser,
  }, testInfo) => {
    const month = nextMonth();
    await page.goto(platformSubscriptionUrl(academy.slug));
    await expect(planSection(page)).toContainText("Não lançada (R$ 100,00, uma vez só)");

    let sheet = await openBillingSheet(page, "Cobrar a personalização");
    await sheet.getByRole("button", { name: "Lançar R$ 100,00" }).click();
    await expect(billingFeedback(page)).toContainText("entra na próxima fatura");
    await expect(planSection(page)).toContainText("R$ 100,00, espera a próxima fatura");
    await expect(page.getByRole("button", { name: "Cobrar a personalização" })).toHaveCount(0);

    // O dono já sabe antes de a fatura sair.
    const ownerContext = await otherSession(browser, testInfo);
    const owner = await ownerContext.newPage();
    if (testInfo.project.name === "mobile")
      await owner.setViewportSize({ width: 360, height: 780 });
    await signIn(owner, academy.ownerEmail, PASSWORD);
    await owner.goto(subscriptionSettingsUrl(academy.slug));
    await expect(owner.locator("main")).toContainText(
      "Personalização do aplicativo: R$ 100,00, uma vez só",
    );

    // A prévia e a fatura saem com o total.
    sheet = await openBillingSheet(page, "Gerar fatura");
    await generateWithPreview(sheet, month, 1);
    await expect(billingFeedback(page)).toContainText("R$ 179,90");
    const card = invoiceCard(page, month);
    await expect(card.locator("[data-invoice-lines]")).toContainText("Mensalidade");
    await expect(card.locator("[data-invoice-lines]")).toContainText("R$ 79,90");
    await expect(card).toContainText("R$ 179,90");
    await expectNoHorizontalScroll(page);

    await owner.reload();
    const mine = invoiceCard(owner, month);
    await expect(mine).toContainText("R$ 179,90");
    await expect(mine.locator("[data-invoice-lines]")).toContainText(
      "Personalização do aplicativo (uma vez só)",
    );
    await expect(owner.locator("[data-open-summary]")).toContainText("Em aberto: R$ 179,90");
    await expectNoHorizontalScroll(owner);

    // Pagou só a mensalidade: falta a personalização, e ela ainda pode sair. Pagou tudo: não sai mais.
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await sheet.getByLabel("Valor pago (R$)").fill("79,90");
    await sheet.getByLabel("Forma de pagamento").selectOption({ label: "Pix" });
    await confirmPayment(sheet, academy.name);
    await expect(card).toContainText("Paga em parte");
    await expect(page.getByRole("button", { name: "Retirar a personalização" })).toBeVisible();
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await expect(sheet.getByLabel("Valor pago (R$)")).toHaveValue("100,00");
    await sheet.getByLabel("Forma de pagamento").selectOption({ label: "Pix" });
    await confirmPayment(sheet, academy.name);
    await expect(planSection(page)).toContainText("já paga no todo ou em parte");
    await expect(page.getByRole("button", { name: "Retirar a personalização" })).toHaveCount(0);
    await owner.reload();
    await expect(invoiceCard(owner, month)).toContainText("Paga");
    await expect(owner.locator("[data-open-summary]")).toHaveCount(0);
    await ownerContext.close();
  });

  test("subiu de plano antes de pagar: a linha sai, e o histórico conta", async ({ page }) => {
    const month = nextMonth();
    await page.goto(platformSubscriptionUrl(academy.slug));
    let sheet = await openBillingSheet(page, "Gerar fatura");
    await generateWithPreview(sheet, month, 1);
    sheet = await openBillingSheet(page, "Cobrar a personalização");
    await sheet.getByRole("button", { name: "Lançar R$ 100,00" }).click();
    await expect(billingFeedback(page)).toContainText("primeira fatura ainda sem pagamento");
    await expect(invoiceCard(page, month)).toContainText("R$ 179,90");

    sheet = await openBillingSheet(page, "Mudar plano");
    await expect(sheet).toContainText("a personalização que ainda não foi paga sai da cobrança");
    const pro = await sheet.getByRole("option", { name: /^Belt Pro/ }).getAttribute("value");
    await sheet.getByLabel("Novo plano").selectOption(pro!);
    await sheet.getByLabel("Motivo").fill("Passou de 50 alunos");
    await sheet.getByRole("button", { name: "Mudar plano" }).click();
    await expect(planSection(page)).toContainText("Belt Pro");
    await expect(invoiceCard(page, month)).not.toContainText("R$ 179,90");
    await expect(invoiceCard(page, month).locator("[data-invoice-lines]")).toHaveCount(0);
    // Nos outros planos, a tela nem oferece.
    await expect(planSection(page)).not.toContainText("Personalização do aplicativo");
    await expect(page.getByRole("button", { name: "Cobrar a personalização" })).toHaveCount(0);
    await expect(historySection(page)).toContainText("Retirou a personalização");
    await expect(historySection(page)).toContainText("Subiu de plano antes de pagar");
  });

  test("desistiu dentro do teste: encerrar cancela a fatura sem pagamento, e a tela diz antes", async ({
    page,
  }) => {
    const month = nextMonth();
    await page.goto(platformSubscriptionUrl(academy.slug));
    let sheet = await openBillingSheet(page, "Gerar fatura");
    await generateWithPreview(sheet, month, 1);
    await expect(invoiceCard(page, month)).toContainText("Em aberto");
    sheet = await openBillingSheet(page, "Encerrar contrato");
    await expect(sheet.getByRole("checkbox")).toHaveCount(0);
    await sheet.getByLabel("Motivo").fill("Não quis continuar");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText(
      "O teste ainda vale: 1 fatura sem pagamento (R$ 79,90) é cancelada junto, e nada é cobrado.",
    );
    await sheet.getByRole("button", { name: "Confirmar encerramento" }).click();
    await expect(billingFeedback(page)).toContainText("1 fatura sem pagamento foi cancelada.");
    await expect(invoiceCard(page, month)).toContainText("Desistiu durante o teste");
    await expectNoHorizontalScroll(page);
  });

  test("fora do teste: encerrar diz quanto fica em aberto e só cancela se a equipe marcar", async ({
    page,
  }) => {
    // Pagando desde o mês passado, com vencimento no dia 28: o mês anterior ficou sem fatura.
    psql(`update public.platform_subscriptions set stored_status = 'active', trial_ends_on = null, due_day = 28,
        billing_starts_on = (date_trunc('month', private.platform_today()) - interval '1 month')::date where academy_id = '${academy.academyId}';
      insert into public.platform_invoice_runs (created_count) values (0);`);
    const previous = psql(
      "select to_char(private.platform_today() - interval '1 month', 'YYYY-MM');",
    ).trim();

    // O alerta diz a academia e o mês, e leva até a folha com o mês já escolhido.
    await page.goto(PLATFORM_ACADEMIES_URL);
    const alert = page.locator("[data-missing-invoices]");
    const link = alert
      .getByRole("link", { name: new RegExp(`${academy.name}.*o vencimento.*já passou`) })
      .first();
    await expectTapTarget(link);
    await expectNoHorizontalScroll(page);
    await link.click();
    await page.waitForURL((url) => url.searchParams.get("mes") === previous);
    let sheet = await openBillingSheet(page, "Gerar fatura");
    await expect(sheet.getByLabel("Mês de competência")).toHaveValue(previous);
    await generateWithPreview(sheet, previous, 1);
    await expect(invoiceCard(page, previous)).toContainText("Em aberto");

    sheet = await openBillingSheet(page, "Encerrar contrato");
    await expect(sheet).toContainText("Fica 1 fatura em aberto, sem pagamento: R$ 79,90.");
    const choice = sheet.getByRole("checkbox", { name: /Cancelar também/ });
    await expect(choice).not.toBeChecked();
    await choice.check();
    await sheet.getByLabel("Motivo").fill("Fechou as portas");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText(
      "1 fatura sem pagamento (R$ 79,90) é cancelada junto.",
    );
    await sheet.getByRole("button", { name: "Voltar" }).click();
    await choice.uncheck();
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText(
      "Fica 1 fatura em aberto, sem pagamento: R$ 79,90.",
    );
    await sheet.getByRole("button", { name: "Confirmar encerramento" }).click();
    await expect(billingFeedback(page)).toContainText("Fica 1 fatura em aberto: R$ 79,90.");
    await expect(invoiceCard(page, previous)).toContainText("R$ 79,90");
    await expect(invoiceCard(page, previous)).not.toContainText("Cancelada");
  });

  test("mudar o vencimento mostra a próxima fatura e o mês que ficaria sem", async ({ page }) => {
    // O cenário sai do dia de hoje. Até o dia 25: vence no 28, e o dia novo é o de hoje. Do 30 em diante: a cobrança começa no
    // mês que vem, no 28, e o dia novo é o 1º. Nos dois, dá para manter o dia antigo. Do 26 ao 29 nenhum par de dias permite
    // isso (o 28 já está perto demais, e o 1º ainda não está): o mês já estava fora do prazo, e o alerta o mostra.
    const day = Number(psql("select extract(day from private.platform_today());"));
    const nextMonthStarts = day >= 30;
    const keeps = day <= 25 || nextMonthStarts;
    const newDay = nextMonthStarts ? 1 : day <= 25 ? day : 20;
    const start = `date_trunc('month', private.platform_today()) + interval '${nextMonthStarts ? 1 : 0} month'`;
    const missing = psql(`select to_char(${start}, 'YYYY-MM');`).trim();
    psql(`update public.platform_subscriptions set stored_status = 'active', trial_ends_on = null, due_day = 28,
        billing_starts_on = (${start})::date where academy_id = '${academy.academyId}';
      insert into public.platform_invoice_runs (created_count) values (0);`);
    await page.goto(platformSubscriptionUrl(academy.slug));
    const sheet = await openBillingSheet(page, "Vencimento e carência");
    const effect = sheet.locator("[data-due-day-effect]");
    await expect(effect).toContainText("Próxima fatura:");
    await expect(effect.getByRole("checkbox")).toHaveCount(0);
    await sheet.getByLabel("Dia do vencimento").fill(String(newDay));
    await expect(effect).toContainText("fica sem fatura automática");
    if (keeps) await expect(effect.getByRole("checkbox")).toBeChecked();
    else {
      await expect(effect).toContainText("já estava fora do prazo");
      await expect(effect.getByRole("checkbox")).toHaveCount(0);
    }
    await sheet.getByRole("button", { name: "Salvar vencimento e carência" }).click();
    if (keeps) {
      await expect(billingFeedback(page)).toContainText("saiu agora, com o dia antigo");
      await expect(invoiceCard(page, missing)).toContainText("28/");
      return;
    }
    await expect(billingFeedback(page)).toContainText("Vencimento e carência salvos.");
    await expect(planSection(page)).toContainText("Todo dia 20");
    await page.goto(PLATFORM_ACADEMIES_URL);
    await expect(
      page.locator("[data-missing-invoices]").getByRole("link", { name: new RegExp(academy.name) }),
    ).toHaveAttribute("href", new RegExp(`mes=${missing}`));
  });

  test("os e-mails de cobrança desligam por academia, e a lista diz da geração automática", async ({
    page,
  }) => {
    await page.goto(platformSubscriptionUrl(academy.slug));
    await expect(planSection(page)).toContainText("Ligados");
    const sheet = await openBillingSheet(page, "E-mails de cobrança");
    await sheet.getByRole("button", { name: "Desligar os e-mails" }).click();
    await expect(billingFeedback(page)).toContainText("E-mails de cobrança desligados.");
    await expect(planSection(page)).toContainText("Desligados");
    await expect(historySection(page)).toContainText("de ligados para desligados");

    await page.goto(PLATFORM_ACADEMIES_URL);
    const run = page.locator("[data-invoice-run]");
    await expect(run).toContainText("Geração automática das faturas");
    await expect(run).not.toHaveAttribute("data-invoice-run", "unknown");
    await expectNoHorizontalScroll(page);
  });
});
