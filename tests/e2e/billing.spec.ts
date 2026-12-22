import { expect, type Page, test } from "./fixtures";

import {
  type BillingAcademy,
  billingBanner,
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
  reactivateIfSuspended,
  readOnlyNotice,
  subscriptionSettingsUrl,
  SUSPENDED_MESSAGE,
} from "./billing-helpers";
import {
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  openAppMenu,
  PASSWORD,
  SUPER_ADMIN,
  supabaseAs,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { translateDbError } from "@/lib/errors";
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

    // Os números no topo: receita mensal contratada (o MRR, explicado) com o anualizado, recebido,
    // em aberto e testes acabando.
    const numbers = page.getByRole("region", { name: "Números da plataforma" });
    await expect(numbers).toContainText("Receita mensal contratada");
    await expect(numbers).toContainText("O MRR");
    await expect(numbers).toContainText(/Anualizado: R\$/);
    await expect(numbers).toContainText("Recebido no mês");
    await expect(numbers).toContainText("Em aberto");
    await expect(numbers).toContainText("Testes acabando");

    // Uma ação laranja só: "Gerar faturas do mês" (abre a folha; aqui não gera para todas).
    const generateAll = page.getByRole("button", { name: "Gerar faturas do mês" });
    await expect(generateAll).toHaveAttribute("data-variant", "action");
    await expect(page.locator('main [data-variant="action"]')).toHaveCount(1);
    // A folha mostra a prévia antes de gerar (UX-M4): aqui só a prévia, nada grava.
    const allSheet = await openBillingSheet(page, "Gerar faturas do mês");
    await allSheet.getByLabel("Mês de competência").fill(month);
    await allSheet.getByRole("button", { name: "Ver prévia" }).click();
    await expect(allSheet.locator("[data-invoice-preview]")).toBeVisible();
    await expect(allSheet.locator(`[data-preview-slug="${academy.slug}"]`)).toHaveCount(1);
    await allSheet.getByRole("button", { name: "Voltar" }).click();
    await expect(allSheet.getByLabel("Mês de competência")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(allSheet).toBeHidden();

    // Filtro por situação pelas pílulas (o formulário só tem o plano, UX-B4): a academia nova está
    // "Em teste", sem nome de aluno (só a contagem).
    const filters = page.getByRole("search", { name: "Filtrar academias" });
    await expect(filters.getByLabel("Situação")).toHaveCount(0);
    const byStatus = page.getByRole("navigation", { name: "Academias por situação" });
    await byStatus.getByRole("link", { name: /^Em teste/ }).click();
    await page.waitForURL(/situacao=trial/);
    const item = page.locator(`li[data-academy-slug="${academy.slug}"]`);
    await expect(item).toContainText("Em teste");
    await expect(item).toContainText(/0 de \d+ alunos ativos/);
    await byStatus.getByRole("link", { name: /^Suspensa/ }).click();
    await page.waitForURL(/situacao=suspended/);
    await expect(item).toHaveCount(0);

    // A assinatura da academia.
    await page.goto(platformSubscriptionUrl(academy.slug));
    await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
    await expect(planSection(page)).toContainText("Em teste");

    // Gerar a fatura do mês seguinte só desta academia (o teste já termina antes dele): prévia com
    // a academia, valor e vencimento; o aviso diz qual foi criada.
    let sheet = await openBillingSheet(page, "Gerar fatura");
    await generateWithPreview(sheet, month, 1);
    await expect(billingFeedback(page)).toContainText(/^1 fatura de .+ gerada: /);
    await expect(billingFeedback(page)).toContainText(academy.name);
    const invoice = invoiceCard(page, month);
    await expect(invoice).toContainText("Em aberto");
    // O resumo do que está em aberto fica no alto das faturas (UX-M3).
    await expect(page.locator("#faturas [data-open-summary]")).toContainText("Em aberto: R$");

    // Gerar de novo não duplica: a prévia já diz que não há nada a gerar.
    sheet = await openBillingSheet(page, "Gerar fatura");
    await generateWithPreview(sheet, month, 0);
    await page.keyboard.press("Escape");
    await expect(invoiceCard(page, month)).toHaveCount(1);

    // Pagamento parcial, com a confirmação (UX-B2): a fatura fica "Paga em parte".
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await expect(sheet).toContainText(academy.name);
    await sheet.getByLabel("Valor pago (R$)").fill("10,00");
    await sheet.getByLabel("Forma de pagamento").selectOption({ label: "Pix" });
    await sheet.getByLabel("Referência (opcional)").fill("E2E-PARCIAL");
    await sheet.getByRole("button", { name: "Revisar pagamento" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText("R$ 10,00");
    await expect(sheet.locator("[data-confirm-step]")).toContainText("paga em parte");
    // Voltar da confirmação não grava.
    await sheet.getByRole("button", { name: "Voltar" }).click();
    await expect(invoice).toContainText("Em aberto");
    await confirmPayment(sheet, academy.name);
    await expect(billingFeedback(page)).toHaveText("Pagamento registrado.");
    await expect(invoice).toContainText("Paga em parte");
    await expect(invoice).toContainText("R$ 10,00");

    // Valor vazio: a mensagem do app no campo, sem balão do navegador e sem confirmação (UX-B3).
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await sheet.getByLabel("Valor pago (R$)").fill("");
    await sheet.getByRole("button", { name: "Revisar pagamento" }).click();
    await expect(sheet.getByLabel("Valor pago (R$)")).toHaveAttribute("aria-invalid", "true");
    await expect(sheet.locator("[data-confirm-step]")).toHaveCount(0);

    // Valor acima do saldo é recusado pelo banco, no campo.
    await sheet.getByLabel("Valor pago (R$)").fill("99999,00");
    await confirmPayment(sheet, academy.name);
    await expect(sheet.getByLabel("Valor pago (R$)")).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Escape");

    // O resto (o valor sugerido é o saldo): a fatura fica "Paga".
    sheet = await openBillingSheet(page, /^Registrar pagamento da fatura de/);
    await sheet.getByLabel("Forma de pagamento").selectOption({ label: "Transferência" });
    await confirmPayment(sheet, academy.name);
    await expect(billingFeedback(page)).toHaveText("Pagamento registrado.");
    await expect(invoice.getByText("Paga", { exact: true })).toBeVisible();
    await expect(invoice.getByRole("button", { name: /^Registrar pagamento/ })).toHaveCount(0);
    await expect(historySection(page)).toContainText("Registrou pagamento");
    // A plataforma vê quem da equipe fez; nada de centavos crus no histórico.
    await expect(historySection(page)).toContainText("R$ 69,90 na fatura de");
    await expect(historySection(page)).not.toContainText("6990");

    // Suspender fica na área separada (UX-B1), pede motivo e confirmação, que repete o motivo.
    await expect(
      page.locator("[data-risk-actions]").getByRole("button", { name: "Suspender" }),
    ).toBeVisible();
    sheet = await openBillingSheet(page, "Suspender");
    await sheet.getByLabel("Motivo da suspensão").selectOption({ label: "Falta de pagamento" });
    await sheet.getByLabel("Observação").fill("Sem resposta aos contatos");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText(academy.name);
    await expect(sheet.locator("[data-confirm-step]")).toContainText("Falta de pagamento");
    await expect(sheet.locator("[data-confirm-step]")).toContainText("Sem resposta aos contatos");
    await sheet.getByRole("button", { name: "Confirmar suspensão" }).click();
    await expect(billingFeedback(page)).toContainText("Academia suspensa");
    await expect(planSection(page)).toContainText("Suspensa");
    await expect(planSection(page)).toContainText("Falta de pagamento");
    // O histórico mostra o motivo com o rótulo, nunca o código (UX-M1).
    await expect(historySection(page)).toContainText(
      "Falta de pagamento: Sem resposta aos contatos",
    );
    await expect(historySection(page)).not.toContainText("non_payment");
    // Suspensa não gera fatura: o botão nem aparece (UX-M7).
    await expect(page.getByRole("button", { name: "Gerar fatura" })).toHaveCount(0);

    // Com a academia suspensa, a equipe vê a faixa; a ação de criar some e o formulário mostra na
    // hora, no lugar do botão, que a academia está suspensa (UX-A2). Quem decide é o banco: a
    // gravação pela API continua recusada com a mensagem.
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    await expect(billingBanner(page)).toContainText("Academia suspensa: somente leitura");
    await expect(billingBanner(page).getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Novo aluno/ })).toHaveCount(0);
    await page.goto(`/app/${academy.slug}/students/new`);
    await expect(readOnlyNotice(page)).toContainText("Academia suspensa");
    await expect(page.getByRole("button", { name: "Cadastrar aluno" })).toHaveCount(0);
    await page.goto(`/app/${academy.slug}/settings`);
    await expect(billingBanner(page)).toBeVisible();
    await expect(readOnlyNotice(page).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar configurações" })).toHaveCount(0);
    // O banco continua sendo a garantia: a mesma gravação pela API é recusada, com a mensagem.
    const adminApi = await supabaseAs(academy.adminEmail, PASSWORD);
    const refused = await adminApi.rpc("update_academy_settings", {
      p_academy_id: academy.academyId,
      p_name: academy.name,
      p_timezone: "America/Sao_Paulo",
      p_phone: "",
      p_city: "Cidade Suspensa",
      p_state: "",
    });
    expect(translateDbError(refused.error)).toBe(SUSPENDED_MESSAGE);

    // O dono lê a assinatura (leitura não é bloqueada), vê o motivo e o caminho para pagar
    // (UX-A3): a faixa leva a "Como pagar" e, na própria assinatura, não repete o link (UX-B5).
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const howToPay = billingBanner(page).getByRole("link", { name: "Como pagar" });
    await expect(howToPay).toHaveAttribute(
      "href",
      `${subscriptionSettingsUrl(academy.slug)}#como-pagar`,
    );
    await howToPay.click();
    await page.waitForURL((url) => url.pathname === subscriptionSettingsUrl(academy.slug));
    await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Suspensa");
    await expect(page.getByRole("main")).toContainText("Motivo da suspensão");
    await expect(page.getByRole("main")).toContainText("Falta de pagamento");
    await expect(billingBanner(page).getByRole("link")).toHaveCount(0);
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

  // Revisão antes do piloto (R18): academia nova nasce "Em teste", com limite de alunos; a do piloto
  // precisa de um caminho até "Piloto" que não seja o banco.
  test("academia nova entra em piloto, sem cobrança e sem limite, e a data do piloto muda", async ({
    page,
  }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(platformSubscriptionUrl(academy.slug));
    await expect(planSection(page)).toContainText("Em teste");

    // Sem motivo não chega à confirmação, e voltar não grava.
    let sheet = await openBillingSheet(page, "Colocar em piloto");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.getByLabel("Motivo")).toHaveAttribute("aria-invalid", "true");
    await sheet.getByLabel("Motivo").fill("Academia do piloto");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.locator("[data-confirm-step]")).toContainText(academy.name);
    await expect(sheet.locator("[data-confirm-step]")).toContainText("Sem data");
    await sheet.getByRole("button", { name: "Voltar" }).click();
    await expect(planSection(page)).toContainText("Em teste");

    await sheet.getByRole("button", { name: "Continuar" }).click();
    await sheet.getByRole("button", { name: "Confirmar piloto" }).click();
    await expect(billingFeedback(page)).toHaveText("Academia em piloto, sem data de fim.");
    await expect(planSection(page)).toContainText("Piloto");
    await expect(planSection(page)).toContainText("sem limite no piloto");
    await expect(planSection(page)).not.toContainText("Em teste");
    await expect(historySection(page)).toContainText("Academia do piloto");

    // Em piloto não há fatura a gerar: a prévia do mês não traz a academia.
    await expect(page.getByRole("button", { name: "Colocar em piloto" })).toHaveCount(0);
    const month = nextMonth();
    await page.goto(PLATFORM_ACADEMIES_URL);
    const all = await openBillingSheet(page, "Gerar faturas do mês");
    await all.getByLabel("Mês de competência").fill(month);
    await all.getByRole("button", { name: "Ver prévia" }).click();
    await expect(all.locator("[data-invoice-preview]")).toBeVisible();
    await expect(all.locator(`[data-preview-slug="${academy.slug}"]`)).toHaveCount(0);

    // A data é só um lembrete e pode mudar depois.
    await page.goto(platformSubscriptionUrl(academy.slug));
    sheet = await openBillingSheet(page, "Mudar a data do piloto");
    await sheet.getByLabel("Fim do piloto (opcional)").fill(`${month}-20`);
    await sheet.getByLabel("Motivo").fill("Combinado com o mestre");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await sheet.getByRole("button", { name: "Confirmar nova data" }).click();
    const [year, monthNumber] = month.split("-");
    const pilotEnd = `20/${monthNumber}/${year}`;
    await expect(billingFeedback(page)).toHaveText(`Piloto até ${pilotEnd}.`);
    await expect(planSection(page)).toContainText(pilotEnd);

    // O dono não vê faixa nenhuma: nem de teste, nem de limite, nem de cobrança.
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(billingBanner(page)).toHaveCount(0);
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

    // Motivo vazio: a mensagem do app perto do campo, sem balão do navegador (UX-B3).
    sheet = await openBillingSheet(page, "Suspender");
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.getByLabel("Motivo da suspensão")).toHaveAttribute("aria-invalid", "true");
    await expect(sheet.locator("[data-confirm-step]")).toHaveCount(0);

    // "Outro" sem observação não chega à confirmação.
    await sheet.getByLabel("Motivo da suspensão").selectOption({ label: "Outro" });
    await sheet.getByRole("button", { name: "Continuar" }).click();
    await expect(sheet.getByLabel("Observação")).toHaveAttribute("aria-invalid", "true");
    await expect(sheet.locator("[data-confirm-step]")).toHaveCount(0);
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
    await expect(main).toContainText(/Alunos ativos\s*0 de \d+/);
    // Todos os planos incluem todos os recursos (UX-M6); o preço é o "Valor da assinatura".
    await expect(main.locator("[data-plan-includes]")).toContainText(
      "Todos os recursos do BeltFlow",
    );
    await expect(main).toContainText("Valor da assinatura");
    await expect(main).not.toContainText("Mensalidade");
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
    // Recurso que ainda não existe no app não aparece como incluso; todos os planos incluem todos
    // os recursos do app, e o Elite tem o suporte prioritário (UX-M6).
    await expect(page.getByRole("main")).not.toContainText(/domínio personalizado|automações/i);
    await expect(page.locator('li[data-plan-code="start"]')).toContainText(
      "Todos os recursos do BeltFlow",
    );
    await expect(page.locator('li[data-plan-code="elite"]')).toContainText("Suporte prioritário");
    const sheet = await openBillingSheet(page, /^Nova versão do /);
    await expect(sheet.getByLabel("Valor da assinatura (R$)")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/platform/billing-settings");
    await expect(page.getByRole("heading", { name: "Cobrança", level: 1 })).toBeVisible();
    await expect(page.getByLabel("Instruções de pagamento")).toBeVisible();
    await expect(page.getByLabel("Contato de suporte")).toBeVisible();
  });
});
