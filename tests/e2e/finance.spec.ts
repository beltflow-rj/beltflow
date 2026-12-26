import { type Browser, expect, type Page, test } from "./fixtures";

import {
  addDaysIso,
  card,
  confirmEmail,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  PASSWORD,
  SUPER_ADMIN,
  signIn,
  supabaseAnon,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { createRollAcademy, holdActions } from "./missed-rolls-helpers";
import {
  capitalized,
  cleanupFinance,
  competenceIn,
  createStudent,
  currentCompetence,
  DEMO_ACADEMY_ID,
  definition,
  financeSummary,
  financeUrl,
  formatBRL,
  formatCompetence,
  formatDateBR,
  generate,
  invoiceOf,
  invoiceRow,
  letterSuffix,
  loginAs,
  monthParam,
  planIdByName,
  plansUrl,
  SEED_PLAN,
  studentUrl,
  studentWithInvoice,
  subscribe,
  trackPlan,
} from "./finance-helpers";

// Sprint 05 — mensalidades e painel da academia (plano, seção 7: F2, F4, F6, F8; o F7 está em
// finance-mobile.spec.ts). Roda no projeto "desktop". Re-executável sem `npm run db:reset`: cada
// teste cria os próprios alunos e planos, e o afterEach encerra, arquiva e restaura o que mudou
// (ver finance-helpers.ts). Os planos do seed só são lidos.

test.afterEach(async () => {
  await cleanupFinance();
});

/** Nav do topo (desktop e celular). */
function nav(page: Page) {
  return page.getByRole("navigation", { name: "Seções da academia" });
}

/** Folha (diálogo) de pagamento ou cancelamento aberta na tela Financeiro. */
function sheet(page: Page, title: "Registrar pagamento" | "Cancelar mensalidade") {
  return page.getByRole("dialog", { name: title });
}

/** Abre a tela Financeiro já buscando o aluno, e devolve a linha da mensalidade dele. */
async function openInvoiceRow(page: Page, name: string, params: Record<string, string> = {}) {
  await page.goto(financeUrl({ ...params, q: name }));
  const row = invoiceRow(page, name);
  await expect(row).toHaveCount(1);
  return row;
}

/** Seção "Mensalidades" da ficha do aluno. */
function financeCard(page: Page) {
  return card(page, "Mensalidades");
}

/** Uma mensalidade na seção da ficha, pelo título do mês ("Dezembro de 2026"). */
function studentInvoice(page: Page, competence: string) {
  return financeCard(page)
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading", {
        level: 4,
        name: capitalized(formatCompetence(competence)),
        exact: true,
      }),
    });
}

// ======================================================================================
// F4 — matriz de papéis: menu, páginas e controles
// ======================================================================================

test.describe("Sprint 05 — papéis no financeiro (F4)", () => {
  test("menu Financeiro para dono, admin e financeiro; ausente para o professor", async ({
    page,
  }) => {
    for (const email of [DEMO.owner, DEMO.admin, DEMO.financial]) {
      await loginAs(page, email);
      await page.goto(DEMO_BASE);
      await expect(nav(page).getByRole("link", { name: "Financeiro" })).toBeVisible();
    }
    await loginAs(page, DEMO.instructor);
    await page.goto(DEMO_BASE);
    await expect(nav(page).getByRole("link", { name: "Frequência" })).toBeVisible();
    await expect(nav(page).getByRole("link", { name: "Financeiro" })).toHaveCount(0);
  });

  test("o professor sem a marca não vê dinheiro (o liberado: receive-payments.spec.ts): 404 no financeiro e nada de R$ no início nem na ficha", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    // Aluno do seed com plano, desconto e pagamentos (matrícula 2: 15% de desconto).
    const { data: seedStudent } = await owner
      .from("students")
      .select("id")
      .eq("academy_id", DEMO_ACADEMY_ID)
      .eq("registration_number", 2)
      .single();
    const planId = await planIdByName(owner, SEED_PLAN.adult.name);

    await loginAs(page, DEMO.instructor);
    for (const path of [financeUrl(), plansUrl(), `${plansUrl()}/new`, `${plansUrl()}/${planId}`]) {
      await page.goto(path);
      await expectNotFound(page);
    }

    await page.goto(DEMO_BASE);
    await expect(page.getByRole("heading", { level: 2, name: "Agenda de hoje" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Painel da academia" })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("R$");

    await page.goto(studentUrl(seedStudent!.id));
    await expect(page.getByRole("heading", { level: 2, name: "Graduação" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mensalidades" })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("R$");

    // O banco também nega: o RLS não devolve nada e a RPC recusa.
    const instructor = await supabaseAs(DEMO.instructor);
    const { data: invoices } = await instructor.from("invoices").select("id").limit(1);
    expect(invoices).toEqual([]);
    const summary = await instructor.rpc("finance_summary", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_competence: currentCompetence(),
    });
    expect(summary.error?.message).toBe("forbidden");
  });

  test("o admin consulta o financeiro sem nenhum controle de escrita", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Admin ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);
    // Um pagamento parcial: a ficha mostra o pagamento (que o dono poderia estornar).
    const paid = await owner.rpc("record_payment", {
      p_invoice_id: student.invoice.id,
      p_amount_cents: 5000,
      p_paid_on: todayInAcademy(),
      p_method: "pix",
      p_reference: null as unknown as string,
    });
    expect(paid.error, paid.error?.message).toBeNull();
    const planId = await planIdByName(owner, SEED_PLAN.adult.name);
    const monthLabel = formatCompetence(currentCompetence());

    await loginAs(page, DEMO.admin);
    const row = await openInvoiceRow(page, name);
    await expect(row).toContainText("Parcial");
    await expect(page.getByText(/Só o dono e o financeiro registram pagamentos/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Resumo de " + monthLabel })).toBeVisible();
    for (const label of [/Registrar pagamento/, /Cancelar mensalidade/, /Gerar mensalidades de/]) {
      await expect(page.getByRole("button", { name: label })).toHaveCount(0);
    }

    await page.goto(plansUrl());
    await expect(page.getByRole("heading", { level: 1, name: "Planos" })).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: SEED_PLAN.adult.name, exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Só o dono e o financeiro criam, editam e arquivam/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Novo plano" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Editar/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Arquivar|Desarquivar/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Salvar vencimento" })).toHaveCount(0);
    await expect(page.getByText(/^Dia \d+ de cada mês/)).toBeVisible();

    for (const path of [`${plansUrl()}/new`, `${plansUrl()}/${planId}`]) {
      await page.goto(path);
      await expectNotFound(page);
    }

    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    await expect(section).toBeVisible();
    await expect(section).toContainText(SEED_PLAN.adult.name);
    await expect(section).toContainText(formatBRL(5000));
    await expect(
      section.getByText(
        "Para mudar o plano ou registrar pagamentos, fale com o dono ou o financeiro.",
      ),
    ).toBeVisible();
    for (const label of [
      /Registrar pagamento/,
      /Estornar/,
      /Ligar a um plano/,
      /Trocar de plano/,
      /Encerrar plano/,
      /Anular ligação/,
    ]) {
      await expect(section.getByRole("button", { name: label })).toHaveCount(0);
    }

    // O banco recusa a escrita do admin (D-S5-5), mesmo chamando a RPC direto.
    const admin = await supabaseAs(DEMO.admin);
    const denied = await admin.rpc("record_payment", {
      p_invoice_id: student.invoice.id,
      p_amount_cents: 100,
      p_paid_on: todayInAcademy(),
      p_method: "pix",
      p_reference: null as unknown as string,
    });
    expect(denied.error?.message).toBe("forbidden");
  });
});

// ======================================================================================
// Planos
// ======================================================================================

test.describe("Sprint 05 — planos", () => {
  test("cria plano (180 vira 180,00), nome repetido mantém o que foi digitado", async ({
    page,
  }) => {
    const id = letterSuffix();
    const planName = `E2E Plano ${id}`;
    await loginAs(page, DEMO.financial);
    await page.goto(plansUrl());
    await page.getByRole("link", { name: "Novo plano" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Novo plano" })).toBeVisible();

    const nameField = page.getByLabel("Nome do plano");
    const amount = page.getByLabel("Valor mensal (R$)");
    await waitForHydration(amount);
    await nameField.fill(planName);
    await amount.fill("180");
    await amount.blur();
    await expect(amount).toHaveValue("180,00");
    await page.getByLabel("Descrição (opcional)").fill("Plano de teste do E2E");
    await page.getByRole("button", { name: "Criar plano" }).click();

    await expect(page).toHaveURL(new RegExp(`${plansUrl()}$`));
    const item = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { level: 3, name: planName, exact: true }) });
    await expect(item).toContainText("R$ 180,00 por mês");
    await expect(item).toContainText("Nenhum aluno neste plano");
    const owner = await supabaseAs(DEMO.owner);
    const planId = await planIdByName(owner, planName);
    trackPlan(planId);
    const { data: saved } = await owner
      .from("membership_plans")
      .select("amount_cents, description")
      .eq("id", planId)
      .single();
    expect(saved).toEqual({ amount_cents: 18000, description: "Plano de teste do E2E" });

    // Mesmo nome (outra caixa): erro no campo, e os campos voltam com o que foi digitado.
    await page.getByRole("link", { name: "Novo plano" }).click();
    const nameAgain = page.getByLabel("Nome do plano");
    const amountAgain = page.getByLabel("Valor mensal (R$)");
    await waitForHydration(amountAgain);
    await nameAgain.fill(planName.toUpperCase());
    await amountAgain.fill("95,5");
    await amountAgain.blur();
    await expect(amountAgain).toHaveValue("95,50");
    await page.getByRole("button", { name: "Criar plano" }).click();
    await expect(page.getByText("Já existe um plano com esse nome.")).toBeVisible();
    await expect(nameAgain).toHaveAttribute("aria-invalid", "true");
    await expect(nameAgain).toHaveValue(planName.toUpperCase());
    await expect(amountAgain).toHaveValue("95,50");
    await expect(page).toHaveURL(/\/finance\/plans\/new$/);
  });

  test("plano recusado: o foco vai para o primeiro campo com erro ou, sem campo, para a mensagem", async ({
    page,
  }) => {
    await loginAs(page, DEMO.financial);
    await page.goto(`${plansUrl()}/new`);
    const nameField = page.getByLabel("Nome do plano");
    const amount = page.getByLabel("Valor mensal (R$)");
    const save = page.getByRole("button", { name: "Criar plano" });
    await waitForHydration(save);

    // O botão para durante o envio, e o foco caía no começo da página.
    await save.press("Enter");
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(nameField).toBeFocused();

    // Enter num campo certo: o foco sai dele para o que tem erro.
    await nameField.fill(`E2E Plano Foco ${letterSuffix()}`);
    await nameField.press("Enter");
    await expect(nameField).not.toHaveAttribute("aria-invalid", "true");
    await expect(amount).toBeFocused();

    // Sem resposta não há campo com erro. A falha espera o navegador tirar o foco do botão parado.
    await amount.fill("95,50");
    await page.route(`**${plansUrl()}/new`, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await page.waitForFunction(() => document.activeElement === document.body);
      await route.abort();
    });
    const alert = page.locator("main form").getByRole("alert");
    for (const attempt of [1, 2]) {
      await save.press("Enter");
      await expect(alert, `envio ${attempt}`).toBeFocused();
      await expect(alert).toContainText("Não recebemos a resposta do servidor.");
    }
  });

  test("editar o valor não muda mensalidade já gerada; plano com aluno não arquiva; arquiva e desarquiva", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const id = letterSuffix();
    const planName = `E2E Plano Valor ${id}`;
    const studentName = `E2E Fin Valor ${id}`;
    const owner = await supabaseAs(DEMO.owner);
    const created = await owner.rpc("save_membership_plan", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_plan_id: null as unknown as string,
      p_name: planName,
      p_amount_cents: 18000,
      p_description: null as unknown as string,
    });
    expect(created.error, created.error?.message).toBeNull();
    const planId = created.data as string;
    trackPlan(planId);
    const student = await studentWithInvoice(owner, studentName, { planName });
    expect(student.invoice.amount_cents).toBe(18000);

    await loginAs(page, DEMO.owner);
    await page.goto(plansUrl());
    const item = () =>
      page
        .getByRole("listitem")
        .filter({ has: page.getByRole("heading", { level: 3, name: planName, exact: true }) });
    await item()
      .getByRole("link", { name: `Editar o plano ${planName}` })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Editar plano" })).toBeVisible();
    const amount = page.getByLabel("Valor mensal (R$)");
    await expect(amount).toHaveValue("180,00");
    await expect(
      page.getByText("Mudar o valor vale para as próximas mensalidades.", { exact: false }),
    ).toBeVisible();
    await waitForHydration(amount);
    await amount.fill("200");
    await amount.blur();
    await expect(amount).toHaveValue("200,00");
    await page.getByRole("button", { name: "Salvar plano" }).click();
    await expect(page).toHaveURL(new RegExp(`${plansUrl()}$`));
    await expect(item()).toContainText("R$ 200,00 por mês");

    // Com aluno ligado: no lugar de "Arquivar", a explicação.
    await expect(item()).toContainText("1 aluno neste plano");
    await expect(item()).toContainText(
      "Para arquivar, troque antes o plano do aluno ligado a ele, na ficha de cada aluno.",
    );
    await expect(item().getByRole("button", { name: /Arquivar/ })).toHaveCount(0);

    // A mensalidade já gerada continua com o valor antigo; o previsto do plano é o novo.
    const row = await openInvoiceRow(page, studentName);
    await expect(definition(row, "Valor")).toHaveText("R$ 180,00");
    expect((await invoiceOf(owner, student.id, currentCompetence())).amount_cents).toBe(18000);
    await page.goto(studentUrl(student.id));
    await expect(definition(financeCard(page), "Valor previsto")).toContainText("R$ 200,00");
    await expect(definition(studentInvoice(page, currentCompetence()), "Valor")).toHaveText(
      "R$ 180,00",
    );

    // Sem aluno ligado, arquiva (com confirmação) e desarquiva.
    const { data: sub } = await owner
      .from("student_subscriptions")
      .select("id")
      .eq("student_id", student.id)
      .is("ends_on", null)
      .single();
    const ended = await owner.rpc("end_subscription", {
      p_subscription_id: sub!.id,
      p_ends_on: todayInAcademy(),
    });
    expect(ended.error, ended.error?.message).toBeNull();
    await page.goto(plansUrl());
    await expect(item()).toContainText("Nenhum aluno neste plano");
    const archive = item().getByRole("button", { name: `Arquivar o plano ${planName}` });
    await waitForHydration(archive);
    await archive.click();
    await item().getByRole("button", { name: "Confirmar arquivamento" }).click();
    const archivedSection = page.getByRole("group").filter({
      has: page.getByRole("heading", { name: /^Planos arquivados \(\d+\)$/ }),
    });
    await expect(page.getByRole("heading", { name: /^Planos arquivados \(\d+\)$/ })).toBeVisible();
    await expect(
      page
        .getByRole("heading", { level: 2, name: "Planos ativos" })
        .locator("..")
        .getByRole("heading", { level: 3, name: planName, exact: true }),
    ).toHaveCount(0);
    await page.getByRole("heading", { name: /^Planos arquivados \(\d+\)$/ }).click();
    const restore = archivedSection.getByRole("button", {
      name: `Desarquivar o plano ${planName}`,
    });
    await waitForHydration(restore);
    await restore.click();
    await expect(
      page
        .getByRole("heading", { level: 2, name: "Planos ativos" })
        .locator("..")
        .getByRole("heading", { level: 3, name: planName, exact: true }),
    ).toBeVisible();
  });

  test("vencimento padrão: 0 e 32 dão erro no campo; 31 é salvo", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const { data: before } = await owner
      .from("academy_settings")
      .select("default_due_day")
      .eq("academy_id", DEMO_ACADEMY_ID)
      .single();
    const original = before!.default_due_day;
    try {
      await loginAs(page, DEMO.financial);
      await page.goto(plansUrl());
      const field = page.getByLabel("Dia de vencimento padrão");
      const save = page.getByRole("button", { name: "Salvar vencimento" });
      await waitForHydration(save);
      for (const wrong of ["0", "32"]) {
        await field.fill(wrong);
        await save.click();
        await expect(page.getByText("O dia de vencimento vai de 1 a 31.")).toBeVisible();
        await expect(field).toHaveAttribute("aria-invalid", "true");
        await expect(field).toHaveValue(wrong);
      }
      await field.fill("31");
      await save.click();
      await expect(
        page.getByRole("status").filter({ hasText: "Vencimento padrão salvo." }),
      ).toBeVisible();
      await page.reload();
      await expect(page.getByLabel("Dia de vencimento padrão")).toHaveValue("31");
      const { data: after } = await owner
        .from("academy_settings")
        .select("default_due_day")
        .eq("academy_id", DEMO_ACADEMY_ID)
        .single();
      expect(after!.default_due_day).toBe(31);
    } finally {
      const restored = await owner.rpc("update_finance_settings", {
        p_academy_id: DEMO_ACADEMY_ID,
        p_default_due_day: original,
      });
      expect(restored.error, restored.error?.message).toBeNull();
    }
  });
});

// ======================================================================================
// Tela Financeiro: geração (F2), pagamento, cancelamento, filtros, meses e resumo (F6)
// ======================================================================================

test.describe("Sprint 05 — tela Financeiro", () => {
  test("gerar mensalidades do mês seguinte mostra a contagem e, rodando de novo, nada a gerar (F2)", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Geracao ${letterSuffix()}`;
    const student = await createStudent(owner, name);
    await subscribe(
      owner,
      student.id,
      await planIdByName(owner, SEED_PLAN.twice.name),
      todayInAcademy(),
    );
    const next = competenceIn(1);
    const nextLabel = formatCompetence(next);

    await loginAs(page, DEMO.financial);
    await page.goto(financeUrl({ month: monthParam(next) }));
    const generate_ = page.getByRole("region", { name: `Gerar mensalidades de ${nextLabel}` });
    await expect(generate_).toBeVisible();
    const previewLine = generate_.getByText(/^\d+ mensalidades? ser(á|ão) gerada/);
    await expect(previewLine).toBeVisible();
    const expected = Number(/^(\d+)/.exec((await previewLine.textContent()) ?? "")?.[1]);
    expect(expected).toBeGreaterThanOrEqual(1);

    const trigger = generate_.getByRole("button", { name: `Gerar mensalidades de ${nextLabel}` });
    await waitForHydration(trigger);
    await trigger.click();
    // A pergunta repete a contagem e o total que estão no cartão.
    const total = await definition(generate_, "Total").textContent();
    await expect(
      generate_.getByText(
        `Confirma a geração de ${expected} ${expected === 1 ? "mensalidade" : "mensalidades"} de ${nextLabel}, no total de ${total}?`,
      ),
    ).toBeVisible();
    await generate_.getByRole("button", { name: "Confirmar geração" }).click();
    await expect(generate_.getByRole("status")).toHaveText(
      expected === 1
        ? `1 mensalidade gerada para ${nextLabel}.`
        : `${expected} mensalidades geradas para ${nextLabel}.`,
    );

    // A mensalidade do aluno aparece no mês seguinte, com o valor do plano.
    const row = await openInvoiceRow(page, name, { month: monthParam(next) });
    await expect(definition(row, "Valor")).toHaveText(formatBRL(SEED_PLAN.twice.cents));
    await expect(row).toContainText("Em aberto");

    // Rodando de novo: nada a gerar, sem o botão, e o banco não duplica.
    await page.goto(financeUrl({ month: monthParam(next) }));
    await expect(generate_.getByText(`Nada a gerar em ${nextLabel} agora.`)).toBeVisible();
    await expect(generate_.getByText("0 mensalidades serão geradas.")).toHaveCount(0);
    await expect(generate_.getByRole("button", { name: /Gerar mensalidades de/ })).toHaveCount(0);
    expect(await generate(owner, next)).toBe(0);
    const { count } = await owner
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("student_id", student.id)
      .eq("competence", next);
    expect(count).toBe(1);
  });

  test("registrar pagamento integral e parcial; data futura e valor acima do saldo dão erro sem fechar a folha", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const id = letterSuffix();
    const fullName = `E2E Fin Integral ${id}`;
    const partialName = `E2E Fin Parcial ${id}`;
    const full = await studentWithInvoice(owner, fullName);
    const partial = await studentWithInvoice(owner, partialName);
    const today = todayInAcademy();
    const monthLabel = formatCompetence(currentCompetence());

    await loginAs(page, DEMO.financial);

    // Integral: o valor sugerido é o que falta e a data é hoje.
    let row = await openInvoiceRow(page, fullName);
    await expect(row).toContainText("Em aberto");
    let open = row.getByRole("button", { name: /^Registrar pagamento/ });
    await waitForHydration(open);
    await open.click();
    let dialog = sheet(page, "Registrar pagamento");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(`${fullName}, mensalidade de ${monthLabel}.`);
    await expect(dialog.getByLabel("Valor recebido (R$)")).toHaveValue("180,00");
    await expect(dialog.getByLabel("Data do pagamento")).toHaveValue(today);
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("status")).toHaveText("Pagamento registrado.");
    await expect(row).toContainText("Paga");
    await expect(definition(row, "Pago")).toHaveText(`R$ 180,00Paga em ${formatDateBR(today)}`);
    await expect(definition(row, "Falta")).toHaveText("R$ 0,00");
    await expect(row.getByRole("button", { name: /Registrar pagamento/ })).toHaveCount(0);
    expect((await invoiceOf(owner, full.id, currentCompetence())).status).toBe("paid");

    // Parcial, com erros antes: data no futuro e valor acima do que falta.
    row = await openInvoiceRow(page, partialName);
    open = row.getByRole("button", { name: /^Registrar pagamento/ });
    await waitForHydration(open);
    await open.click();
    dialog = sheet(page, "Registrar pagamento");
    const amount = dialog.getByLabel("Valor recebido (R$)");
    const paidOn = dialog.getByLabel("Data do pagamento");
    const method = dialog.getByLabel("Forma de pagamento");
    const reference = dialog.getByLabel("Referência (opcional)");
    await amount.fill("50");
    await paidOn.fill(addDaysIso(today, 1));
    await method.selectOption({ label: "Dinheiro" });
    await reference.fill("Recibo E2E");
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(dialog.getByText("A data do pagamento não pode estar no futuro.")).toBeVisible();
    await expect(dialog).toBeVisible();
    await expect(paidOn).toHaveAttribute("aria-invalid", "true");
    await expect(amount).toHaveValue("50");
    await expect(paidOn).toHaveValue(addDaysIso(today, 1));
    await expect(method.locator("option:checked")).toHaveText("Dinheiro");
    await expect(reference).toHaveValue("Recibo E2E");

    await amount.fill("999");
    await paidOn.fill(today);
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(
      dialog.getByText("O valor passa do que falta pagar nesta mensalidade."),
    ).toBeVisible();
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(amount).toHaveValue("999");
    await expect(paidOn).toHaveValue(today);

    await amount.fill("50");
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("status")).toHaveText("Pagamento registrado.");
    await expect(row).toContainText("Parcial");
    await expect(definition(row, "Pago")).toHaveText("R$ 50,00");
    await expect(definition(row, "Falta")).toHaveText("R$ 130,00");
    await expect(row.getByText(/Para cancelar, estorne os pagamentos/)).toBeVisible();
    const saved = await invoiceOf(owner, partial.id, currentCompetence());
    expect([saved.status, saved.paid_cents]).toEqual(["partial", 5000]);
    const { data: payments } = await owner
      .from("payments")
      .select("amount_cents, method, reference, paid_on")
      .eq("invoice_id", saved.id);
    expect(payments).toEqual([
      { amount_cents: 5000, method: "cash", reference: "Recibo E2E", paid_on: today },
    ]);
  });

  test("a resposta do pagamento se perde: enviar de novo não grava em dobro", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Resposta ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);
    await loginAs(page, DEMO.financial);
    const row = await openInvoiceRow(page, name);
    const open = row.getByRole("button", { name: /^Registrar pagamento/ });
    await waitForHydration(open);
    await open.click();
    const dialog = sheet(page, "Registrar pagamento");
    await dialog.getByLabel("Valor recebido (R$)").fill("50");

    // O servidor grava, e a resposta não chega.
    let lost = false;
    await page.route("**/*", async (route) => {
      if (lost || route.request().method() !== "POST") return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort();
    });
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    expect(lost).toBe(true);

    await dialog.getByRole("button", { name: "Voltar" }).click();
    await expect(dialog).toBeHidden();
    await open.click();
    await dialog.getByLabel("Valor recebido (R$)").fill("50");
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(
      page.getByText("Este pagamento já estava registrado. Nada foi gravado em dobro."),
    ).toBeVisible();
    const { data, error } = await owner
      .from("payments")
      .select("amount_cents")
      .eq("invoice_id", student.invoice.id)
      .is("reversed_at", null);
    expect(error, error?.message).toBeNull();
    expect(data).toEqual([{ amount_cents: 5000 }]);
  });

  test("cancelar mensalidade: motivo curto dá erro, motivo válido cancela", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Cancelar ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);

    await loginAs(page, DEMO.owner);
    const row = await openInvoiceRow(page, name);
    const open = row.getByRole("button", { name: /^Cancelar mensalidade/ });
    await waitForHydration(open);
    await open.click();
    const dialog = sheet(page, "Cancelar mensalidade");
    await expect(dialog).toContainText("Não dá para desfazer.");
    const reason = dialog.getByLabel("Motivo");
    await reason.fill("ab");
    await dialog.getByRole("button", { name: "Cancelar mensalidade" }).click();
    await expect(dialog.getByText("Informe o motivo (de 3 a 300 caracteres).")).toBeVisible();
    await expect(reason).toHaveValue("ab");
    await expect(reason).toHaveAttribute("aria-invalid", "true");

    await reason.fill("Cobrança de teste do E2E");
    await dialog.getByRole("button", { name: "Cancelar mensalidade" }).click();
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("status")).toHaveText("Mensalidade cancelada.");
    await expect(row).toContainText("Cancelada");
    await expect(row).toContainText("Motivo do cancelamento: Cobrança de teste do E2E");
    await expect(row.getByRole("button")).toHaveCount(0);
    const { data } = await owner
      .from("invoices")
      .select("status, cancel_reason")
      .eq("student_id", student.id)
      .eq("competence", currentCompetence())
      .single();
    expect(data).toEqual({ status: "cancelled", cancel_reason: "Cobrança de teste do E2E" });
  });

  test("filtros, busca por nome e matrícula, limpar filtros, navegação de meses e mês fora do intervalo", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const id = letterSuffix();
    const overdueName = `E2E Fin ${id} Vencida`;
    const paidName = `E2E Fin ${id} Paga`;
    const previous = competenceIn(-1);
    const planId = await planIdByName(owner, SEED_PLAN.adult.name);
    // Os dois alunos têm plano desde o mês passado; a mensalidade do mês passado já venceu.
    const overdue = await createStudent(owner, overdueName);
    const paid = await createStudent(owner, paidName);
    await subscribe(owner, overdue.id, planId, previous);
    await subscribe(owner, paid.id, planId, previous);
    // Pelo menos as duas deles (os alunos do seed já têm a do mês passado).
    expect(await generate(owner, previous)).toBeGreaterThanOrEqual(2);
    const paidInvoice = await invoiceOf(owner, paid.id, previous);
    const payment = await owner.rpc("record_payment", {
      p_invoice_id: paidInvoice.id,
      p_amount_cents: paidInvoice.amount_cents,
      p_paid_on: paidInvoice.due_on,
      p_method: "pix",
      p_reference: null as unknown as string,
    });
    expect(payment.error, payment.error?.message).toBeNull();
    const previousLabel = formatCompetence(previous);
    const currentLabel = formatCompetence(currentCompetence());
    const listHeading = (label: string) =>
      page.getByRole("heading", { level: 2, name: new RegExp(`^Mensalidades de ${label}`) });

    await loginAs(page, DEMO.owner);
    await page.goto(financeUrl());
    await expect(listHeading(currentLabel)).toBeVisible();

    // Mês anterior pela seta; a busca por nome mostra os dois alunos.
    await page.getByRole("link", { name: `Mês anterior: ${previousLabel}` }).click();
    await expect(page).toHaveURL(new RegExp(`month=${monthParam(previous)}`));
    await expect(listHeading(previousLabel)).toBeVisible();
    const search = page.getByLabel("Buscar pelo aluno, pelo responsável ou pela matrícula");
    await search.fill(`Fin ${id}`);
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page).toHaveURL(new RegExp(`q=Fin`));
    await expect(invoiceRow(page, overdueName)).toContainText("Vencida");
    await expect(invoiceRow(page, paidName)).toContainText("Paga");
    await expect(listHeading(previousLabel)).toContainText("2 mensalidades");

    const filters = page.getByRole("navigation", { name: "Filtrar por situação" });
    await filters.getByRole("link", { name: "Vencidas" }).click();
    await expect(page).toHaveURL(/status=overdue/);
    await expect(filters.getByRole("link", { name: "Vencidas" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(invoiceRow(page, overdueName)).toBeVisible();
    await expect(invoiceRow(page, paidName)).toHaveCount(0);

    await filters.getByRole("link", { name: "Pagas" }).click();
    await expect(page).toHaveURL(/status=paid/);
    await expect(invoiceRow(page, paidName)).toBeVisible();
    await expect(invoiceRow(page, overdueName)).toHaveCount(0);

    await filters.getByRole("link", { name: "Canceladas" }).click();
    await expect(page.getByText("Nenhuma mensalidade com esse filtro.")).toBeVisible();

    // Limpar filtros: volta a todas do mês (sem situação nem busca na URL).
    await page.getByRole("link", { name: "Limpar filtros" }).click();
    await expect(page).toHaveURL(new RegExp(`/finance\\?month=${monthParam(previous)}$`));
    await expect(page.getByRole("link", { name: "Limpar filtros" })).toHaveCount(0);
    await expect(invoiceRow(page, overdueName)).toBeVisible();
    await expect(invoiceRow(page, paidName)).toBeVisible();

    // Busca pela matrícula: só o aluno dela.
    await search.fill(String(overdue.registration));
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(invoiceRow(page, overdueName)).toBeVisible();
    await expect(invoiceRow(page, paidName)).toHaveCount(0);

    // Voltar ao mês atual, mês seguinte e o seletor de mês.
    await page.getByRole("link", { name: "Voltar ao mês atual" }).click();
    await expect(listHeading(currentLabel)).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar ao mês atual" })).toHaveCount(0);
    const nextLabel = formatCompetence(competenceIn(1));
    await page.getByRole("link", { name: `Mês seguinte: ${nextLabel}` }).click();
    await expect(listHeading(nextLabel)).toBeVisible();
    // O mês seguinte é o último aceito: não há seta para depois dele.
    await expect(page.getByRole("link", { name: /^Mês seguinte/ })).toHaveCount(0);
    const select = page.getByLabel("Mês", { exact: true });
    await waitForHydration(page.getByRole("button", { name: "Ver mês" }));
    await select.selectOption(monthParam(previous));
    await page.getByRole("button", { name: "Ver mês" }).click();
    await expect(listHeading(previousLabel)).toBeVisible();

    // Mês fora do intervalo: aviso e o mês atual.
    for (const wrong of ["1999-12", "2999-01", "abc"]) {
      await page.goto(financeUrl({ month: wrong }));
      await expect(
        page.getByRole("status").filter({
          hasText: `Escolha um mês de janeiro de 2000 até ${nextLabel}. Mostrando o mês atual.`,
        }),
      ).toBeVisible();
      await expect(listHeading(currentLabel)).toBeVisible();
    }
  });

  test("resumo do mês na tela Financeiro = RPC finance_summary (F6)", async ({ page }) => {
    const financial = await supabaseAs(DEMO.financial);
    await loginAs(page, DEMO.financial);
    for (const competence of [currentCompetence(), competenceIn(-1)]) {
      await page.goto(financeUrl({ month: monthParam(competence) }));
      const summary = page.getByRole("region", {
        name: `Resumo de ${formatCompetence(competence)}`,
      });
      await expect(summary).toBeVisible();
      const rpc = await financeSummary(financial, competence);
      await expect(definition(summary, "Previsto").locator("span").first()).toHaveText(
        formatBRL(rpc.expected),
      );
      await expect(definition(summary, "Previsto")).toContainText(
        `${rpc.invoices} ${rpc.invoices === 1 ? "mensalidade" : "mensalidades"}`,
      );
      await expect(definition(summary, "Recebido").locator("span").first()).toHaveText(
        formatBRL(rpc.received),
      );
      await expect(definition(summary, "A receber").locator("span").first()).toHaveText(
        formatBRL(rpc.open),
      );
      await expect(definition(summary, "Vencido").locator("span").first()).toHaveText(
        formatBRL(rpc.overdue),
      );
      await expect(definition(summary, "Inadimplência").locator("span").first()).toHaveText(
        rpc.delinquency === null
          ? "Nada venceu"
          : `${rpc.delinquency.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
      );
    }
  });
});

// ======================================================================================
// F8 — dois pagamentos ao mesmo tempo na mesma mensalidade
// ======================================================================================

/** Abre a folha de pagamento da mensalidade do aluno numa sessão nova. */
async function payingSession(browser: Browser, email: string, name: string) {
  // browser.newContext() não herda o `use` do projeto: o endereço e o fuso vão aqui.
  const { baseURL, locale, timezoneId } = test.info().project.use;
  const context = await browser.newContext({ baseURL, locale, timezoneId });
  const page = await context.newPage();
  await signIn(page, email, DEMO_PASSWORD);
  const row = await openInvoiceRow(page, name);
  const open = row.getByRole("button", { name: /^Registrar pagamento/ });
  await waitForHydration(open);
  await open.click();
  const dialog = sheet(page, "Registrar pagamento");
  await expect(dialog.getByLabel("Valor recebido (R$)")).toHaveValue("180,00");
  return { context, page, row, dialog };
}

test.describe("Sprint 05 — pagamentos simultâneos (F8)", () => {
  test("duas pessoas registram o saldo inteiro ao mesmo tempo: só uma passa e a mensalidade não passa do valor", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Simultaneo ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);

    const a = await payingSession(browser, DEMO.owner, name);
    const b = await payingSession(browser, DEMO.financial, name);
    try {
      const submitA = a.dialog.getByRole("button", { name: "Registrar pagamento" });
      const submitB = b.dialog.getByRole("button", { name: "Registrar pagamento" });
      await Promise.all([submitA.click(), submitB.click()]);

      /** "ok" quando a folha fechou com sucesso; "refused" com o erro traduzido na folha. */
      async function outcome(s: typeof a): Promise<"ok" | "refused"> {
        const success = s.row.getByRole("status").filter({ hasText: "Pagamento registrado." });
        const refused = s.dialog.getByText(
          /O valor passa do que falta pagar nesta mensalidade\.|Esta mensalidade já está paga\./,
        );
        await expect(success.or(refused)).toBeVisible();
        return (await success.count()) > 0 ? "ok" : "refused";
      }
      const results = await Promise.all([outcome(a), outcome(b)]);
      expect(results.sort()).toEqual(["ok", "refused"]);
    } finally {
      await a.context.close();
      await b.context.close();
    }

    const invoice = await invoiceOf(owner, student.id, currentCompetence());
    expect([invoice.status, invoice.paid_cents]).toEqual(["paid", invoice.amount_cents]);
    const { data: payments } = await owner
      .from("payments")
      .select("amount_cents")
      .eq("invoice_id", invoice.id)
      .is("reversed_at", null);
    expect(payments).toEqual([{ amount_cents: invoice.amount_cents }]);
  });

  test("duas chamadas de record_payment ao mesmo tempo pela API: uma recusa com payment_exceeds_balance ou invoice_paid", async () => {
    const owner = await supabaseAs(DEMO.owner);
    const financial = await supabaseAs(DEMO.financial);
    const name = `E2E Fin Simultaneo API ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);
    const pay = (client: typeof owner, cents: number) =>
      client.rpc("record_payment", {
        p_invoice_id: student.invoice.id,
        p_amount_cents: cents,
        p_paid_on: todayInAcademy(),
        p_method: "pix",
        p_reference: null as unknown as string,
      });
    // 120 + 120 passaria de 180 se as duas lessem o mesmo saldo.
    const results = await Promise.all([pay(owner, 12000), pay(financial, 12000)]);
    const errors = results.map((r) => r.error?.message ?? null).sort();
    expect(errors[0]).toBeNull();
    expect(["payment_exceeds_balance", "invoice_paid"]).toContain(errors[1]);
    const invoice = await invoiceOf(owner, student.id, currentCompetence());
    expect([invoice.status, invoice.paid_cents]).toEqual(["partial", 12000]);
  });
});

// ======================================================================================
// Ficha do aluno: seção Mensalidades
// ======================================================================================

test.describe("Sprint 05 — Mensalidades na ficha do aluno", () => {
  test("liga a um plano com desconto percentual (valor previsto ao vivo)", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Ligar ${letterSuffix()}`;
    const student = await createStudent(owner, name);

    await loginAs(page, DEMO.financial);
    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    await expect(section.getByText("Sem plano: o aluno não recebe mensalidade.")).toBeVisible();
    const link = section.getByRole("button", { name: "Ligar a um plano" });
    await waitForHydration(link);
    await link.click();
    const form = section.getByRole("form", { name: "Ligar a um plano" });
    await expect(
      form.getByText("Escolha o plano e o desconto para ver o valor previsto."),
    ).toBeVisible();
    await form.getByLabel("Plano", { exact: true }).selectOption({
      label: `${SEED_PLAN.adult.name} (R$ 180,00)`,
    });
    await expect(form.getByText("Valor previsto da mensalidade: R$ 180,00")).toBeVisible();
    await form
      .getByLabel("Desconto", { exact: true })
      .selectOption({ label: "Desconto percentual" });
    const percent = form.getByLabel("Percentual de desconto");
    await percent.fill("10");
    await expect(form.getByText("Valor previsto da mensalidade: R$ 162,00")).toBeVisible();
    await percent.fill("15");
    await expect(form.getByText("Valor previsto da mensalidade: R$ 153,00")).toBeVisible();
    await expect(form.getByRole("radio", { name: /^Mês que vem/ })).toBeChecked();
    await form.getByRole("radio", { name: /^Outra data/ }).check();
    await form.getByLabel("Começa em").fill(todayInAcademy());
    await form.getByRole("button", { name: "Ligar ao plano" }).click();

    await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
    await expect(definition(section, "Plano")).toHaveText(SEED_PLAN.adult.name);
    await expect(definition(section, "Valor previsto")).toContainText("R$ 153,00");
    await expect(definition(section, "Valor previsto")).toContainText(
      "Plano R$ 180,00, menos R$ 27,00",
    );
    await expect(definition(section, "Desconto")).toHaveText("15% de desconto");
    await expect(section.getByRole("button", { name: "Trocar de plano" })).toBeVisible();
    const { data: sub } = await owner
      .from("student_subscriptions")
      .select("discount_kind, discount_value, starts_on")
      .eq("student_id", student.id)
      .is("ends_on", null)
      .single();
    expect(sub).toEqual({
      discount_kind: "percent",
      discount_value: 15,
      starts_on: todayInAcademy(),
    });
  });

  test("troca de plano antes de um mês já cobrado dá erro; troca válida vai para 'Planos anteriores (1)'", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Troca ${letterSuffix()}`;
    const current = currentCompetence();
    const next = competenceIn(1);
    // Plano desde o mês passado, com a mensalidade deste mês já gerada.
    const student = await createStudent(owner, name);
    await subscribe(
      owner,
      student.id,
      await planIdByName(owner, SEED_PLAN.adult.name),
      competenceIn(-1),
    );
    await generate(owner, current);

    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    const change = section.getByRole("button", { name: "Trocar de plano" });
    await waitForHydration(change);
    await change.click();
    let form = section.getByRole("form", { name: "Trocar de plano" });
    await form.getByLabel("Plano", { exact: true }).selectOption({
      label: `${SEED_PLAN.twice.name} (R$ 140,00)`,
    });
    await form.getByLabel("Começa em").fill(current);
    await form.getByRole("button", { name: "Salvar troca de plano" }).click();
    await expect(
      form.getByText(
        "O plano atual já tem mensalidade gerada depois dessa data. Para o plano novo valer nesse mês, cancele antes a mensalidade dele. Se esse mês fica no plano atual, escolha o mês seguinte.",
      ),
    ).toBeVisible();
    form = section.getByRole("form", { name: "Trocar de plano" });
    await expect(form.getByLabel("Começa em")).toHaveValue(current);
    await expect(form.getByLabel("Começa em")).toHaveAttribute("aria-invalid", "true");
    await expect(form.getByLabel("Plano", { exact: true }).locator("option:checked")).toHaveText(
      `${SEED_PLAN.twice.name} (R$ 140,00)`,
    );

    await form.getByLabel("Começa em").fill(next);
    await form.getByRole("button", { name: "Salvar troca de plano" }).click();
    await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
    await expect(definition(section, "Plano")).toHaveText(SEED_PLAN.twice.name);
    await expect(definition(section, "Começa em")).toHaveText(formatDateBR(next));
    const history = section.getByText("Planos anteriores (1)");
    await expect(history).toBeVisible();
    await history.click();
    await expect(section.getByText(SEED_PLAN.adult.name, { exact: true })).toBeVisible();
    await expect(
      section.getByText(
        `De ${formatDateBR(competenceIn(-1))} a ${formatDateBR(addDaysIso(next, -1))} (ainda em vigor)`,
      ),
    ).toBeVisible();
    // A mensalidade deste mês continua no plano antigo.
    await expect(definition(studentInvoice(page, current), "Valor")).toHaveText("R$ 180,00");
  });

  test("pagamento parcial e estorno na ficha: motivo curto dá erro, estorno válido risca o pagamento", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Estorno ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);
    const current = currentCompetence();
    const monthLabel = formatCompetence(current);
    const today = todayInAcademy();

    await loginAs(page, DEMO.financial);
    await page.goto(studentUrl(student.id));
    const invoice = studentInvoice(page, current);
    await expect(invoice).toContainText("Em aberto");
    const pay = invoice.getByRole("button", { name: `Registrar pagamento de ${monthLabel}` });
    await waitForHydration(pay);
    await pay.click();
    const form = invoice.getByRole("form", { name: `Registrar pagamento de ${monthLabel}` });
    await expect(form.getByLabel("Valor recebido (R$)")).toHaveValue("180,00");
    await form.getByLabel("Valor recebido (R$)").fill("50");
    await form.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(invoice.getByRole("status")).toHaveText("Pagamento registrado.");
    await expect(invoice).toContainText("Parcial");
    await expect(definition(invoice, "Pago")).toHaveText("R$ 50,00");
    await expect(definition(invoice, "Falta")).toHaveText("R$ 130,00");
    await expect(definition(financeCard(page), "A receber")).toHaveText("R$ 130,00");

    const label = `R$ 50,00 em ${formatDateBR(today)} (${monthLabel})`;
    const reverse = invoice.getByRole("button", { name: `Estornar pagamento de ${label}` });
    await waitForHydration(reverse);
    await reverse.click();
    const reverseForm = invoice.getByRole("form", { name: `Estornar pagamento de ${label}` });
    const reason = reverseForm.getByLabel("Motivo do estorno");
    await reason.fill("curto");
    await reverseForm.getByRole("button", { name: "Confirmar estorno" }).click();
    await expect(
      reverseForm.getByText("Escreva o motivo do estorno (de 10 a 300 caracteres)."),
    ).toBeVisible();
    await expect(reason).toHaveValue("curto");

    await reason.fill("Pagamento lançado errado no teste E2E");
    await reverseForm.getByRole("button", { name: "Confirmar estorno" }).click();
    await expect(
      invoice.getByRole("status").filter({ hasText: "Pagamento estornado." }),
    ).toBeVisible();
    await expect(invoice).toContainText("Em aberto");
    await expect(invoice.getByText("Estornado", { exact: true })).toBeVisible();
    await expect(invoice.locator(".line-through").filter({ hasText: "R$ 50,00" })).toBeVisible();
    await expect(invoice).toContainText("Motivo: Pagamento lançado errado no teste E2E");
    await expect(definition(invoice, "Pago")).toHaveText("R$ 0,00");
    await expect(invoice.getByRole("button", { name: /^Estornar/ })).toHaveCount(0);
    const saved = await invoiceOf(owner, student.id, current);
    expect([saved.status, saved.paid_cents]).toEqual(["open", 0]);
  });

  test("com sinal fraco, o pagamento de um mês não tira do campo quem já digita o valor do outro", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { owner, academyId, slug, ownerEmail } = await createRollAcademy(uniqueSuffix());
    const student = await createStudent(owner, "Aluno (fictício)", { academyId, track: false });
    const plan = await owner.rpc("save_membership_plan", {
      p_academy_id: academyId,
      p_plan_id: null as unknown as string,
      p_name: "Mensal",
      p_amount_cents: 15000,
      p_description: null as unknown as string,
    });
    expect(plan.error, plan.error?.message).toBeNull();
    await subscribe(owner, student.id, plan.data!, todayInAcademy());
    const months = [currentCompetence(), competenceIn(1)];
    for (const p_competence of months) {
      const made = await owner.rpc("generate_invoices", { p_academy_id: academyId, p_competence });
      expect(made.error, made.error?.message).toBeNull();
    }

    await loginAs(page, ownerEmail, PASSWORD);
    await page.goto(studentUrl(student.id, `/app/${slug}`));
    const [first, second] = months.map((month) => {
      const name = `Registrar pagamento de ${formatCompetence(month)}`;
      const form = financeCard(page).getByRole("form", { name });
      return {
        open: financeCard(page).getByRole("button", { name }),
        amount: form.getByLabel("Valor recebido (R$)"),
        send: form.getByRole("button", { name: "Registrar pagamento" }),
        result: studentInvoice(page, month).getByRole("status"),
      };
    });
    await waitForHydration(first!.open);
    const answer = await holdActions(page);
    await first!.open.click();
    await first!.send.click();

    // A resposta do primeiro mês chega no meio do valor do segundo.
    await second!.open.click();
    await expect(second!.amount).toBeFocused();
    await second!.amount.selectText();
    await page.keyboard.type("15");
    await answer();
    await expect(first!.result).toHaveText("Pagamento registrado.");
    await page.keyboard.type("0,00");
    await expect(second!.amount).toHaveValue("150,00");

    // Quem só esperou recebe o foco na resposta: o botão saiu com o formulário.
    await second!.send.click();
    await answer();
    await expect(second!.result).toHaveText("Pagamento registrado.");
    await expect(page.locator(":focus")).toHaveText("Pagamento registrado.");
    for (const month of months) {
      expect((await invoiceOf(owner, student.id, month)).paid_cents).toBe(15000);
    }
  });

  test("encerrar o plano: o aluno fica sem plano e o encerrado vai para o histórico", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Encerrar ${letterSuffix()}`;
    const student = await createStudent(owner, name);
    await subscribe(
      owner,
      student.id,
      await planIdByName(owner, SEED_PLAN.adult.name),
      todayInAcademy(),
    );

    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    const end = section.getByRole("button", { name: "Encerrar plano" });
    await waitForHydration(end);
    await end.click();
    const form = section.getByRole("form", { name: "Encerrar plano" });
    await expect(form.getByLabel("Último dia do plano")).toHaveValue(todayInAcademy());
    await form.getByRole("button", { name: "Confirmar encerramento" }).click();
    await expect(section.getByRole("status")).toHaveText("Plano do aluno encerrado.");
    // O último dia é hoje e ainda vale: a ficha diz até quando, em vez de "Sem plano".
    await expect(
      section.getByText(
        `O plano ${SEED_PLAN.adult.name} vale até ${formatDateBR(todayInAcademy())}.`,
      ),
    ).toBeVisible();
    await expect(section.getByText("Planos anteriores (1)")).toBeVisible();
    await expect(section.getByRole("button", { name: "Ligar a um plano" })).toBeVisible();
  });

  test("plano ligado errado: anula com motivo e liga de novo no mesmo dia", async ({ page }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Anular ${letterSuffix()}`;
    const student = await createStudent(owner, name);
    // Bolsa por engano: sem anular, a mensalidade do mês não sai.
    await subscribe(
      owner,
      student.id,
      await planIdByName(owner, SEED_PLAN.adult.name),
      todayInAcademy(),
      { kind: "scholarship", value: null },
    );

    await loginAs(page, DEMO.financial);
    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    const label = `Anular ligação: ${SEED_PLAN.adult.name}`;
    const undo = section.getByRole("button", { name: label });
    await waitForHydration(undo);
    await undo.click();
    const form = section.getByRole("form", { name: label });
    await expect(form.getByText("Depois de anular, ligue o aluno de novo.")).toBeVisible();
    await form.getByLabel("Motivo da anulação").fill("ab");
    await form.getByRole("button", { name: "Confirmar anulação" }).click();
    await expect(
      form.getByText("Informe o motivo da anulação (de 3 a 300 caracteres)."),
    ).toBeVisible();
    await form.getByLabel("Motivo da anulação").fill("Bolsa por engano (teste E2E)");
    await form.getByRole("button", { name: "Confirmar anulação" }).click();
    await expect(section.getByRole("status")).toHaveText("Ligação anulada.");
    await expect(section.getByText("Sem plano: o aluno não recebe mensalidade.")).toBeVisible();

    // No mesmo dia, que antes era recusado. O formulário traz o que era da ligação anulada, também depois de recarregar.
    await page.reload();
    const again = section.getByRole("button", { name: "Ligar a um plano" });
    await waitForHydration(again);
    await again.click();
    const link = section.getByRole("form", { name: "Ligar a um plano" });
    await expect(link).toContainText("vieram da ligação anulada. Mude o que precisar.");
    await expect(link).toContainText("Ela tinha bolsa integral: escolha o desconto de novo.");
    await expect(link.getByLabel("Plano", { exact: true }).locator("option:checked")).toContainText(
      SEED_PLAN.adult.name,
    );
    await expect(link.getByLabel("Desconto", { exact: true })).toHaveValue("none");
    await link.getByLabel("Plano", { exact: true }).selectOption({
      label: `${SEED_PLAN.twice.name} (R$ 140,00)`,
    });
    await expect(link.getByLabel("Começa em")).toHaveValue(todayInAcademy());
    await link.getByRole("button", { name: "Ligar ao plano" }).click();
    await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
    await expect(definition(section, "Plano")).toHaveText(SEED_PLAN.twice.name);

    await section.getByText("Planos anteriores (1)").click();
    await expect(section.getByText("Anulada", { exact: true })).toBeVisible();
    await expect(section.getByText("Motivo: Bolsa por engano (teste E2E)")).toBeVisible();

    // O mês sai pelo plano certo, e com a mensalidade a ligação não se anula mais pela tela.
    await generate(owner, currentCompetence());
    const invoice = await invoiceOf(owner, student.id, currentCompetence());
    expect(invoice.amount_cents).toBe(SEED_PLAN.twice.cents);
    await page.reload();
    await expect(
      section.getByText(
        `Para anular a ligação, cancele antes a mensalidade de ${formatCompetence(currentCompetence())}.`,
      ),
    ).toBeVisible();
    await expect(section.getByRole("button", { name: /^Anular ligação/ })).toHaveCount(0);
  });

  test("troca com a data errada: anula, corrige o último dia do plano antigo e liga na data certa", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Corrigir ${letterSuffix()}`;
    const student = await createStudent(owner, name);
    const next = competenceIn(1);
    const wrong = competenceIn(2);
    // Plano antigo já cobrado neste mês, e a troca marcada um mês depois do certo.
    await subscribe(
      owner,
      student.id,
      await planIdByName(owner, SEED_PLAN.adult.name),
      competenceIn(-1),
    );
    await generate(owner, currentCompetence());
    await subscribe(owner, student.id, await planIdByName(owner, SEED_PLAN.twice.name), wrong);

    await loginAs(page, DEMO.financial);
    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    const undoLabel = `Anular ligação: ${SEED_PLAN.twice.name}`;
    const undo = section.getByRole("button", { name: undoLabel });
    await waitForHydration(undo);
    await undo.click();
    const undoForm = section.getByRole("form", { name: undoLabel });
    await expect(
      undoForm.getByText(`ligue o aluno de novo a partir de ${formatDateBR(wrong)}.`),
    ).toBeVisible();
    await undoForm.getByLabel("Motivo da anulação").fill("Troca na data errada (teste E2E)");
    await undoForm.getByRole("button", { name: "Confirmar anulação" }).click();
    await expect(section.getByRole("status")).toHaveText("Ligação anulada.");
    await expect(
      section.getByText(
        `O plano ${SEED_PLAN.adult.name} vale até ${formatDateBR(addDaysIso(wrong, -1))}.`,
      ),
    ).toBeVisible();

    // Ligar na data certa ainda bate no plano antigo; pelo teclado, o foco vai para o campo.
    await section.getByRole("button", { name: "Ligar a um plano" }).click();
    const link = section.getByRole("form", { name: "Ligar a um plano" });
    const starts = link.getByLabel("Começa em");
    await expect(starts).toHaveValue(wrong);
    await link.getByLabel("Plano", { exact: true }).selectOption({
      label: `${SEED_PLAN.twice.name} (R$ 140,00)`,
    });
    await starts.fill(next);
    await link.getByRole("button", { name: "Ligar ao plano" }).press("Enter");
    await expect(starts).toHaveAttribute("aria-invalid", "true");
    await expect(starts).toBeFocused();
    await link.getByRole("button", { name: "Cancelar" }).click();

    await section.getByText("Planos anteriores (2)").click();
    const correct = section.getByRole("button", { name: /^Corrigir último dia/ });
    await expect(correct).toHaveCount(1);
    await correct.click();
    const correctForm = section.getByRole("form", { name: /^Corrigir último dia/ });
    await correctForm.getByLabel("Último dia do plano").fill(addDaysIso(next, -1));
    await correctForm.getByRole("button", { name: "Salvar último dia" }).click();
    await expect(
      section
        .getByRole("status")
        .filter({ hasText: `Último dia corrigido: ${formatDateBR(addDaysIso(next, -1))}.` }),
    ).toBeVisible();

    await section.getByRole("button", { name: "Ligar a um plano" }).click();
    await expect(starts).toHaveValue(next);
    await link.getByLabel("Plano", { exact: true }).selectOption({
      label: `${SEED_PLAN.twice.name} (R$ 140,00)`,
    });
    await link.getByRole("button", { name: "Ligar ao plano" }).click();
    await expect(definition(section, "Plano")).toHaveText(SEED_PLAN.twice.name);
    await expect(definition(section, "Começa em")).toHaveText(formatDateBR(next));
  });

  test("aluno inativo com plano aberto: aviso da regra 9, sem ligar nem trocar de plano", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Inativo ${letterSuffix()}`;
    // Com o mês já cobrado, encerrar basta (sem a mensalidade, a saída seria anular a ligação).
    const student = await studentWithInvoice(owner, name);
    const changed = await owner.rpc("change_student_status", {
      p_student_id: student.id,
      p_to: "inactive",
      p_reason: "Parou de treinar (teste E2E)",
    });
    expect(changed.error, changed.error?.message).toBeNull();

    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(student.id));
    const section = financeCard(page);
    await expect(
      section.getByRole("status").filter({
        hasText:
          "Aluno inativo com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas. A mensalidade de ",
      }),
    ).toContainText(
      " está em aberto: se ele não vai pagar nem essa, cancele-a antes. Se ele não vai mais pagar, encerre o plano abaixo.",
    );
    await expect(
      section.getByText("Aluno arquivado, inativo ou cancelado não recebe plano novo."),
    ).toBeVisible();
    await expect(section.getByRole("button", { name: "Trocar de plano" })).toHaveCount(0);
    await expect(section.getByRole("button", { name: "Ligar a um plano" })).toHaveCount(0);
    await expect(section.getByRole("button", { name: "Encerrar plano" })).toBeVisible();
  });

  test("academia sem planos: a ficha leva a 'Cadastrar planos' e o Financeiro a 'Ver planos'", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const id = letterSuffix();
    const slug = `financeiro-e2e-${id}`;
    const base = `/app/${slug}`;
    const ownerEmail = `mestre-fin-${id}@beltflow.test`;

    const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const created = await platform.rpc("create_academy", {
      p_name: `Academia Financeiro E2E ${id}`,
      p_slug: slug,
      p_owner_email: ownerEmail,
    });
    expect(created.error, created.error?.message).toBeNull();
    const academyId = created.data![0]!.academy_id;
    const token = created.data![0]!.invitation_token;
    const signUp = await supabaseAnon().auth.signUp({
      email: ownerEmail,
      password: PASSWORD,
      options: { data: { full_name: `Mestre Financeiro ${id}` } },
    });
    expect(signUp.error, signUp.error?.message).toBeNull();
    await confirmEmail(ownerEmail);
    const owner = await supabaseAs(ownerEmail, PASSWORD);
    const accepted = await owner.rpc("accept_invitation", { p_token: token });
    expect(accepted.error, accepted.error?.message).toBeNull();
    const student = await createStudent(owner, `E2E Fin Sem Plano ${id}`, {
      academyId,
      track: false,
    });

    await loginAs(page, ownerEmail, PASSWORD);
    await page.goto(studentUrl(student.id, base));
    const section = financeCard(page);
    await expect(section.getByText("Sem plano: o aluno não recebe mensalidade.")).toBeVisible();
    await expect(section.getByText(/A academia ainda não tem planos ativos\./)).toBeVisible();
    await expect(section.getByRole("button", { name: "Ligar a um plano" })).toHaveCount(0);
    await section.getByRole("link", { name: "Cadastrar planos" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/finance/plans$`));
    await expect(page.getByText("Nenhum plano ativo.")).toBeVisible();

    await page.goto(`${base}/finance`);
    await expect(
      page.getByText(`Nenhuma mensalidade em ${formatCompetence(currentCompetence())}.`),
    ).toBeVisible();
    await page.getByRole("link", { name: "Ver planos" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/finance/plans$`));
  });
});

// ======================================================================================
// Painel da academia no início (F6)
// ======================================================================================

/** Painel da academia (seção do início). */
function dashboard(page: Page) {
  return page.getByRole("region", { name: "Painel da academia" });
}

/** Confere o card "Mensalidades" contra a RPC finance_summary do mês de hoje. */
async function expectFinanceCardMatchesRpc(page: Page, email: string) {
  const client = await supabaseAs(email);
  const rpc = await financeSummary(client, currentCompetence());
  const finance = card(page, "Mensalidades");
  await expect(finance).toContainText(
    `Mês de ${formatCompetence(currentCompetence())}. Fonte: mensalidades do Financeiro.`,
  );
  await expect(definition(finance, "Previsto")).toHaveText(formatBRL(rpc.expected));
  await expect(finance.locator("dd").filter({ hasText: /sem as canceladas$/ })).toHaveText(
    `${rpc.invoices} ${rpc.invoices === 1 ? "mensalidade" : "mensalidades"}, sem as canceladas`,
  );
  await expect(definition(finance, "Recebido")).toHaveText(formatBRL(rpc.received));
  await expect(definition(finance, "A receber")).toHaveText(formatBRL(rpc.open));
  await expect(definition(finance, "Vencido")).toHaveText(formatBRL(rpc.overdue));
  const delinquency =
    rpc.delinquency === null
      ? "Sem vencidas"
      : `${rpc.delinquency.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  await expect(finance.getByText(/^Inadimplência:/).locator("..")).toContainText(
    `Inadimplência: ${delinquency}`,
  );
}

test.describe("Sprint 05 — painel da academia (F6)", () => {
  test("dono e admin veem os três cards, com os números da RPC e os links de origem", async ({
    page,
  }) => {
    for (const email of [DEMO.owner, DEMO.admin]) {
      await loginAs(page, email);
      await page.goto(DEMO_BASE);
      await expect(
        page.getByRole("heading", { level: 2, name: "Painel da academia" }),
      ).toBeVisible();
      for (const title of ["Mensalidades", "Alunos", "Frequência média"]) {
        await expect(dashboard(page).getByRole("heading", { level: 3, name: title })).toBeVisible();
      }
      await expectFinanceCardMatchesRpc(page, email);

      // Frequência: percentual e as contagens, iguais à RPC academy_attendance_rate.
      const client = await supabaseAs(email);
      const { data } = await client.rpc("academy_attendance_rate", {
        p_academy_id: DEMO_ACADEMY_ID,
      });
      const rate = data![0]!;
      const attendance = card(page, "Frequência média");
      await expect(attendance).toContainText(
        `Últimos 30 dias, de ${formatDateBR(rate.from_date)} a ${formatDateBR(rate.to_date)}`,
      );
      if (rate.rate !== null) {
        await expect(attendance).toContainText(`${rate.rate}%`);
        await expect(attendance).toContainText(
          `${rate.present} ${rate.present === 1 ? "presença" : "presenças"} e ${rate.absent} ${rate.absent === 1 ? "falta" : "faltas"}`,
        );
      }
      // Alunos: ativos igual à contagem do banco (sem os arquivados).
      const { count: active } = await client
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("academy_id", DEMO_ACADEMY_ID)
        .eq("status", "active")
        .is("archived_at", null);
      await expect(card(page, "Alunos")).toContainText(
        `${active} ${active === 1 ? "aluno ativo hoje" : "alunos ativos hoje"}`,
      );
    }

    // Os links levam às telas de origem (como dono).
    await loginAs(page, DEMO.owner);
    await page.goto(DEMO_BASE);
    await card(page, "Mensalidades")
      .getByRole("link", { name: /^Ver mensalidades/ })
      .click();
    await expect(page).toHaveURL(/\/finance(\?month=\d{4}-\d{2})?$/);
    await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
    await page.goto(DEMO_BASE);
    await card(page, "Alunos").getByRole("link", { name: "Ver alunos" }).click();
    await expect(page).toHaveURL(/\/students\?status=active$/);
    await page.goto(DEMO_BASE);
    await card(page, "Frequência média")
      .getByRole("link", { name: "Ir para a Frequência" })
      .click();
    await expect(page).toHaveURL(/\/attendance$/);
  });

  test("o financeiro vê o painel sem contagens de presença e sem graduação; o professor não tem painel", async ({
    page,
  }) => {
    await loginAs(page, DEMO.financial);
    await page.goto(DEMO_BASE);
    await expect(page.getByRole("heading", { level: 2, name: "Painel da academia" })).toBeVisible();
    for (const title of ["Mensalidades", "Alunos", "Frequência média"]) {
      await expect(dashboard(page).getByRole("heading", { level: 3, name: title })).toBeVisible();
    }
    await expectFinanceCardMatchesRpc(page, DEMO.financial);

    const financial = await supabaseAs(DEMO.financial);
    const { data } = await financial.rpc("academy_attendance_rate", {
      p_academy_id: DEMO_ACADEMY_ID,
    });
    const rate = data![0]!;
    expect([rate.present, rate.absent]).toEqual([null, null]);
    const attendance = card(page, "Frequência média");
    if (rate.rate !== null) await expect(attendance).toContainText(`${rate.rate}%`);
    await expect(attendance).not.toContainText(/\d+ presenças? e \d+ faltas?/);
    await expect(page.getByRole("heading", { name: "Graduação" })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText(/prontos para avaliação/i);

    await loginAs(page, DEMO.instructor);
    await page.goto(DEMO_BASE);
    await expect(page.getByRole("heading", { level: 2, name: "Agenda de hoje" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Painel da academia" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Mensalidades" })).toHaveCount(0);
  });
});
