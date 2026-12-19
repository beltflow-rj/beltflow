import { readFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import {
  DEMO,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  SUPER_ADMIN,
  signIn,
  supabaseAs,
  waitForHydration,
} from "./helpers";
import {
  APPROVER,
  certificatesOf,
  certificatesUrl,
  cleanupCertificates,
  graduatedStudent,
  graduationSection,
  issueViaApi,
  letterSuffix,
  settingsUrl,
  stepLabel,
  studentUrl,
} from "./certificates-helpers";

// Sprint 06a — certificados no celular (plano, seção 7: C8). Só no projeto "mobile" (Pixel 7), em
// 375 px. Re-executável sem `npm run db:reset` (ver certificates-helpers.ts).

async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.context().clearCookies();
  await signIn(page, email, password);
}

test.describe("Sprint 06a — certificados no celular (C8)", () => {
  test.skip(
    ({ isMobile }) => !isMobile,
    "Os certificados no celular rodam no projeto mobile (Pixel 7).",
  );

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
  });

  test.afterEach(async () => {
    await cleanupCertificates();
  });

  test("a partir da ficha: emitir em 1 toque mais a confirmação e baixar em 1 toque", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const name = `Aluna Celular ${letterSuffix()}`;
    const { studentId, graduationId, graduatedOn } = await graduatedStudent(owner, name);
    let taps = 0;

    await loginAs(page, APPROVER);
    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);

    // 1. "Emitir certificado" no passo.
    const issue = section.getByRole("button", {
      name: `Emitir certificado: ${stepLabel(graduatedOn)}`,
    });
    await waitForHydration(issue);
    await expectWithinScreenWidth(page, issue);
    await expectTapTarget(issue);
    await issue.click();
    taps++;
    await expectNoHorizontalScroll(page);

    // 2. A confirmação.
    const confirm = section.getByRole("button", { name: "Confirmar emissão" });
    await expectWithinScreenWidth(page, confirm);
    await expectTapTarget(confirm);
    await confirm.click();
    await expect(section.getByRole("status")).toHaveText("Certificado emitido.");
    expect(taps, "toques antes da confirmação").toBeLessThanOrEqual(2);
    const [certificate] = await certificatesOf(owner, graduationId);
    expect(certificate).toBeDefined();

    // 3. Baixar: 1 toque, e o navegador recebe o PDF.
    const download = section.getByRole("link", {
      name: `Baixar certificado nº ${certificate!.number} (PDF)`,
    });
    await expectWithinScreenWidth(page, download);
    await expectTapTarget(download);
    const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
    const bytes = readFileSync(await file.path());
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(file.suggestedFilename()).toBe(`certificado-${certificate!.number}.pdf`);

    // "Cancelar certificado" também é um alvo de 44 px, e o formulário cabe na tela.
    const cancel = section.getByRole("button", { name: /^Cancelar certificado/ });
    await expectWithinScreenWidth(page, cancel);
    await expectTapTarget(cancel);
    await cancel.click();
    await expect(section.getByLabel("Motivo do cancelamento")).toBeVisible();
    await expectTapTarget(section.getByRole("button", { name: "Confirmar cancelamento" }));
    await expectNoHorizontalScroll(page);
  });

  test("as telas novas cabem em 375 px, sem rolagem horizontal, com alvos de 44 px", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const issued = await graduatedStudent(owner, `Aluno Celular Emitido ${letterSuffix()}`);
    await issueViaApi(owner, issued.graduationId);
    await graduatedStudent(owner, `Aluna Celular Pendente ${letterSuffix()}`);

    // Dono: ficha, Certificados (com a confirmação do lote aberta) e o editor do modelo.
    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(issued.studentId));
    await expect(graduationSection(page)).toContainText("Certificado nº");
    await expectNoHorizontalScroll(page);

    await page.goto(certificatesUrl());
    await expect(page.getByRole("heading", { level: 1, name: "Certificados" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    for (const label of ["De", "Até"]) {
      await expectTapTarget(page.getByLabel(label, { exact: true }));
    }
    await expectTapTarget(page.getByRole("button", { name: "Ver período" }));
    const batch = page.getByRole("button", { name: /^Emitir todos os certificados de/ }).first();
    await waitForHydration(batch);
    await expectWithinScreenWidth(page, batch);
    await expectTapTarget(batch);
    await batch.click();
    await expectTapTarget(page.getByRole("button", { name: "Confirmar emissão" }).first());
    await expectNoHorizontalScroll(page);
    const print = page.getByRole("link", { name: /^Baixar para imprimir/ }).first();
    await expectWithinScreenWidth(page, print);
    await expectTapTarget(print);

    await page.goto(settingsUrl());
    await expect(page.getByRole("heading", { level: 1, name: "Certificado" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const form = page.getByRole("form", { name: "Modelo do certificado" });
    for (const control of [
      form.getByRole("button", { name: "Roxo (#6B3FB8)" }),
      form.getByRole("button", { name: /^Inserir \{nome\}/ }),
      form.getByRole("button", { name: "Salvar modelo" }),
      form.getByRole("link", { name: /^Ver prévia em PDF/ }),
    ]) {
      await expectWithinScreenWidth(page, control);
      await expectTapTarget(control);
    }

    // Admin: a prévia.
    await loginAs(page, DEMO.admin);
    await page.goto(settingsUrl());
    await expect(page.getByText("Só o dono muda o modelo.", { exact: false })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTapTarget(page.getByRole("link", { name: /^Ver prévia em PDF/ }));

    // Super Admin: o interruptor da plataforma.
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform");
    const toggle = page.getByRole("switch", {
      name: /^Academia Demo: Certificado também nos graus/,
    });
    await expectWithinScreenWidth(page, toggle);
    await expectTapTarget(toggle);
    await expectNoHorizontalScroll(page);
  });
});
