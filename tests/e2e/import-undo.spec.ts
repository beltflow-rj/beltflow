import { expect, test } from "./fixtures";

import {
  DEMO,
  expectNoHorizontalScroll,
  expectNotFound,
  PASSWORD,
  supabaseAs,
  uniqueSuffix,
} from "./helpers";
import { createPilotAcademy, importUrl, pilotCsv, uploadSpreadsheet } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Sprint 11b — desfazer uma importação pelas telas: importar errado, usar um aluno, desfazer e importar de
// novo. Academia descartável por teste; dados sintéticos.

test("importar, usar um aluno, desfazer o resto e importar de novo", async ({ page }) => {
  test.setTimeout(120_000);
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const { csv, names } = pilotCsv(id);
  const students = async () =>
    (await owner.from("students").select("id, full_name").eq("academy_id", academy.academyId))
      .data ?? [];

  await loginAs(page, academy.adminEmail, PASSWORD);
  await page.goto(importUrl(academy.slug));
  await expect(page.getByRole("link", { name: "Desfazer uma importação recente" })).toHaveCount(0);
  await uploadSpreadsheet(page, csv);
  await page.getByRole("button", { name: /^Importar \d+ alunos?$/ }).click();
  await expect(page.getByRole("region", { name: "Resultado da importação" })).toBeVisible();
  const imported = await students();
  expect(imported.length).toBeGreaterThan(1);
  const used = imported.find((s) => s.full_name === names.adult)!;
  const note = await owner.rpc("add_student_note", { p_student_id: used.id, p_body: "treinou" });
  expect(note.error).toBeNull();

  await page.getByRole("link", { name: "Desfazer a importação" }).click();
  await page.getByRole("link", { name: /^Ver quem sai/ }).click();
  await expect(
    page.getByRole("heading", { name: `${imported.length - 1} alunos vão sair` }),
  ).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: names.adult })).toContainText(
    "Tem observação na ficha",
  );
  await expectNoHorizontalScroll(page);
  const undoUrl = page.url();

  // Abrir a prévia e desistir não muda nada.
  await page.getByRole("button", { name: "Desfazer esta importação" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  expect(await students()).toHaveLength(imported.length);

  await page.getByRole("button", { name: "Desfazer esta importação" }).click();
  await page.getByRole("button", { name: `Apagar ${imported.length - 1} alunos` }).click();
  await expect(page.getByText(`${imported.length - 1} alunos apagados.`)).toBeVisible();
  expect((await students()).map((s) => s.id)).toEqual([used.id]);

  // A planilha entra de novo: quem saiu volta, quem ficou não duplica.
  await page.getByRole("link", { name: "Importar a planilha corrigida" }).click();
  await uploadSpreadsheet(page, csv);
  await page.getByRole("button", { name: /^Importar \d+ alunos?$/ }).click();
  await expect(page.getByRole("region", { name: "Resultado da importação" })).toBeVisible();
  expect(await students()).toHaveLength(imported.length);

  // O dono lê no Histórico o que aconteceu.
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/settings/history`);
  await expect(
    page.getByText(`desfez uma importação de planilha e apagou ${imported.length - 1} alunos`),
  ).toBeVisible();

  // Outra academia não alcança esta importação, nem sabendo o endereço.
  const importId = undoUrl.split("/").at(-1)!;
  await loginAs(page, DEMO.owner);
  await page.goto(undoUrl);
  await expectNotFound(page);
  await page.goto(`/app/academia-demo/students/import/undo/${importId}`);
  await expectNotFound(page);
});

test("professor e financeiro não abrem a tela", async ({ page }) => {
  for (const email of [DEMO.instructor, DEMO.financial]) {
    await loginAs(page, email);
    await page.goto("/app/academia-demo/students/import/undo");
    await expectNotFound(page);
  }
});
