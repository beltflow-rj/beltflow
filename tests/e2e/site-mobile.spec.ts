import { expect, test } from "./fixtures";

import {
  DEMO,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  signIn,
  waitForHydration,
} from "./helpers";
import {
  cleanupLeads,
  clearRateLimits,
  createWalkInLead,
  expectThanksPage,
  fillLeadForm,
  leadCard,
  leadForm,
  leadsByContact,
  leadsUrl,
  RATE_LIMIT_TEXT,
  siteUrl,
  submitLeadForm,
  trackLead,
  uniqueLead,
  waitMinFillTime,
} from "./site-helpers";

// Sprint 07b — o site público e a lista de Interessados no celular (plano 07, seção 8, "07b"). Só no
// projeto "mobile" (Pixel 7), em 375 px. Re-executável sem `npm run db:reset` (site-helpers.ts).

test.describe("Sprint 07b — site e Interessados no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "Roda no projeto mobile (Pixel 7).");

  test.beforeEach(async ({ page }) => {
    clearRateLimits();
    await page.setViewportSize({ width: 375, height: 812 });
  });
  test.afterEach(async () => {
    clearRateLimits();
    await cleanupLeads();
  });

  // Regressão (achada pelo E2E da 07b e corrigida na revisão): em 375 px a página rolava na
  // horizontal (scrollWidth 474) porque o texto `sr-only` das pílulas dos dias (`position:
  // absolute`) escapava da faixa com `overflow-x-auto`, que não era `relative`
  // (src/components/site/site-schedule.tsx).
  test("o site em 375 px não rola na horizontal (com as pílulas dos dias)", async ({ page }) => {
    await page.goto(siteUrl());
    await waitForHydration(
      page.getByRole("group", { name: "Escolha o dia da semana" }).getByRole("button").first(),
    );
    await expectNoHorizontalScroll(page);
    await page.locator("#agendar").scrollIntoViewIfNeeded();
    await expectNoHorizontalScroll(page);
  });

  test("o site em 375 px: um dia por vez em pílulas, que cabem na tela", async ({ page }) => {
    await page.goto(siteUrl());
    await expectWithinScreenWidth(
      page,
      page.getByRole("link", { name: "Agendar aula experimental" }),
    );

    const pills = page.getByRole("group", { name: "Escolha o dia da semana" });
    await expect(pills).toBeVisible();
    const buttons = pills.getByRole("button");
    const total = await buttons.count();
    expect(total).toBeGreaterThan(1);
    await expect(pills.locator('button[aria-pressed="true"]')).toHaveCount(1);
    for (let i = 0; i < total; i++) await expectTapTarget(buttons.nth(i));

    // Só o dia escolhido aparece; trocar a pílula troca o dia.
    const dayCards = page.locator('li[id^="dia-"]');
    const visibleDays = async () => {
      const ids: string[] = [];
      for (const card of await dayCards.all())
        if (await card.isVisible()) ids.push((await card.getAttribute("id"))!);
      return ids;
    };
    const before = await visibleDays();
    expect(before).toHaveLength(1);
    const notChosen = pills.locator('button[aria-pressed="false"]').first();
    await waitForHydration(notChosen);
    const target = (await notChosen.getAttribute("aria-controls"))!;
    // Pelo dia (o seletor "não escolhida" mudaria de botão depois do toque).
    const other = pills.locator(`button[aria-controls="${target}"]`);
    await other.click();
    await expect(other).toHaveAttribute("aria-pressed", "true");
    await expect.poll(visibleDays).toEqual([target]);
    // O cartão do dia escolhido cabe inteiro na largura (e a página não rola: o teste acima).
    await expectWithinScreenWidth(page, page.locator(`#${target}`));
  });

  test("o formulário é usável em 375 px e envia o pedido", async ({ page }) => {
    const lead = uniqueLead("Celular");
    await page.goto(siteUrl());
    await page.getByRole("link", { name: "Agendar aula experimental" }).click();
    const form = leadForm(page);
    for (const control of [
      form.getByLabel("Seu nome"),
      form.getByLabel("Telefone ou WhatsApp"),
      form.getByLabel("E-mail"),
      form.getByLabel("Idade de quem vai treinar"),
      form.getByRole("button", { name: "Enviar pedido" }),
    ]) {
      await expectWithinScreenWidth(page, control);
      await expectTapTarget(control);
    }
    await expectTapTarget(form.locator("label").filter({ hasText: "Para mim" }));
    await fillLeadForm(page, lead, { forChild: { firstName: "Bento", age: 10 } });
    await expectWithinScreenWidth(page, form.getByLabel("Primeiro nome da criança"));
    await expectWithinScreenWidth(page, form.getByRole("checkbox", { name: /Li o aviso/ }));
    await waitMinFillTime(page);
    await submitLeadForm(page);
    await expectThanksPage(page, [lead.name, lead.email, "Bento"]);
    await expectNoHorizontalScroll(page);
    const rows = await leadsByContact(lead);
    expect(rows).toHaveLength(1);
    trackLead(rows[0]!.id);
    expect(rows[0]).toMatchObject({
      for_minor: true,
      participant_first_name: "Bento",
      participant_age: 10,
    });
  });

  test("o pedido recusado: a mensagem nasce no alto, e a tela leva até ela quem só espera", async ({
    page,
  }) => {
    // A recusa sai do próprio navegador, e demora como num sinal fraco: nada chega ao servidor.
    await page.route("**/interesse", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.fulfill({ status: 429, json: { ok: false, error: "limite" } });
    });
    await page.goto(siteUrl());
    const send = leadForm(page).getByRole("button", { name: "Enviar pedido" });
    const alert = leadForm(page).getByRole("alert");
    await waitForHydration(send);
    await fillLeadForm(page, uniqueLead("Recusado"));
    for (const attempt of [1, 2]) {
      await send.click();
      await expect(alert, `envio ${attempt}`).toBeFocused();
      await expect(alert).toHaveText(RATE_LIMIT_TEXT);
      await expect(alert).toBeInViewport({ ratio: 1 });
    }
  });

  test("a lista de Interessados em 375 px: cartões inteiros e o registro de contato à mão", async ({
    page,
  }) => {
    const lead = uniqueLead("Lista celular");
    trackLead(await createWalkInLead(lead));
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: leadsUrl() });
    await expect(page.getByRole("heading", { level: 1, name: "Interessados" })).toBeVisible();
    await expectNoHorizontalScroll(page);

    const card = leadCard(page, lead.name);
    await expectWithinScreenWidth(page, card);
    const contact = card.getByRole("button", { name: `Registrar contato com ${lead.name}` });
    await expectWithinScreenWidth(page, contact);
    await expectTapTarget(contact);
    await waitForHydration(contact);
    await contact.click();
    const form = page.getByRole("form", { name: `Registrar contato com ${lead.name}` });
    await expectWithinScreenWidth(page, form.getByRole("button", { name: "Registrar" }));
    await form.getByRole("button", { name: "Registrar" }).click();
    await expect(page.getByText("Contato registrado.")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
