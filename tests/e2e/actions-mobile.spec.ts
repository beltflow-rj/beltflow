import { expect, test } from "@playwright/test";

import {
  ACTION_SETTINGS_URL,
  ACTIONS_URL,
  alertCard,
  alertEventCount,
  clickOpenWhatsApp,
  closeTestAlerts,
  holdRefresh,
  openAbsenceAlert,
  RESULTS_URL,
  seedStudent,
  setOptOut,
} from "./actions-helpers";
import {
  DEMO,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  openAppMenu,
  signIn,
  waitForHydration,
} from "./helpers";

// Sprint 08a — Ações e Resultados no celular (375 px): cartões com o botão principal à mão, alvos
// de 44 px, nada de rolagem lateral, e o "Mandou a mensagem?" depois de abrir o WhatsApp. Só no
// projeto "mobile".

test.use({ viewport: { width: 375, height: 812 } });

test.describe("Sprint 08a — Ações no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "Só no projeto mobile.");

  test.beforeEach(() => {
    holdRefresh();
  });

  test.afterEach(() => {
    closeTestAlerts();
  });

  test("lista em cartões, alvos de 44 px e o WhatsApp com a pergunta na volta", async ({
    page,
  }) => {
    const student = seedStudent("adult");
    setOptOut("students", student.id, false);
    const id = openAbsenceAlert(student);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTIONS_URL });
    await expect(page.getByRole("heading", { name: "Ações", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);

    const card = alertCard(page, id);
    await expectWithinScreenWidth(page, card);
    const whatsapp = card.getByRole("link", { name: /Abrir WhatsApp/ });
    await expectWithinScreenWidth(page, whatsapp);
    await expectTapTarget(whatsapp);
    await expectTapTarget(card.getByRole("button", { name: /^Registrar contato/ }));
    await expectTapTarget(card.getByRole("button", { name: /^Lembrar depois/ }));
    await expectTapTarget(card.getByRole("button", { name: /^Dispensar/ }));
    // As pílulas do filtro rolam dentro da própria faixa: a página não rola de lado.
    await expectTapTarget(
      page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link").first(),
    );

    await waitForHydration(whatsapp);
    await clickOpenWhatsApp(page, card);
    await expect(card.getByText("Mandou a mensagem?")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTapTarget(card.getByRole("button", { name: "Sim, mandei" }));
    await card.getByRole("button", { name: "Sim, mandei" }).click();
    await expect.poll(() => alertEventCount(id)).toBe(1);
  });

  test("o menu mostra 'Ações' com o contador", async ({ page }) => {
    openAbsenceAlert(seedStudent("adult"));
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: ACTIONS_URL });
    const nav = await openAppMenu(page);
    await expect(nav.getByRole("link", { name: /^Ações/ })).toHaveAccessibleName(
      /Ações, \d+ avisos? em aberto/,
    );
    await expect(nav.getByRole("link", { name: "Resultados" })).toBeVisible();
  });

  test("lembrar depois e dispensar cabem na tela", async ({ page }) => {
    const student = seedStudent("adult");
    const id = openAbsenceAlert(student);
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: ACTIONS_URL });
    const card = alertCard(page, id);
    const snooze = card.getByRole("button", { name: /^Lembrar depois/ });
    await waitForHydration(snooze);
    await snooze.click();
    const form = card.getByRole("form", { name: `Lembrar depois: ${student.fullName}` });
    await form.getByRole("radio", { name: "Escolher a data" }).check();
    // "Data" exato: o rádio "Escolher a data" também tem a palavra (o seletor era ambíguo).
    await expectWithinScreenWidth(page, form.getByLabel("Data", { exact: true }));
    await expectNoHorizontalScroll(page);
    await form.getByRole("button", { name: "Cancelar" }).click();

    await card.getByRole("button", { name: /^Dispensar/ }).click();
    const dismiss = card.getByRole("form", { name: `Dispensar o aviso de ${student.fullName}` });
    await expectWithinScreenWidth(page, dismiss.getByRole("button", { name: "Dispensar" }));
    await expectNoHorizontalScroll(page);
  });

  test("Resultados e Configurações → Ações sem rolagem lateral", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: RESULTS_URL });
    await expect(page.getByRole("heading", { name: "Resultados", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const link = page.getByRole("link", { name: "Ver os registros de Frequência" });
    await expectTapTarget(link);
    await link.click();
    await expect(page.getByRole("heading", { name: "Frequência", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);

    await page.goto(ACTION_SETTINGS_URL);
    await expect(page.getByRole("heading", { name: "Ações: prazos e mensagens" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTapTarget(page.getByRole("button", { name: "Salvar prazos" }));
  });
});
