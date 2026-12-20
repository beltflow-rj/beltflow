import { expect, test } from "@playwright/test";

import {
  ACTION_SETTINGS_URL,
  ACTIONS_URL,
  alertCard,
  alertEventCount,
  chooseFromMore,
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
    // O resto fica no menu "Mais", com itens de 44 px que cabem na tela.
    const more = card.getByRole("button", { name: /^Mais/ });
    await expectTapTarget(more);
    await waitForHydration(more);
    await more.click();
    for (const name of [/^Ligar/, "Lembrar depois", "Dispensar", "Histórico"]) {
      const item = page.getByRole("menuitem", { name });
      await expectTapTarget(item);
      await expectWithinScreenWidth(page, item);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    // As pílulas do filtro rolam dentro da própria faixa: a página não rola de lado.
    await expectTapTarget(
      page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link").first(),
    );
    // A pílula selecionada fica à vista, mesmo a última da faixa (sem o teste rolar nada).
    const pills = page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link");
    const lastHref = await pills.last().getAttribute("href");
    await page.goto(lastHref!);
    const selected = page
      .getByRole("navigation", { name: "Filtrar avisos" })
      .locator('[aria-current="page"]');
    await waitForHydration(selected);
    await expect
      .poll(async () => {
        const box = await selected.boundingBox();
        return box ? box.x >= 0 && box.x + box.width <= 375.5 : false;
      })
      .toBe(true);
    await page.goto(ACTIONS_URL);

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
    await chooseFromMore(page, card, "Lembrar depois");
    const form = card.getByRole("form", { name: `Lembrar depois: ${student.fullName}` });
    await form.getByRole("radio", { name: "Escolher a data" }).check();
    // "Data" exato: o rádio "Escolher a data" também tem a palavra (o seletor era ambíguo).
    await expectWithinScreenWidth(page, form.getByLabel("Data", { exact: true }));
    await expectNoHorizontalScroll(page);
    await form.getByRole("button", { name: "Cancelar" }).click();

    await chooseFromMore(page, card, "Dispensar");
    const dismiss = card.getByRole("form", { name: `Dispensar o aviso de ${student.fullName}` });
    await expectWithinScreenWidth(page, dismiss.getByRole("button", { name: "Dispensar" }));
    await expectNoHorizontalScroll(page);
  });

  test("Resultados e Configurações → Ações sem rolagem lateral", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: RESULTS_URL });
    await expect(page.getByRole("heading", { name: "Resultados", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    // No celular, "Como é calculado" abre e fecha.
    const attendance = page.getByRole("region", { name: "Frequência" });
    const how = attendance.locator("summary", { hasText: "Como é calculado" });
    await expectTapTarget(how);
    const fonte = attendance.locator("details").getByText("Fonte");
    await expect(fonte).toBeHidden();
    await how.click();
    await expect(fonte).toBeVisible();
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
