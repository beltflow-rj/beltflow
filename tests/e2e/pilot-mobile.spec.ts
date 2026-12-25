import { expect, test } from "./fixtures";
import {
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  PASSWORD,
  SUPER_ADMIN,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  createPilotAcademy,
  exportUrl,
  importUrl,
  openSupportSheet,
  pilotCsv,
  PLATFORM_MESSAGES_URL,
  previewSection,
  sendSupportMessage,
  uploadSpreadsheet,
} from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Sprint 10a — pronto para o piloto no celular (375 px): importar (etapas e prévia), exportar, os
// primeiros passos, a folha do "Fale com a BeltFlow" e a lista de mensagens da plataforma, sem
// rolagem lateral e com alvos de 44 px. Roda no projeto "desktop" com a tela de 375 px: ao contrário
// do billing-mobile.spec.ts, que só roda no "mobile", ele não se pula fora do celular.

test.use({ viewport: { width: 375, height: 812 } });

test.describe("Sprint 10a — pronto para o piloto em 375 px", () => {
  test.setTimeout(180_000);

  test("importar, primeiros passos e exportar cabem na tela", async ({ page }) => {
    const id = uniqueSuffix();
    const academy = await createPilotAcademy(id);
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // Primeiros passos no início.
    await page.goto(`/app/${academy.slug}`);
    const steps = page.getByRole("region", { name: "Primeiros passos" });
    await expect(steps).toBeVisible();
    await expectNoHorizontalScroll(page);
    for (const link of await steps.getByRole("link").all()) {
      await expectWithinScreenWidth(page, link);
      await expectTapTarget(link);
    }
    await expectTapTarget(steps.getByRole("button", { name: "Não mostrar mais" }));

    // A entrada da importação na lista de alunos.
    await page.goto(`/app/${academy.slug}/students`);
    const entry = page.getByRole("link", { name: "Importar planilha" });
    await expectWithinScreenWidth(page, entry);
    await expectTapTarget(entry);
    await expectNoHorizontalScroll(page);

    // Etapa 1 e a prévia.
    await page.goto(importUrl(academy.slug));
    await expectNoHorizontalScroll(page);
    const template = page.getByRole("link", { name: "Baixar o modelo" });
    await expectWithinScreenWidth(page, template);
    await expectTapTarget(template);
    const check = page.getByRole("button", { name: "Conferir a planilha" });
    await expectWithinScreenWidth(page, check);
    await expectTapTarget(check);
    await uploadSpreadsheet(page, pilotCsv(id).csv);
    const preview = previewSection(page);
    await expect(preview.locator("[data-import-summary]")).toBeVisible();
    await expectNoHorizontalScroll(page);
    const confirm = preview.getByRole("button", { name: "Importar 4 alunos" });
    await expectWithinScreenWidth(page, confirm);
    await expectTapTarget(confirm);
    for (const button of await preview
      .getByRole("group", { name: "Mostrar as linhas" })
      .getByRole("button")
      .all()) {
      await expectTapTarget(button);
    }
    for (const row of await preview.locator("[data-import-row]").all()) {
      await expectWithinScreenWidth(page, row);
    }
    await confirm.click();
    await expect(page.locator("[data-import-result]")).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Exportar.
    await page.goto(exportUrl(academy.slug));
    await expectNoHorizontalScroll(page);
    const download = page.getByRole("button", { name: "Baixar os dados" });
    await expectWithinScreenWidth(page, download);
    await expectTapTarget(download);
    // Quem só espera recebe o foco na resposta, que nasce acima do botão.
    await waitForHydration(download);
    await download.click();
    await expect(page.locator("[data-export-done]")).toBeFocused();
  });

  test("Fale com a BeltFlow pelo menu do celular e a lista da plataforma", async ({ page }) => {
    const body = `Dúvida de teste E2E no celular ${uniqueSuffix()}.`;
    await loginAs(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/classes`);
    const sheet = await openSupportSheet(page);
    await expectNoHorizontalScroll(page);
    for (const kind of ["Sugestão", "Problema", "Dúvida"]) {
      const pill = sheet.getByRole("group", { name: "Tipo" }).locator("label", { hasText: kind });
      await expectWithinScreenWidth(page, pill);
      await expectTapTarget(pill);
    }
    await expectWithinScreenWidth(page, sheet.getByLabel("Mensagem", { exact: true }));
    const send = sheet.getByRole("button", { name: "Enviar mensagem" });
    await expectWithinScreenWidth(page, send);
    await expectTapTarget(send);
    await sendSupportMessage(sheet, "Dúvida", body);
    await expect(sheet.locator("[data-support-message]").filter({ hasText: body })).toBeVisible();

    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(PLATFORM_MESSAGES_URL);
    await expect(page.getByRole("heading", { level: 1, name: "Mensagens" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const item = page.locator("[data-support-message]").filter({ hasText: body });
    await expect(item).toContainText(`${DEMO_BASE}/classes`);
    await expectWithinScreenWidth(page, item);
    for (const button of await item.getByRole("button").all()) {
      await expectWithinScreenWidth(page, button);
      await expectTapTarget(button);
    }
    for (const link of await page
      .getByRole("navigation", { name: "Mensagens por situação" })
      .getByRole("link")
      .all()) {
      await expectTapTarget(link);
    }
    await expectTapTarget(page.getByRole("button", { name: "Filtrar" }));
  });
});
