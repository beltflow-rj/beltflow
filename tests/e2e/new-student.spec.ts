import { formatBRL } from "@/lib/finance/money";

import { loginAs } from "./finance-helpers";
import { expect, test } from "./fixtures";
import { card, PASSWORD, uniqueSuffix, waitForHydration } from "./helpers";
import { addClass, addPlan, createEnrollAcademy, Taps } from "./new-student-helpers";
import { birthDateYearsAgo } from "./portal-helpers";

// Sprint 17, parte A — aluno novo num formulário só, no computador e no celular. Quem confere o que ficou gravado é o
// banco. Academia descartável por teste, com dados inventados.

/**
 * Os toques do caminho de antes da Sprint 17, medidos neste teste em 25/12/2026: a criança, a mãe com telefone e
 * e-mail, uma turma e o plano com 10% de desconto, em cinco formulários (aluno, responsável, status, turma e plano).
 */
const TAPS_BEFORE = 26;

test("os toques do caminho de hoje, com a criança, a mãe, a turma e o plano", async ({ page }) => {
  test.setTimeout(120_000);
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Infantil");
  await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/students`);

  const taps = new Taps();
  await taps.press(page.getByRole("link", { name: "Novo aluno" }).first());
  const submit = page.getByRole("button", { name: "Cadastrar aluno" });
  await waitForHydration(submit);
  await taps.fill(page.getByLabel("Nome completo"), `Theo Martins ${id}`);
  await taps.fill(page.getByLabel("Data de nascimento"), birthDateYearsAgo(9));
  await taps.check(page.getByLabel(/Confirmo que o aluno/));
  await taps.press(submit);
  await page.waitForURL(/\/students\/[0-9a-f-]{36}$/);

  const guardian = page.locator("details", { hasText: "Cadastrar novo responsável" });
  await waitForHydration(guardian.getByLabel("Nome completo"));
  await taps.press(guardian.locator("summary"));
  await taps.fill(guardian.getByLabel("Nome completo"), `Ana Lima ${id}`);
  await taps.fill(guardian.getByLabel("Telefone"), "20988887777");
  await taps.fill(guardian.getByLabel("E-mail"), `ana.${id}@exemplo.test`);
  await taps.choose(guardian.getByLabel("Parentesco"), "mother");
  await taps.check(guardian.getByLabel(/É responsável legal pelo aluno/));
  await taps.press(guardian.getByRole("button", { name: "Cadastrar e vincular" }));
  await expect(page.getByText("Responsável cadastrado e vinculado.")).toBeVisible();

  const status = card(page, "Status");
  await taps.choose(status.getByLabel("Novo status"), "active");
  await taps.press(status.getByRole("button", { name: "Mudar status" }));
  await expect(page.getByText("Status atualizado.")).toBeVisible();

  const classes = card(page, "Turmas");
  await taps.choose(classes.getByLabel("Matricular em turma"), { label: "Infantil" });
  await taps.press(classes.getByRole("button", { name: "Matricular", exact: true }));
  await expect(page.getByText("Aluno matriculado na turma.")).toBeVisible();

  const finance = card(page, "Mensalidades");
  await taps.press(finance.getByRole("button", { name: "Ligar a um plano" }));
  await taps.choose(finance.getByLabel("Plano", { exact: true }), {
    label: `Mensal (${formatBRL(15000)})`,
  });
  await taps.choose(finance.getByLabel("Desconto", { exact: true }), "percent");
  await taps.fill(finance.getByLabel("Percentual de desconto"), "10");
  await taps.press(finance.getByRole("button", { name: "Ligar ao plano" }));
  await expect(page.getByText("Plano do aluno salvo.")).toBeVisible();

  expect(taps.count).toBe(TAPS_BEFORE);
});
