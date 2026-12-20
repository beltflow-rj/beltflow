import { expect, test } from "@playwright/test";

import {
  DEMO,
  DEMO_BASE,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  supabaseAs,
  todayInAcademy,
  waitForHydration,
} from "./helpers";
import {
  cleanupFinance,
  competenceIn,
  currentCompetence,
  financeUrl,
  formatCompetence,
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
} from "./finance-helpers";

// Sprint 05 — financeiro no celular (plano, seção 7: F7). Só no projeto "mobile" (Pixel 7), em
// 375 px. Re-executável sem `npm run db:reset` (ver finance-helpers.ts).

test.describe("Sprint 05 — financeiro no celular (F7)", () => {
  test.skip(
    ({ isMobile }) => !isMobile,
    "O financeiro no celular roda no projeto mobile (Pixel 7).",
  );

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
  });

  test.afterEach(async () => {
    await cleanupFinance();
  });

  test("o financeiro registra um pagamento em poucos toques, a 375 px", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Celular ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);
    let taps = 0;

    await loginAs(page, DEMO.financial);
    await page.goto(DEMO_BASE);
    // 1. Menu → Financeiro (2 toques). Desde a Sprint 08a o cartão de destaque da Visão geral
    //    mostra o aviso mais urgente das Ações quando há algum (plano 08, 3.5), e o seed tem
    //    mensalidades vencidas: o "Ver mensalidades" do destaque só aparece sem aviso. No celular, o
    //    menu fica atrás do botão "Abrir menu".
    await expect(
      page.locator('[data-slot="highlight-card"]').getByRole("link", { name: "Ver o aviso" }),
    ).toBeVisible();
    const trigger = page.getByRole("button", { name: "Abrir menu" });
    await waitForHydration(trigger);
    await expectTapTarget(trigger);
    await trigger.click();
    taps++;
    const menu = page
      .getByRole("navigation", { name: "Seções da academia" })
      .getByRole("link", { name: "Financeiro", exact: true });
    await expectTapTarget(menu);
    await menu.click();
    taps++;
    await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
    await expectNoHorizontalScroll(page);

    // 2. Busca pelo nome (digitar não conta como toque; o botão "Buscar", sim).
    await page.getByLabel("Buscar aluno pelo nome ou matrícula").fill(name);
    const searchButton = page.getByRole("button", { name: "Buscar" });
    await expectTapTarget(searchButton);
    await searchButton.click();
    taps++;
    const row = invoiceRow(page, name);
    await expect(row).toHaveCount(1);
    await expectNoHorizontalScroll(page);

    // 3. "Registrar pagamento" na linha: a folha abre com o valor que falta e a data de hoje.
    const open = row.getByRole("button", { name: /^Registrar pagamento/ });
    await waitForHydration(open);
    await expectWithinScreenWidth(page, open);
    await expectTapTarget(open);
    await open.click();
    taps++;
    const dialog = page.getByRole("dialog", { name: "Registrar pagamento" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Valor recebido (R$)")).toHaveValue("180,00");
    await expect(dialog.getByLabel("Data do pagamento")).toHaveValue(todayInAcademy());
    await expect(dialog.getByLabel("Forma de pagamento").locator("option:checked")).toHaveText(
      "Pix",
    );
    await expectNoHorizontalScroll(page);
    const submit = dialog.getByRole("button", { name: "Registrar pagamento" });
    await expectWithinScreenWidth(page, submit);
    await expectTapTarget(submit);

    // 4. Confirma.
    await submit.click();
    taps++;
    await expect(dialog).toBeHidden();
    await expect(row.getByRole("status")).toHaveText("Pagamento registrado.");
    await expect(row).toContainText("Paga");
    // 5 toques desde a Visão geral (eram 4 antes do destaque das Ações; 3 a partir do Financeiro).
    expect(taps).toBeLessThanOrEqual(5);
    const invoice = await invoiceOf(owner, student.id, currentCompetence());
    expect([invoice.status, invoice.paid_cents]).toEqual(["paid", invoice.amount_cents]);
  });

  test("as telas do financeiro cabem em 375 px, sem rolagem horizontal", async ({ page }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `E2E Fin Celular Telas ${letterSuffix()}`;
    const student = await studentWithInvoice(owner, name);
    const planId = await planIdByName(owner, SEED_PLAN.adult.name);

    for (const email of [DEMO.financial, DEMO.owner]) {
      await loginAs(page, email);
      for (const path of [
        DEMO_BASE,
        financeUrl(),
        financeUrl({ month: monthParam(competenceIn(-1)) }),
        financeUrl({ month: monthParam(competenceIn(1)) }),
        financeUrl({ status: "overdue" }),
        plansUrl(),
        `${plansUrl()}/new`,
        `${plansUrl()}/${planId}`,
        studentUrl(student.id),
      ]) {
        await page.goto(path);
        await expect(page.getByRole("main")).toBeVisible();
        await expectNoHorizontalScroll(page);
      }
    }

    // Com as folhas e formulários abertos também.
    await page.goto(financeUrl({ q: name }));
    const row = invoiceRow(page, name);
    const cancel = row.getByRole("button", { name: /^Cancelar mensalidade/ });
    await waitForHydration(cancel);
    await cancel.click();
    await expect(page.getByRole("dialog", { name: "Cancelar mensalidade" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.getByRole("dialog").getByRole("button", { name: "Voltar" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.goto(studentUrl(student.id));
    const monthLabel = formatCompetence(currentCompetence());
    const pay = page.getByRole("button", { name: `Registrar pagamento de ${monthLabel}` });
    await waitForHydration(pay);
    await pay.click();
    await expect(
      page.getByRole("form", { name: `Registrar pagamento de ${monthLabel}` }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
    const change = page.getByRole("button", { name: "Trocar de plano" });
    await change.scrollIntoViewIfNeeded();
    await change.click();
    await expect(page.getByRole("form", { name: "Trocar de plano" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
