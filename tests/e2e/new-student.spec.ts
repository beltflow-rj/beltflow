import type { Page } from "@playwright/test";

import { formatCompetence } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";

import {
  competenceIn,
  currentCompetence,
  definition,
  formatDateBR,
  loginAs,
  monthParam,
} from "./finance-helpers";
import { expect, test } from "./fixtures";
import {
  card,
  expectNoHorizontalScroll,
  expectTapTarget,
  formAlert,
  PASSWORD,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  openAppMenu,
} from "./helpers";
import { holdActions } from "./missed-rolls-helpers";
import {
  addClass,
  addLead,
  addMember,
  addPlan,
  createEnrollAcademy,
  daysAgo,
  type EnrollAcademy,
  enrolled,
  ok,
  Taps,
} from "./new-student-helpers";
import { reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { birthDateYearsAgo } from "./portal-helpers";

// Sprint 17, parte A — aluno novo num formulário só, no computador e no celular. Quem confere o que ficou gravado é o
// banco. Academia descartável por teste, com dados inventados. As regras uma a uma: tests/unit/students-enroll.test.ts.

/**
 * Os toques do caminho de antes da Sprint 17, medidos neste mesmo teste em 25/12/2026 (no commit que o criou), com o
 * mesmo aluno: cinco formulários (aluno, responsável, status, turma e plano).
 */
const TAPS_BEFORE = 26;

test.setTimeout(120_000);

const RECORD = /\/students\/([0-9a-f-]{36})\?cadastro=/;
const receipt = (page: Page) => page.getByRole("region", { name: "Aluno cadastrado" });
const experimental = (page: Page) => page.getByRole("region", { name: "Aluno Experimental" });
const missing = (page: Page) => page.getByRole("region", { name: "O que falta ao aluno" });
const submitButton = (page: Page) => page.getByRole("button", { name: "Cadastrar aluno" });
const situation = (page: Page, label: "Já se matriculou" | "Veio experimentar") =>
  page.getByRole("radio", { name: label });

/** O formulário aberto e pronto. */
async function openForm(page: Page, slug: string, path = "students/new") {
  await page.goto(`/app/${slug}/${path}`);
  await waitForHydration(submitButton(page));
}

async function fillStudent(page: Page, name: string, age: number) {
  await page.getByLabel("Nome completo", { exact: true }).fill(name);
  await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(age));
  await page.getByLabel(/Confirmo que o aluno/).check();
}

async function fillMother(page: Page, name: string, id: string) {
  await page.getByLabel("Nome completo do responsável").fill(name);
  await page.getByLabel("Telefone do responsável").fill("20988887777");
  await page.getByLabel("E-mail do responsável").fill(`mae.${id}@exemplo.test`);
  await page.getByLabel("Parentesco").selectOption("mother");
  await expect(page.getByLabel(/É responsável legal pelo aluno/)).toBeChecked();
}

/** Espera a ficha abrir depois do cadastro. Devolve o id do aluno. */
async function recordOpened(page: Page): Promise<string> {
  await page.waitForURL(RECORD);
  return RECORD.exec(page.url())![1]!;
}

const countStudents = async ({ owner, academyId }: EnrollAcademy) =>
  (
    await owner
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academyId)
  ).count;

test("o dono cadastra a criança com mãe, turma e plano num envio só, com menos toques", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const classId = await addClass(academy, "Infantil");
  await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/students`);

  const taps = new Taps();
  await taps.press(page.getByRole("link", { name: "Novo aluno" }).first());
  await waitForHydration(submitButton(page));
  const name = `Theo Martins ${id}`;
  await taps.fill(page.getByLabel("Nome completo"), name);
  await taps.fill(page.getByLabel("Data de nascimento"), birthDateYearsAgo(9));
  await taps.check(situation(page, "Já se matriculou"));
  await taps.fill(page.getByLabel("Nome completo do responsável"), `Ana Lima ${id}`);
  await taps.fill(page.getByLabel("Telefone do responsável"), "20988887777");
  await taps.fill(page.getByLabel("E-mail do responsável"), `ana.${id}@exemplo.test`);
  await taps.choose(page.getByLabel("Parentesco"), "mother");
  // Com Mãe, a caixa já vem marcada: um toque a menos.
  await expect(page.getByLabel(/É responsável legal pelo aluno/)).toBeChecked();
  await taps.check(page.getByRole("checkbox", { name: "Infantil" }));
  await taps.choose(page.getByLabel("Plano", { exact: true }), {
    label: `Mensal (${formatBRL(15000)})`,
  });
  await taps.choose(page.getByLabel("Desconto", { exact: true }), "percent");
  await taps.fill(page.getByLabel("Percentual de desconto"), "10");
  await expect(page.getByText(`Valor previsto da mensalidade: ${formatBRL(13500)}`)).toBeVisible();
  await taps.check(page.getByLabel(/Confirmo que o aluno/));
  await taps.press(submitButton(page));

  const studentId = await recordOpened(page);
  expect(taps.count).toBe(17);
  expect(taps.count).toBeLessThan(TAPS_BEFORE);

  // A ficha abre dizendo o que entrou, com o foco.
  const today = todayInAcademy();
  const summary = receipt(page);
  await expect(summary).toBeFocused();
  for (const line of [
    "Status: Ativo",
    `Responsável: Ana Lima ${id}, mãe, responsável legal`,
    `Turma: Infantil, desde ${formatDateBR(today)}`,
    `Plano: Mensal, ${formatBRL(13500)}, vence no dia 10`,
    "Não falta nada.",
    // Sem mexer em "Primeira mensalidade", a cobrança começa no mês que vem (Sprint 19a, T3).
    `A mensalidade de ${formatCompetence(competenceIn(1))} sai em Gerar mensalidades.`,
  ])
    await expect(summary.getByText(line, { exact: true })).toBeVisible();
  await expect(experimental(page)).toHaveCount(0);

  // No banco, na chamada e em Gerar mensalidades.
  expect(await enrolled(academy, studentId)).toEqual({
    status: "active",
    guardians: [{ relationship: "mother", is_legal_guardian: true }],
    classes: [{ class_id: classId, starts_on: today }],
    plans: [{ discount_kind: "percent", discount_value: 10, starts_on: competenceIn(1) }],
  });
  const session = ok(
    await academy.owner.rpc("open_session", {
      p_class_id: classId,
      p_schedule_id: null as unknown as string,
      p_session_date: today,
      p_start_time: "06:00",
      p_duration_minutes: 60,
    }),
  );
  await page.goto(`/app/${academy.slug}/attendance/${session}`);
  await expect(page.getByText(name).first()).toBeVisible();
  await page.goto(`/app/${academy.slug}/finance?month=${monthParam(competenceIn(1))}`);
  const generate = page.getByRole("region", { name: /^Gerar mensalidades de / });
  await expect(definition(generate, "Total")).toContainText(formatBRL(13500));
});

test("com uma página do menu que não chega, o cadastro sai na hora", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  // Turmas não responde, nem o começo dela, que o Next busca adiantado.
  await page.route(/\/classes(\?|$)/, () => undefined);
  await openForm(page, academy.slug);
  const menu = await openAppMenu(page);
  await menu.getByRole("link", { name: "Turmas" }).click();
  if (await page.getByRole("dialog").isVisible()) await page.keyboard.press("Escape");
  await fillStudent(page, `Davi Rocha ${id}`, 30);
  await situation(page, "Já se matriculou").check();
  // Antes, o envio só saía uns 35 segundos depois, quando a página pedida vencia.
  const sent = page.waitForRequest((r) => r.method() === "POST", { timeout: 10_000 });
  await submitButton(page).click();
  await sent;
  await expect(page).toHaveURL(/\/students\/[0-9a-f-]{36}/);
});

test("com bolsa e turma desde antes: entra na turma na data certa e não é cobrado", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const kids = await addClass(academy, "Infantil", { min: 5, max: 11 });
  const adults = await addClass(academy, "Adultos", { min: 16 });
  await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Lia Prado ${id}`, 9);
  await page.getByLabel("Data de matrícula").fill(daysAgo(10));
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Rosa Prado ${id}`, id);

  // A idade só avisa, e só na turma marcada.
  await page.getByRole("checkbox", { name: "Adultos" }).check();
  await expect(
    page.getByText("Fora da faixa etária da turma (a partir de 16 anos)."),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "Adultos" }).uncheck();
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  await expect(page.getByText(/^Fora da faixa etária/)).toHaveCount(0);

  // Antes da matrícula na academia, a turma é recusada na tela, com o foco no campo.
  const since = page.getByLabel("A partir de");
  await expect(since).toHaveValue(todayInAcademy());
  await since.fill(daysAgo(20));
  await page.getByLabel("Plano", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Desconto", { exact: true }).selectOption("scholarship");
  await submitButton(page).click();
  await expect(page.getByText(/^A data é anterior à matrícula desse aluno/)).toBeVisible();
  await expect(since).toBeFocused();
  expect(await countStudents(academy)).toBe(0);

  await since.fill(daysAgo(7));
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  await expect(receipt(page).getByText("Plano: Mensal, não sai mensalidade")).toBeVisible();
  await expect(receipt(page)).not.toContainText("Gerar mensalidades");
  const saved = await enrolled(academy, studentId);
  expect(saved.classes).toEqual([{ class_id: kids, starts_on: daysAgo(7) }]);
  expect(saved.classes.some((c) => c.class_id === adults)).toBe(false);
  ok(
    (await academy.owner.rpc("generate_invoices", {
      p_academy_id: academy.academyId,
      p_competence: currentCompetence(),
    })) as never,
  );
  const invoices = await academy.owner.from("invoices").select("id").eq("student_id", studentId);
  expect(invoices.data).toEqual([]);
});

test("os blocos abrem quando servem, guardam o digitado, e o fechado não manda nada", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);

  // Sem escolher a situação, nada é gravado.
  await fillStudent(page, `Caio Reis ${id}`, 30);
  await submitButton(page).click();
  await expect(
    page.getByText("Escolha se o aluno já se matriculou ou veio experimentar."),
  ).toBeVisible();
  await expect(situation(page, "Já se matriculou")).toBeFocused();
  await expect(page.getByText(/A academia ainda não tem turma\./)).toBeVisible();
  await situation(page, "Já se matriculou").check();
  await expect(
    page.getByText("Escolha se o aluno já se matriculou ou veio experimentar."),
  ).toHaveCount(0);
  await expect(page.getByText(/A academia ainda não tem plano\./)).toBeVisible();

  const classId = await addClass(academy, "Adultos");
  const plan = await addPlan(academy, "Mensal", 15000);
  await openForm(page, academy.slug);
  await fillStudent(page, `Caio Reis ${id}`, 9);
  const guardian = page.getByLabel("Nome completo do responsável");
  await situation(page, "Já se matriculou").check();
  await submitButton(page).click();
  await expect(
    page.getByText(
      "Criança só entra como matriculada com o responsável legal. Preencha e marque a caixa, ou escolha “Veio experimentar”.",
    ),
  ).toBeVisible();
  await expect(guardian).toBeFocused();
  await guardian.fill("Dora Reis");
  await page.getByLabel("Plano", { exact: true }).selectOption(plan);
  await page.getByLabel("Desconto", { exact: true }).selectOption("fixed");
  await page.getByLabel("Desconto em reais").fill("30,00");

  // Virou adulto que veio experimentar: os dois blocos fecham.
  await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(30));
  await situation(page, "Veio experimentar").check();
  await expect(guardian).toHaveCount(0);
  await expect(page.getByLabel("Plano", { exact: true })).toHaveCount(0);
  // De volta, com o que foi digitado.
  await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(9));
  await situation(page, "Já se matriculou").check();
  await expect(guardian).toHaveValue("Dora Reis");
  await expect(page.getByLabel("Desconto em reais")).toHaveValue("30,00");

  await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(30));
  await situation(page, "Veio experimentar").check();
  await page.getByRole("checkbox", { name: "Adultos" }).check();
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  expect(await enrolled(academy, studentId)).toMatchObject({
    status: "experimental",
    guardians: [],
    classes: [{ class_id: classId }],
    plans: [],
  });

  // Quem veio experimentar: o que entrou e, embaixo, o que fazer se ele se matricular.
  await expect(receipt(page).getByText("Status: Experimental")).toBeVisible();
  await expect(receipt(page)).not.toContainText("Falta");
  await expect(experimental(page)).toContainText("Está como Experimental.");
  await experimental(page).getByRole("link", { name: "mude o status para Ativo" }).click();
  const status = card(page, "Status");
  await status.getByLabel("Novo status").selectOption("active");
  await status.getByRole("button", { name: "Mudar status" }).click();
  await expect(experimental(page)).toHaveCount(0);
});

test("a turma arquivada com a tela aberta não barra o cadastro, e a ficha diz o que faltou", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const classId = await addClass(academy, "Infantil");
  const other = await addClass(academy, "Juvenil");
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Nina Luz ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Vera Luz ${id}`, id);
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  const archived = await academy.owner.rpc("set_class_archived", {
    p_class_id: classId,
    p_archived: true,
  });
  expect(archived.error, archived.error?.message).toBeNull();
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  expect((await enrolled(academy, studentId)).status).toBe("active");
  const summary = receipt(page);
  await expect(
    summary.getByText("1 turma marcada não entrou. Ela pode ter sido arquivada ou retirada."),
  ).toBeVisible();
  await expect(summary.getByText("Plano. Sem ele, a mensalidade não sai.")).toBeVisible();
  await expect(summary).not.toContainText("Não falta nada.");

  // O link leva ao lugar de resolver, e a lista encolhe.
  await summary.getByRole("link", { name: "1 turma marcada" }).click();
  const classes = card(page, "Turmas");
  await waitForHydration(classes.getByLabel("Matricular em turma"));
  await classes.getByLabel("Matricular em turma").selectOption(other);
  await classes.getByRole("button", { name: "Matricular", exact: true }).click();
  await expect(summary).toContainText("Turma: Juvenil");
  await expect(summary).not.toContainText("turma marcada");
  expect(page.url()).toMatch(RECORD);
});

test("toque duplo e resposta perdida: um aluno só, e nada se corrige no meio", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Infantil");
  const plan = await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  const name = page.getByLabel("Nome completo", { exact: true });
  const percent = page.getByLabel("Percentual de desconto");
  await fillStudent(page, `Davi Souto ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Lara Souto ${id}`, id);
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  await page.getByLabel("Plano", { exact: true }).selectOption(plan);
  await page.getByLabel("Desconto", { exact: true }).selectOption("percent");
  await percent.fill("10");

  // O servidor grava tudo, e a resposta se perde.
  let lost = 0;
  let sent = 0;
  await page.route("**/students/new", async (route) => {
    if (!route.request().headers()["next-action"]) return route.fallback();
    sent += 1;
    if (lost > 0) return route.fallback();
    lost += 1;
    await route.fetch({ maxRedirects: 0 });
    await route.abort();
  });
  // Dois toques antes de a tela se redesenhar, como num celular lento: o dblclick espera, e não provava nada.
  await submitButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(formAlert(page)).toHaveText(
    "Não recebemos a resposta do servidor. Para não cadastrar duas vezes, os campos ficam parados. Confira a conexão e toque em Cadastrar aluno de novo: se ele já entrou, abrimos a ficha. O que precisar mudar, mude nela.",
  );
  expect(sent).toBe(1);
  expect(await countStudents(academy)).toBe(1);

  // Só o botão volta: trocar o nome criaria outro aluno, e o desconto trocado se perderia calado.
  await expect(name).toBeDisabled();
  await expect(percent).toBeDisabled();
  await expect(submitButton(page)).toBeEnabled();
  // Sair não cria ninguém: o Cancelar volta, e pergunta antes.
  const asked: string[] = [];
  page.once("dialog", async (dialog) => {
    asked.push(dialog.message());
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Cancelar" }).click();
  await expect
    .poll(() => asked)
    .toEqual(["O cadastro ainda não terminou. Sair e perder o que foi digitado?"]);
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  await expect(receipt(page)).toContainText("Não falta nada.");
  expect(await countStudents(academy)).toBe(1);
  const saved = await enrolled(academy, studentId);
  expect(saved).toMatchObject({ status: "active", plans: [{ discount_value: 10 }] });
  expect(saved.guardians).toHaveLength(1);
  expect(saved.classes).toHaveLength(1);
});

/** O formulário na tela, com o JavaScript preso até a função devolvida. */
async function openBeforeScripts(page: Page, slug: string) {
  let arrive = () => {};
  const gate = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(`/app/${slug}/students/new`, { waitUntil: "commit" });
  return arrive;
}

test("toque antes de o JavaScript chegar, com a resposta perdida: a tela não trava, e é um aluno só", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  let first = true;
  await page.route("**/students/new", async (route) => {
    if (!first || !route.request().headers()["next-action"]) return route.fallback();
    first = false;
    await route.fetch({ maxRedirects: 0 });
    await route.abort();
  });
  const scripts = await openBeforeScripts(page, academy.slug);
  const name = `Cedo Alves ${id}`;
  await fillStudent(page, name, 30);
  await situation(page, "Já se matriculou").check();
  await submitButton(page).click();
  scripts();
  await expect(formAlert(page)).toContainText("Não recebemos a resposta do servidor.");
  // Parado e com o que foi enviado, e não em branco.
  await expect(page.getByLabel("Nome completo", { exact: true })).toBeDisabled();
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(name);
  await submitButton(page).click();
  await recordOpened(page);
  expect(await countStudents(academy)).toBe(1);
});

test("toque antes de o JavaScript chegar, com recusa: o que foi digitado volta", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const classId = await addClass(academy, "Infantil");
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const scripts = await openBeforeScripts(page, academy.slug);
  const name = `Cedo Alves ${id}`;
  await fillStudent(page, name, 9);
  await page.getByLabel("Telefone (opcional)").fill("20977776666");
  await page.getByLabel("Faixa declarada").selectOption("grey");
  await situation(page, "Já se matriculou").check();
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  await submitButton(page).click();
  scripts();
  // A criança matriculada pede o responsável, e o bloco dele só abre agora.
  await expect(formAlert(page)).toContainText("Revise os campos destacados.");
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(name);
  await expect(page.getByLabel("Data de nascimento")).toHaveValue(birthDateYearsAgo(9));
  await expect(page.getByLabel("Telefone do aluno (opcional)")).toHaveValue(/7777-?6666$/);
  await expect(page.getByLabel("Faixa declarada")).toHaveValue("grey");
  await expect(situation(page, "Já se matriculou")).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Infantil" })).toBeChecked();
  await expect(page.getByLabel(/Confirmo que o aluno/)).toBeChecked();
  expect(await countStudents(academy)).toBe(0);
  await fillMother(page, `Rosa Alves ${id}`, id);
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  expect(await enrolled(academy, studentId)).toMatchObject({
    status: "active",
    classes: [{ class_id: classId }],
  });
});

test("o mesmo aluno de novo, com outro responsável e outro plano: fica o da ficha, e o cartão diz", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const plan = await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Experimental com a avó, e depois matriculado com a mãe.
  await openForm(page, academy.slug);
  await fillStudent(page, `Theo Pires ${id}`, 9);
  await situation(page, "Veio experimentar").check();
  await page.getByLabel("Nome completo do responsável").fill(`Avó Pires ${id}`);
  await page.getByLabel("Telefone do responsável").fill("20966665555");
  await page.getByLabel("Parentesco").selectOption("grandparent");
  await submitButton(page).click();
  await recordOpened(page);
  await openForm(page, academy.slug);
  await fillStudent(page, `Theo Pires ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Mãe Pires ${id}`, id);
  await submitButton(page).click();
  const child = await recordOpened(page);
  expect(page.url()).toMatch(/\?cadastro=matricula&responsavel=mantido$/);
  expect(await enrolled(academy, child)).toMatchObject({
    status: "experimental",
    guardians: [{ relationship: "grandparent", is_legal_guardian: false }],
  });
  await expect(receipt(page)).toContainText(
    "O responsável da ficha não mudou: confira em Responsáveis.",
  );
  const legal = receipt(page).getByText(
    "Responsável legal. Sem ele, o aluno continua Experimental.",
  );
  await expect(legal).toBeVisible();
  await expectTapTarget(legal.getByRole("link", { name: "Responsável legal" }));

  // Adulto com 10% e, de novo, com 20%.
  for (const percent of ["10", "10", "20"]) {
    await openForm(page, academy.slug);
    await fillStudent(page, `Raul Pires ${id}`, 30);
    await situation(page, "Já se matriculou").check();
    await page.getByLabel("Plano", { exact: true }).selectOption(plan);
    await page.getByLabel("Desconto", { exact: true }).selectOption("percent");
    await page.getByLabel("Percentual de desconto").fill(percent);
    await submitButton(page).click();
    const studentId = await recordOpened(page);
    expect((await enrolled(academy, studentId)).plans).toMatchObject([{ discount_value: 10 }]);
    await expect(receipt(page)).toContainText(`Plano: Mensal, ${formatBRL(13500)}`);
    const said = receipt(page).getByText("O plano da ficha não mudou: confira em Mensalidades.");
    await expect(said).toHaveCount(percent === "20" ? 1 : 0);
  }
  expect(await countStudents(academy)).toBe(2);
});

test("o aluno já entrou e falta o responsável: a tela diz, e só o responsável se corrige", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Irmão Lopes ${id}`, 12);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Mãe Lopes ${id}`, id);
  await submitButton(page).click();
  await recordOpened(page);

  const student = `Theo Lopes ${id}`;
  await openForm(page, academy.slug);
  await fillStudent(page, student, 9);
  await situation(page, "Veio experimentar").check();
  await submitButton(page).click();
  const studentId = await recordOpened(page);

  // O pai com o e-mail da mãe do irmão.
  await openForm(page, academy.slug);
  await fillStudent(page, student, 9);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Pai Lopes ${id}`, id);
  await submitButton(page).click();
  await expect(formAlert(page)).toHaveText(
    "O aluno já está cadastrado. Falta o responsável: confira abaixo.",
  );
  const name = page.getByLabel("Nome completo", { exact: true });
  for (const field of [
    name,
    page.getByLabel("Data de nascimento"),
    page.getByLabel("Data de matrícula"),
    page.getByLabel("Telefone do aluno (opcional)"),
    page.getByLabel("Faixa declarada"),
  ])
    await expect(field).toBeDisabled();
  await expect(name).toHaveValue(student);
  const email = page.getByLabel("E-mail do responsável");
  await expect(email).toBeEnabled();

  // Uma recusa na própria tela, no meio, não solta o nome.
  await email.fill("errado");
  await submitButton(page).click();
  await expect(email).toBeFocused();
  await expect(name).toBeDisabled();
  await email.fill(`pai.${id}@exemplo.test`);
  await submitButton(page).click();
  expect(await recordOpened(page)).toBe(studentId);
  expect(await countStudents(academy)).toBe(2);
  expect(await enrolled(academy, studentId)).toMatchObject({
    status: "active",
    guardians: [{ is_legal_guardian: true }],
  });
  await expect(receipt(page)).toContainText(`Pai Lopes ${id}`);
});

test("com o envio no ar, os campos, o botão e o Cancelar param", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Otto Vaz ${id}`, 30);
  await situation(page, "Já se matriculou").check();
  const answer = await holdActions(page);
  await submitButton(page).click();
  await expect(page.getByRole("button", { name: "Cadastrando…" })).toBeDisabled();
  await expect(page.getByLabel("Nome completo")).toBeDisabled();
  await expect(situation(page, "Veio experimentar")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  await answer();
  await recordOpened(page);
  expect(await countStudents(academy)).toBe(1);
});

test("a mãe do irmão que já treina: uma ficha só, e o e-mail dela digitado para o pai avisa", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const guardians = async () =>
    ok(
      await academy.owner.from("guardians").select("full_name").eq("academy_id", academy.academyId),
    );
  const mother = `Iara Melo ${id}`;
  await openForm(page, academy.slug);
  // Sem ninguém cadastrado, não há o que escolher.
  await fillStudent(page, `Irmão Um ${id}`, 12);
  await situation(page, "Já se matriculou").check();
  await expect(page.getByRole("radio", { name: "Já cadastrado" })).toHaveCount(0);
  await fillMother(page, mother, id);
  await submitButton(page).click();
  await recordOpened(page);

  await openForm(page, academy.slug);
  await fillStudent(page, `Irmão Dois ${id}`, 8);
  await situation(page, "Já se matriculou").check();
  await page.getByRole("radio", { name: "Já cadastrado" }).check();
  const list = page.getByLabel("Responsável", { exact: true });
  await expect(list.locator("option")).toHaveText([
    "Escolha o responsável",
    `${mother}, (20) 98888-7777`,
  ]);
  // O e-mail de quem já tem ficha não vai para o navegador.
  expect(await page.content()).not.toContain(`mae.${id}@exemplo.test`);
  await list.selectOption({ index: 1 });
  await page.getByLabel("Parentesco").selectOption("mother");
  await page.getByLabel(/É responsável legal pelo aluno/).check();
  await submitButton(page).click();
  const second = await recordOpened(page);
  expect(await enrolled(academy, second)).toMatchObject({
    status: "active",
    guardians: [{ relationship: "mother", is_legal_guardian: true }],
  });
  expect(await guardians()).toEqual([{ full_name: mother }]);

  // O pai com o e-mail da mãe: nada entra sem conferir.
  await openForm(page, academy.slug);
  await fillStudent(page, `Primo ${id}`, 7);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Hugo Melo ${id}`, id);
  await submitButton(page).click();
  await expect(formAlert(page)).toContainText("O responsável já tem ficha na academia.");
  await expect(page.getByText(new RegExp(`já é de ${mother}`))).toBeVisible();
  expect(await countStudents(academy)).toBe(2);
  // A recusa solta os campos: o e-mail dele resolve.
  await page.getByLabel("E-mail do responsável").fill(`pai.${id}@exemplo.test`);
  await submitButton(page).click();
  await recordOpened(page);
  expect(await guardians()).toHaveLength(2);
});

test("administrador não vê Plano; professor não vê Responsável nem Plano", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Infantil");
  const plan = await addPlan(academy, "Plano Sigiloso", 15000);
  const instructor = await addMember(academy, "instructor");

  await loginAs(page, academy.adminEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Ivo Paz ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await expect(page.getByLabel("Plano", { exact: true })).toHaveCount(0);
  expect(await page.content()).not.toContain("Plano Sigiloso");
  await fillMother(page, `Cora Paz ${id}`, id);
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  await expect(page.getByLabel("A partir de")).toBeVisible();
  await submitButton(page).click();
  await recordOpened(page);
  await expect(receipt(page)).toContainText("Mensalidade: é com o dono ou o financeiro.");
  await expect(receipt(page)).not.toContainText("Não falta nada.");

  await loginAs(page, instructor, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Gil Rocha ${id}`, 9);
  await expect(
    page.getByText("Menor de 18 anos. Quem cadastra o responsável é o dono ou um administrador."),
  ).toBeVisible();
  await situation(page, "Já se matriculou").check();
  const refusal = page.getByText(
    "Criança só fica Ativa com o responsável legal, e quem cadastra é o dono ou um administrador. Escolha “Veio experimentar”: a ficha diz quem completa.",
  );
  await expect(refusal).toBeVisible();
  await expect(page.getByLabel("Nome completo do responsável")).toHaveCount(0);
  await submitButton(page).click();
  await expect(situation(page, "Já se matriculou")).toBeFocused();
  expect(await countStudents(academy)).toBe(1);

  await situation(page, "Veio experimentar").check();
  await expect(refusal).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  await expect(page.getByText("Vale a partir de hoje.")).toBeVisible();
  await expect(page.getByLabel("A partir de")).toHaveCount(0);
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  expect((await enrolled(academy, studentId)).status).toBe("experimental");
  const notice = experimental(page);
  await expect(notice).toContainText(
    "Já se matriculou? Avise o dono ou um administrador, que vincula o responsável legal.",
  );
  await expect(notice).toContainText("Mensalidade: é com o dono ou o financeiro.");
  // Com o plano ligado pelo dono, o professor lê a mesma ficha: nem dinheiro, nem se há plano.
  const without = await page.getByRole("main").innerText();
  ok(
    await academy.owner.rpc("subscribe_student", {
      p_student_id: studentId,
      p_plan_id: plan,
      p_starts_on: todayInAcademy(),
      p_discount_kind: "none",
      p_discount_value: null as unknown as number,
      p_due_day: null as unknown as number,
      p_notes: null as unknown as string,
    }),
  );
  await page.reload();
  await expect(notice).toBeVisible();
  expect(await page.getByRole("main").innerText()).toBe(without);
  expect(await page.content()).not.toMatch(/Plano Sigiloso|R\$|withoutPlan|firstDue/);
});

test("Virou aluno: criança com turma e plano, uma vez só; adulto com nascimento de menor", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Infantil");
  const plan = await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);

  const lead = await addLead(academy, { name: `Mara Dias ${id}`, child: "Enzo" });
  await openForm(page, academy.slug, `leads/${lead}/convert`);
  await expect(page.getByLabel("Nome completo do responsável")).toHaveValue(`Mara Dias ${id}`);
  await expect(page.getByLabel(/É o responsável legal/)).toBeChecked();
  await expect(page.getByRole("radio", { name: "Já cadastrado" })).toHaveCount(0);
  await fillStudent(page, `Enzo Dias ${id}`, 8);
  await situation(page, "Já se matriculou").check();
  await page.getByLabel("Parentesco").selectOption("mother");
  await page.getByRole("checkbox", { name: "Infantil" }).check();
  await page.getByLabel("Plano", { exact: true }).selectOption(plan);
  // A resposta se perde depois de gravar, e o segundo toque continua no mesmo aluno.
  let first = true;
  await page.route("**/convert", async (route) => {
    if (!first || !route.request().headers()["next-action"]) return route.fallback();
    first = false;
    await route.fetch({ maxRedirects: 0 });
    await route.abort();
  });
  await submitButton(page).click();
  await expect(formAlert(page)).toContainText("Não recebemos a resposta do servidor.");
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  await expect(receipt(page)).toContainText("Não falta nada.");
  expect(await enrolled(academy, studentId)).toMatchObject({
    status: "active",
    guardians: [{ relationship: "mother", is_legal_guardian: true }],
    plans: [{ discount_kind: "none" }],
  });
  expect(await countStudents(academy)).toBe(1);
  const converted = await academy.owner.from("leads").select("*").eq("id", lead).single();
  expect(converted.data).toMatchObject({ stage: "converted", converted_student_id: studentId });

  // Pediu para si, e é menor: abre o bloco de Novo aluno.
  const teen = await addLead(academy, { name: `Igor Sales ${id}` });
  await openForm(page, academy.slug, `leads/${teen}/convert`);
  await expect(page.getByLabel("Nome completo do responsável")).toHaveCount(0);
  await page.getByLabel("Data de nascimento").fill(birthDateYearsAgo(16));
  await page.getByLabel(/Confirmo que o aluno/).check();
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Elis Sales ${id}`, id);
  await submitButton(page).click();
  const teenId = await recordOpened(page);
  expect(await enrolled(academy, teenId)).toMatchObject({
    status: "active",
    guardians: [{ relationship: "mother", is_legal_guardian: true }],
  });
});

test("academia suspensa, antes e com a tela aberta: nada é gravado, e nenhuma frase manda usar botão", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Rita Nobre ${id}`, 30);
  await situation(page, "Veio experimentar").check();
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  const lead = await addLead(academy, { name: `Noel Braga ${id}` });

  await openForm(page, academy.slug);
  await fillStudent(page, `Outro ${id}`, 30);
  await situation(page, "Já se matriculou").check();
  try {
    await suspendAcademy(academy.academyId);
    await submitButton(page).click();
    await expect(formAlert(page)).toContainText("A academia está suspensa");
    expect(await countStudents(academy)).toBe(1);

    for (const path of ["students/new", `leads/${lead}/convert`]) {
      await page.goto(`/app/${academy.slug}/${path}`);
      await expect(page.locator("main [data-read-only-notice]")).toBeVisible();
      await expect(submitButton(page)).toHaveCount(0);
    }
    await page.goto(`/app/${academy.slug}/students/${studentId}?cadastro=matricula&plano=1`);
    await expect(receipt(page)).toContainText("O plano escolhido não entrou.");
    await expect(receipt(page).getByRole("link")).toHaveCount(0);
    await expect(receipt(page)).not.toContainText("mude para Ativo");
    await page.goto(`/app/${academy.slug}/students/${studentId}`);
    await expect(experimental(page)).toHaveText("Está como Experimental.");
  } finally {
    await reactivateIfSuspended(academy.academyId);
  }
});

test("cabe em 320 px, com alvos de 44 px", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Turma das crianças de seis a onze anos que treinam cedo");
  await addPlan(academy, "Plano família com três treinos por semana", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.setViewportSize({ width: 320, height: 700 });
  await openForm(page, academy.slug);
  await fillStudent(page, `Maximiliano Albuquerque de Vasconcelos ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, `Wilhelmina Albuquerque de Vasconcelos ${id}`, id);
  await page.getByRole("checkbox", { name: /^Turma das crianças/ }).check();
  await page.getByLabel("Plano", { exact: true }).selectOption({ index: 1 });
  // "R$" e o número na mesma linha.
  const lineCount = (text: Element) => new Set([...text.getClientRects()].map((r) => r.top)).size;
  expect(await page.getByText(formatBRL(15000), { exact: true }).evaluate(lineCount)).toBe(1);
  await expectNoHorizontalScroll(page);
  const widths: number[] = [];
  for (const label of ["Já se matriculou", "Veio experimentar"] as const) {
    await expectTapTarget(situation(page, label));
    widths.push(
      await situation(page, label).evaluate(
        (radio) => radio.nextElementSibling!.getBoundingClientRect().width,
      ),
    );
  }
  expect(widths[0]).toBe(widths[1]);
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  await expect(receipt(page)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectTapTarget(receipt(page).getByRole("link", { name: "Gerar mensalidades" }));
  await expectTapTarget(receipt(page).getByRole("link", { name: "Cadastrar outro aluno" }));

  const back = await academy.owner.rpc("change_student_status", {
    p_student_id: studentId,
    p_to: "experimental",
    p_reason: "Teste",
  });
  expect(back.error, back.error?.message).toBeNull();
  await page.goto(`/app/${academy.slug}/students/${studentId}`);
  await expect(experimental(page)).toContainText(
    "Está como Experimental, mas tem plano: a mensalidade sai.",
  );
  for (const link of await experimental(page).getByRole("link").all()) await expectTapTarget(link);
  await expectNoHorizontalScroll(page);
});

test("veio experimentar e se matriculou depois: a ficha diz o que falta até ninguém ficar fora", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const classId = await addClass(academy, "Adultos");
  const plan = await addPlan(academy, "Mensal", 15000);
  const [instructor, financial] = [
    await addMember(academy, "instructor"),
    await addMember(academy, "financial"),
  ];
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  await fillStudent(page, `Bruno Costa ${id}`, 32);
  await situation(page, "Veio experimentar").check();
  await submitButton(page).click();
  const studentId = await recordOpened(page);
  await expect(experimental(page)).toContainText("Já se matriculou? Falta:");
  await expect(experimental(page).getByRole("listitem")).toHaveText([
    "Mude o status para Ativo",
    "Matricule em uma turma",
    "Ligue um plano",
  ]);
  await experimental(page).getByRole("link", { name: "Mude o status para Ativo" }).click();
  const status = card(page, "Status");
  await status.getByLabel("Novo status").selectOption("active");
  await status.getByRole("button", { name: "Mudar status" }).click();

  // No dia, quem diz é o cartão do cadastro. Depois, o do Ativo.
  const lines = [
    "Turma. Sem ela, ele não aparece na chamada.",
    "Plano. Sem ele, a mensalidade não sai.",
  ];
  await expect(experimental(page)).toHaveCount(0);
  for (const line of lines) await expect(receipt(page).getByText(line)).toBeVisible();
  await expect(missing(page)).toHaveCount(0);
  const file = `/app/${academy.slug}/students/${studentId}`;

  await loginAs(page, financial, PASSWORD);
  await page.goto(file);
  await expect(missing(page).getByRole("listitem")).toHaveText([
    `${lines[0]} Avise o dono, um administrador ou o professor.`,
    lines[1]!,
  ]);
  await loginAs(page, academy.adminEmail, PASSWORD);
  await page.goto(file);
  await expect(missing(page).getByRole("listitem")).toHaveText([
    lines[0]!,
    `${lines[1]} É com o dono ou o financeiro.`,
  ]);

  // O professor resolve a turma e, sem plano, não lê mais nada.
  await loginAs(page, instructor, PASSWORD);
  await page.goto(file);
  await expect(missing(page).getByRole("listitem")).toHaveText([lines[0]!]);
  await expectTapTarget(missing(page).getByRole("link", { name: "Turma" }));
  await missing(page).getByRole("link", { name: "Turma" }).click();
  const classes = card(page, "Turmas");
  await waitForHydration(classes.getByLabel("Matricular em turma"));
  await classes.getByLabel("Matricular em turma").selectOption(classId);
  await classes.getByRole("button", { name: "Matricular", exact: true }).click();
  await expect(missing(page)).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("mensalidade não sai");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(file);
  await expect(missing(page).getByRole("listitem")).toHaveText([lines[1]!]);
  await missing(page).getByRole("link", { name: "Plano" }).click();
  const finance = card(page, "Mensalidades");
  await waitForHydration(finance.getByRole("button", { name: "Ligar a um plano" }));
  await finance.getByRole("button", { name: "Ligar a um plano" }).click();
  await finance.getByLabel("Plano", { exact: true }).selectOption(plan);
  await finance.getByLabel("Desconto", { exact: true }).selectOption("scholarship");
  await finance.getByRole("button", { name: "Ligar ao plano" }).click();
  // Bolsa conta como plano.
  await expect(missing(page)).toHaveCount(0);
});

test("o nome corrigido avisa que a ficha já existe, em Novo aluno e em Virou aluno; o gêmeo entra", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const mother = `Ana Alves ${id}`;
  await openForm(page, academy.slug);
  await fillStudent(page, `Teo Alves ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await fillMother(page, mother, id);
  await submitButton(page).click();
  await recordOpened(page);

  const said = page.getByText(
    `Já existe Teo Alves ${id}, com o mesmo nascimento e a mesma pessoa como responsável. Se forem gêmeos, confirme.`,
  );
  // A mãe escolhida na lista.
  await openForm(page, academy.slug);
  await fillStudent(page, `Theo Alves ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await page.getByRole("radio", { name: "Já cadastrado" }).check();
  await page.getByLabel("Responsável", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Parentesco").selectOption("mother");
  await page.getByLabel(/É responsável legal pelo aluno/).check();
  await submitButton(page).click();
  await expect(said).toBeVisible();
  expect(await countStudents(academy)).toBe(1);

  // O interessado, só com o telefone dela.
  const lead = await addLead(academy, { name: mother, child: "Theo" });
  await openForm(page, academy.slug, `leads/${lead}/convert`);
  await fillStudent(page, `Theo Alves ${id}`, 9);
  await situation(page, "Já se matriculou").check();
  await page.getByLabel("Telefone do responsável").fill("20988887777");
  await page.getByLabel("Parentesco").selectOption("mother");
  await submitButton(page).click();
  await expect(said).toBeVisible();
  expect(await countStudents(academy)).toBe(1);
  await page.getByLabel("Já conferi, pode cadastrar").check();
  await submitButton(page).click();
  await recordOpened(page);
  expect(await countStudents(academy)).toBe(2);
});

test("sair com algo digitado pergunta antes; intocado ou depois de cadastrar, não", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Infantil");
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const asked: string[] = [];
  let leave = false;
  page.on("dialog", async (dialog) => {
    asked.push(dialog.type() === "confirm" ? dialog.message() : dialog.type());
    await (leave ? dialog.accept() : dialog.dismiss());
  });
  const QUESTION = "O cadastro ainda não terminou. Sair e perder o que foi digitado?";
  const cancel = page.getByRole("link", { name: "Cancelar" });
  const lead = await addLead(academy, { name: `Marta Reis ${id}`, child: "Enzo" });

  for (const [path, back] of [
    ["students/new", /\/students$/],
    [`leads/${lead}/convert`, new RegExp(`/leads/${lead}$`)],
  ] as const) {
    asked.length = 0;
    leave = false;
    await openForm(page, academy.slug, path);
    await cancel.click();
    await expect(page).toHaveURL(back);
    expect(asked).toEqual([]);

    // Só uma turma marcada já conta, e desmarcar volta ao intocado.
    await openForm(page, academy.slug, path);
    const kids = page.getByRole("checkbox", { name: "Infantil" });
    await kids.check();
    await cancel.click();
    await expect.poll(() => asked).toEqual([QUESTION]);
    await expect(kids).toBeChecked();
    await kids.uncheck();
    await page.getByLabel("Nome completo", { exact: true }).fill(`Rita ${id}`);
    await cancel.click();
    await expect.poll(() => asked).toEqual([QUESTION, QUESTION]);
    await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(`Rita ${id}`);
    leave = true;
    await cancel.click();
    await expect(page).toHaveURL(back);
  }

  // Cadastrado, nem os links nem recarregar perguntam.
  await openForm(page, academy.slug);
  await fillStudent(page, `Rita Lemos ${id}`, 30);
  await situation(page, "Já se matriculou").check();
  asked.length = 0;
  await submitButton(page).click();
  await recordOpened(page);
  await page.reload();
  await receipt(page).getByRole("link", { name: "Cadastrar outro aluno" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Novo aluno" })).toBeVisible();
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue("");
  expect(asked).toEqual([]);
});

test("Virou aluno mostra a turma pedida, sem marcar; arquivada, não mostra", async ({ page }) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const classId = await addClass(academy, "Infantil");
  await addClass(academy, "Juvenil");
  const lead = await addLead(academy, { name: `Marta Reis ${id}`, child: "Enzo", classId });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug, `leads/${lead}/convert`);
  await expect(page.getByText("Pediu: Infantil", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Infantil" })).not.toBeChecked();
  const archived = await academy.owner.rpc("set_class_archived", {
    p_class_id: classId,
    p_archived: true,
  });
  expect(archived.error, archived.error?.message).toBeNull();
  await openForm(page, academy.slug, `leads/${lead}/convert`);
  await expect(page.getByRole("checkbox", { name: "Juvenil" })).toBeVisible();
  await expect(page.getByText(/^Pediu:/)).toHaveCount(0);
});

test("a turma errada e o plano errado, tirados no mesmo dia: faltam, e não “não entraram”", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  await addClass(academy, "Adultos");
  const plan = await addPlan(academy, "Mensal", 15000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await openForm(page, academy.slug);
  const name = `Yara Dutra ${id}`;
  await fillStudent(page, name, 28);
  await situation(page, "Já se matriculou").check();
  await page.getByRole("checkbox", { name: "Adultos" }).check();
  await page.getByLabel("Plano", { exact: true }).selectOption(plan);
  await submitButton(page).click();
  await recordOpened(page);
  await expect(receipt(page)).toContainText("Não falta nada.");

  const classes = card(page, "Turmas");
  await classes.getByRole("button", { name: "Remover da turma Adultos" }).click();
  await expect(classes).toContainText(
    `${name} sai da turma depois de hoje e ainda aparece na chamada de hoje.`,
  );
  await classes.getByRole("button", { name: "Confirmar remoção" }).click();
  await expect(
    receipt(page).getByText("Turma. Sem ela, ele não aparece na chamada."),
  ).toBeVisible();
  const finance = card(page, "Mensalidades");
  await finance.getByRole("button", { name: "Anular ligação" }).click();
  await finance.getByLabel("Motivo da anulação").fill("Desconto errado");
  await finance.getByRole("button", { name: "Confirmar anulação" }).click();
  await expect(receipt(page).getByText("Plano. Sem ele, a mensalidade não sai.")).toBeVisible();
  await expect(receipt(page)).not.toContainText(/não entr/i);
});

test("sem resposta por 30 segundos, em Novo aluno e em Virou aluno: a tela diz por que os campos pararam, e o Cancelar sai", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const lead = await addLead(academy, { name: `Marta Reis ${id}` });
  await page.clock.install();
  await loginAs(page, academy.ownerEmail, PASSWORD);
  page.on("dialog", (dialog) => dialog.accept());
  for (const [path, back] of [
    ["students/new", /\/students$/],
    [`leads/${lead}/convert`, new RegExp(`/leads/${lead}$`)],
  ] as const) {
    await openForm(page, academy.slug, path);
    await fillStudent(page, `Preso Lima ${id}`, 30);
    await situation(page, "Já se matriculou").check();
    // O envio fica no ar, sem erro e sem resposta, como no Wi-Fi sem internet.
    await page.route(`**/${path}`, (route) =>
      route.request().headers()["next-action"] ? undefined : route.fallback(),
    );
    await submitButton(page).click();
    await expect(page.getByRole("button", { name: "Cadastrando…" })).toBeVisible();
    await page.clock.fastForward(31_000);
    await expect(formAlert(page)).toHaveText(
      "Não recebemos a resposta do servidor. Para não cadastrar duas vezes, os campos ficam parados. Confira a conexão e toque em Cadastrar aluno de novo: se ele já entrou, abrimos a ficha. O que precisar mudar, mude nela.",
    );
    await expect(formAlert(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("Nome completo", { exact: true })).toBeDisabled();
    await page.getByRole("link", { name: "Cancelar" }).click();
    await expect(page).toHaveURL(back);
  }
  expect(await countStudents(academy)).toBe(0);
});
