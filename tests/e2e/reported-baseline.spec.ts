import { expect, test } from "./fixtures";

import { PASSWORD, supabaseAs, uniqueSuffix } from "./helpers";
import { holdActions } from "./missed-rolls-helpers";
import { createPilotAcademy, reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Sprint 12: o dono copia a folha dos números de antes, vê cada um ao lado do medido, corrige e apaga.
// Academia descartável; dados sintéticos.

test("a folha dos números de antes: preencher, comparar, corrigir e apagar", async ({ page }) => {
  test.setTimeout(90_000);
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  const results = `/app/${academy.slug}/results`;
  const card = (metric: string) => page.locator(`[data-metric="${metric}"]`);
  const noSideScroll = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(results);
  await page.getByRole("link", { name: "Informar os números de antes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Números de antes" })).toBeVisible();
  await noSideScroll();

  // Um erro mostra o campo e não perde o que foi digitado.
  await page.getByLabel("De quando são os números").fill("dezembro de 2026");
  await page.getByLabel("Frequência média (%)").fill("62,5");
  await page.getByLabel("Quantas ficaram sem pagar").fill("12");
  await page.getByRole("button", { name: "Salvar números" }).click();
  await expect(page.getByText("Diga quantas mensalidades venceram no total.")).toBeVisible();
  await expect(page.getByLabel("Frequência média (%)")).toHaveValue("62,5");

  await page.getByLabel("Quantas venceram no mês").fill("80");
  await page.getByLabel("Alunos ativos").fill("100");
  await page.getByLabel("Alunos que saíram por mês").fill("8");
  await page.getByLabel("Antes do BeltFlow").fill("10");
  await page.getByRole("button", { name: "Salvar números" }).click();
  await expect(page.getByText("Números de antes salvos.")).toBeInViewport();
  await expect(page.getByLabel("Frequência média (%)")).toHaveValue("62,5");

  await page.getByRole("link", { name: "Resultados", exact: true }).last().click();
  await expect(card("attendance_rate")).toContainText("Antes, informado pela academia");
  await expect(card("attendance_rate")).toContainText("62,5% (dezembro de 2026)");
  await expect(card("delinquency_rate")).toContainText("12 de 80 mensalidades");
  await expect(card("retention")).toContainText("92,0%");
  await expect(card("graduations")).not.toContainText("informado pela academia");
  await expect(page.locator('[data-reported="admin_hours"]')).toContainText("10 h por semana");
  await noSideScroll();

  // Outra pessoa da academia sem o papel não chega nem lê; aqui, a conta de outra academia.
  const other = await createPilotAcademy(`${id}b`);
  const stranger = await supabaseAs(other.ownerEmail, PASSWORD);
  const stolen = await stranger
    .from("reported_baselines")
    .select("academy_id")
    .eq("academy_id", academy.academyId);
  expect(stolen.data).toEqual([]);

  // Duas pessoas com a folha aberta: quem abriu antes não grava por cima.
  const before = `${results}/before`;
  await page.goto(before);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const seen = await owner
    .from("reported_baselines")
    .select("updated_at")
    .eq("academy_id", academy.academyId)
    .single();
  const changed = await owner.rpc("save_reported_baseline", {
    p_academy_id: academy.academyId,
    p_attendance_rate: 62.5,
    p_seen_at: seen.data!.updated_at,
  });
  expect(changed.error, changed.error?.message).toBeNull();
  await page.getByLabel("Matrículas novas por mês").fill("5");
  await page.getByRole("button", { name: "Salvar números" }).click();
  await expect(page.getByText("Outra pessoa mudou estes números")).toBeVisible();

  // Suspensa: lê, sem botão de gravar.
  try {
    await suspendAcademy(academy.academyId);
    await page.goto(before);
    await expect(page.getByLabel("Frequência média (%)")).toHaveValue("62,5");
    await expect(page.getByRole("button", { name: "Salvar números" })).toHaveCount(0);
  } finally {
    await reactivateIfSuspended(academy.academyId);
  }

  // Pelo link, sem recarregar: salvar, salvar de novo e apagar. A folha tem de ficar vazia de verdade.
  // Com sinal fraco, ela para até a resposta: o que se digitasse sumiria ao apagar e se misturaria ao salvar.
  await page.goto(results);
  await page.getByRole("link", { name: "Ver ou corrigir os números de antes" }).click();
  const newStudents = page.getByLabel("Matrículas novas por mês");
  const save = page.getByRole("button", { name: "Salvar números" });
  const answer = await holdActions(page);
  for (const value of ["6", "7"]) {
    await newStudents.fill(value);
    await save.click();
    await expect(newStudents).toBeDisabled();
    await answer();
    await expect(page.getByText("Números de antes salvos.")).toBeInViewport();
    await expect(save).toBeEnabled();
    // Quem só esperou recebe o foco na confirmação.
    await expect(page.locator(":focus")).toHaveText("Números de antes salvos.");
  }
  await page.getByRole("button", { name: "Apagar números de antes" }).click();
  await page.getByRole("button", { name: "Apagar os números" }).click();
  await expect(newStudents).toBeDisabled();
  await expect(save).toBeDisabled();
  await answer();
  await expect(page.getByText("Números de antes apagados.")).toBeInViewport();
  await expect(page.getByText("Números de antes salvos.")).toHaveCount(0);
  await expect(page.getByLabel("Frequência média (%)")).toHaveValue("");
  await expect(newStudents).toHaveValue("");
  await page.goto(results);
  await expect(page.getByRole("link", { name: "Informar os números de antes" })).toBeVisible();
  await expect(card("attendance_rate")).not.toContainText("informado pela academia");
});
