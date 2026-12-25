import type { Locator } from "@playwright/test";

import { addMonths, competenceOf, formatCompetence } from "@/lib/finance/domain";

import { expect, test } from "./fixtures";
import {
  addDaysIso,
  card,
  PASSWORD,
  rollCount,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  weekdayOfIso,
} from "./helpers";
import { attendanceUrl, createRollAcademy, gridClass, openRoll } from "./missed-rolls-helpers";
import { createPilotAcademy, importRow, importUrl, uploadSpreadsheet } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 10d — o primeiro dia inteiro, do jeito que o piloto vai fazer: uma planilha com turma,
// plano, vencimento e datas de faixa → prévia → gravar → conferir as faixas em lista → gerar as
// mensalidades do mês seguinte. Conta os toques: antes da 10d eram 2 toques e 12 teclas por aluno na
// turma, 7 toques por aluno no plano e a faixa um a um (ensaio de 22/12/2026,
// docs/sprints/PRE_PILOT_REVIEW.md). Academia descartável por teste, dados sintéticos.
//
// Sprint 16 — quem só treina em alguns dias entra numa turma para cada grupo de dias (D-S16-1).

const none = null as unknown as string;
const noNumber = null as unknown as number;
const br = (iso: string) => iso.split("-").reverse().join("/");
const digits = (text: string | null) => Number(/\d+/.exec(text ?? "")?.[0]);

/** Academia nova com o dono faixa preta (aprova), duas turmas e dois planos. */
async function academyReadyToImport(id: string) {
  const academy = await createPilotAcademy(id);
  const owner = await supabaseAs(academy.ownerEmail, PASSWORD);
  const { data: membership } = await owner
    .from("academy_memberships")
    .select("id")
    .eq("academy_id", academy.academyId)
    .eq("role", "owner")
    .single();
  const instructor = await owner.rpc("save_instructor", {
    p_academy_id: academy.academyId,
    p_instructor_id: none,
    p_full_name: `Mestre Lote ${id}`,
    p_belt: "black",
    p_degree: 3,
    p_membership_id: membership!.id,
    p_active: true,
  });
  expect(instructor.error, instructor.error?.message).toBeNull();
  const saveClass = async (name: string) => {
    const saved = await owner.rpc("save_class", {
      p_academy_id: academy.academyId,
      p_class_id: none,
      p_name: name,
      p_audience: "all",
      p_min_age: noNumber,
      p_max_age: noNumber,
      p_default_instructor_id: none,
      p_capacity: noNumber,
      p_schedules: [
        {
          weekday: weekdayOfIso(addDaysIso(todayInAcademy(), 1)),
          starts_at: "19:00",
          duration_minutes: 60,
        },
      ],
    });
    expect(saved.error, saved.error?.message).toBeNull();
    return saved.data as string;
  };
  const savePlan = async (name: string, cents: number) => {
    const saved = await owner.rpc("save_membership_plan", {
      p_academy_id: academy.academyId,
      p_plan_id: none,
      p_name: name,
      p_amount_cents: cents,
      p_description: none,
    });
    expect(saved.error, saved.error?.message).toBeNull();
    return saved.data as string;
  };
  return {
    ...academy,
    owner,
    classes: { night: await saveClass("Adulto Noite"), kids: await saveClass("Kids Tarde") },
    plans: {
      monthly: await savePlan("Adulto mensal", 18000),
      kids: await savePlan("Kids mensal", 14000),
    },
  };
}

const HEADER =
  "Nome completo;Data de nascimento;Situação;Faixa;Grau;Turma;Plano;Vencimento;Na faixa desde;Último grau em;Nome do responsável;Parentesco;Telefone do responsável";

/**
 * Seis alunos como vêm da planilha de verdade: turma escrita de outro jeito, plano pelo valor, aluno
 * trancado, criança com a mãe, e um nome de turma que o BeltFlow não conhece.
 */
function firstDaySheet(id: string) {
  const month = competenceOf(todayInAcademy());
  const ago = (months: number) => br(addMonths(month, -months));
  const year = Number(month.slice(0, 4));
  const name = (first: string) => `Aa Lote ${first} ${id}`;
  const rows = [
    [
      name("Ana"),
      "10/05/1990",
      "Ativo",
      "Azul",
      "1",
      "Adulto Noite",
      "Adulto mensal",
      "10",
      ago(18),
      ago(6),
      "",
      "",
      "",
    ],
    [
      name("Bia"),
      "11/06/1991",
      "Ativo",
      "Roxa",
      "0",
      "adulto  noite",
      "ADULTO MENSAL",
      "",
      ago(30),
      "",
      "",
      "",
      "",
    ],
    [
      name("Caio"),
      "12/07/1992",
      "Ativo",
      "Branca",
      "0",
      "Adulto Noite",
      "Adulto mensal",
      "5",
      ago(8),
      "",
      "",
      "",
      "",
    ],
    [
      name("Davi"),
      "13/08/1993",
      "Trancado",
      "Azul",
      "0",
      "Adulto Noite",
      "Adulto mensal",
      "",
      ago(20),
      "",
      "",
      "",
      "",
    ],
    [
      name("Eva"),
      `14/09/${year - 9}`,
      "Ativo",
      "Cinza",
      "0",
      "Kids Tarde",
      "140,00",
      "",
      ago(10),
      "",
      `Mãe Lote ${id}`,
      "Mãe",
      "(21) 99999-0001",
    ],
    [
      name("Gil"),
      "15/10/1994",
      "Ativo",
      "Azul",
      "2",
      "Competição",
      "Adulto mensal",
      "",
      ago(24),
      ago(3),
      "",
      "",
      "",
    ],
  ];
  const csv = "\uFEFF" + [HEADER, ...rows.map((row) => row.join(";"))].join("\r\n") + "\r\n";
  return { csv, name, total: rows.length };
}

test.describe("Sprint 10d — o primeiro dia inteiro pela planilha", () => {
  test("turma, plano e faixa de todo mundo em poucos toques, e a conta bate", async ({ page }) => {
    test.setTimeout(180_000);
    const id = uniqueSuffix();
    const academy = await academyReadyToImport(id);
    const sheet = firstDaySheet(id);
    const today = todayInAcademy();
    const next = addMonths(competenceOf(today), 1);
    const nextLabel = formatCompetence(next);
    let taps = 0;
    const tap = async (target: Locator) => {
      taps += 1;
      await target.click();
    };

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(page, sheet.csv);
    taps += 3; // escolher o arquivo, confirmar a ciência e enviar

    // Um nome por vez, e não um aluno por vez. Igual (ou só um plano com aquele valor) já vem escolhido.
    const links = page.locator("[data-import-links]");
    await expect(links).toBeVisible();
    const classOf = (sheetName: string) => links.getByLabel(new RegExp(`^${sheetName} \\(`));
    await expect(classOf("Adulto Noite")).toHaveValue(academy.classes.night);
    await expect(classOf("Kids Tarde")).toHaveValue(academy.classes.kids);
    await expect(classOf("Adulto mensal")).toHaveValue(academy.plans.monthly);
    await expect(classOf("140,00")).toHaveValue(academy.plans.kids);
    // O nome parecido ou desconhecido fica em branco: palpite errado põe o aluno na turma errada.
    await expect(classOf("Competição")).toHaveValue("");
    await expect(links.getByRole("radio", { name: /A partir do mês que vem/ })).toBeChecked();
    await links.getByRole("button", { name: "Conferir a planilha" }).click();
    await expect(classOf("Competição")).toHaveAttribute("aria-invalid", "true");
    taps += 1;
    await classOf("Competição").selectOption(academy.classes.night);
    await tap(links.getByRole("button", { name: "Conferir a planilha" }));

    // A prévia mostra o que cada linha vai gravar, e nada foi gravado ainda.
    const preview = card(page, "4. Conferir e importar");
    await expect(preview).toBeVisible();
    // A primeira linha de aluno é a 2 da planilha (a 1 é o cabeçalho).
    await expect(importRow(preview, 2)).toContainText("Adulto Noite");
    await expect(importRow(preview, 2)).toContainText("Adulto mensal, vence dia 10");
    await expect(importRow(preview, 6)).toContainText("Kids mensal");
    const studentsBefore = await academy.owner
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academy.academyId);
    expect(studentsBefore.count).toBe(0);
    await tap(preview.getByRole("button", { name: `Importar ${sheet.total} alunos` }));

    const result = page.getByRole("region", { name: "Resultado da importação" });
    await expect(result).toBeVisible({ timeout: 30_000 });
    const nextSteps = result.locator("[data-import-next-steps]");
    await expect(nextSteps.locator('[data-import-next-step="belts"]')).toContainText(
      `${sheet.total} alunos com faixa a confirmar`,
    );

    // As mesmas contas, no banco.
    const { data: students } = await academy.owner
      .from("students")
      .select("id, full_name, status")
      .eq("academy_id", academy.academyId);
    expect(students).toHaveLength(sheet.total);
    const idOf = (first: string) => students!.find((s) => s.full_name === sheet.name(first))!.id;
    expect(students!.find((s) => s.id === idOf("Davi"))!.status).toBe("on_leave");
    const { data: enrollments } = await academy.owner
      .from("class_enrollments")
      .select("student_id, class_id")
      .eq("academy_id", academy.academyId);
    expect(enrollments).toHaveLength(sheet.total);
    expect(enrollments!.filter((e) => e.class_id === academy.classes.kids)).toEqual([
      { student_id: idOf("Eva"), class_id: academy.classes.kids },
    ]);
    const { data: subscriptions } = await academy.owner
      .from("student_subscriptions")
      .select("student_id, plan_id, starts_on, due_day")
      .eq("academy_id", academy.academyId);
    // Quem está trancado entra na turma e fica sem plano (D-10d-7); os outros começam no mês que vem.
    expect(subscriptions).toHaveLength(sheet.total - 1);
    expect(new Set(subscriptions!.map((s) => s.starts_on))).toEqual(new Set([next]));
    const subscriptionOf = (first: string) =>
      subscriptions!.find((s) => s.student_id === idOf(first));
    expect(subscriptionOf("Davi")).toBeUndefined();
    expect(subscriptionOf("Ana")).toMatchObject({ plan_id: academy.plans.monthly, due_day: 10 });
    expect(subscriptionOf("Caio")).toMatchObject({ due_day: 5 });
    expect(subscriptionOf("Eva")).toMatchObject({ plan_id: academy.plans.kids });

    // Faixas em lista: as datas vêm da planilha, e quem marca é o mestre, um por um.
    await tap(nextSteps.getByRole("link", { name: "Conferir faixas" }));
    await expect(page.getByRole("heading", { name: "Conferir faixas", level: 1 })).toBeVisible();
    const main = page.getByRole("main");
    const row = (first: string) => page.locator(`li[data-student-id="${idOf(first)}"]`);
    await waitForHydration(row("Ana").getByRole("checkbox"));
    await expect(main.getByRole("checkbox", { checked: true })).toHaveCount(0);
    const month = competenceOf(today);
    await expect(row("Ana").getByLabel(/^Na faixa desde/)).toHaveValue(addMonths(month, -18));
    await expect(row("Ana").getByLabel(/^Último grau em/)).toHaveValue(addMonths(month, -6));
    for (const first of ["Ana", "Bia", "Caio", "Davi", "Eva", "Gil"])
      await tap(row(first).getByRole("checkbox"));
    await tap(page.getByRole("button", { name: "Confirmar marcados" }));
    const finalStep = page.getByRole("form", {
      name: `Você vai confirmar a faixa atual de ${sheet.total} alunos.`,
    });
    await expect(finalStep).toBeVisible();
    const confirm = finalStep.getByRole("button", { name: `Confirmar ${sheet.total} faixas` });
    await expect(confirm).toBeEnabled();
    await tap(confirm);
    await expect(
      main.getByRole("status").filter({ hasText: `${sheet.total} faixas confirmadas.` }),
    ).toBeVisible({ timeout: 20_000 });
    const { data: belts } = await academy.owner.rpc("student_belts", {
      p_academy_id: academy.academyId,
    });
    expect(belts).toHaveLength(sheet.total);
    expect(belts!.find((b) => b.student_id === idOf("Gil"))).toMatchObject({
      belt: "blue",
      degree: 2,
    });

    // O mês que vem: uma mensalidade por aluno com plano, com a soma certa.
    await page.goto(`/app/${academy.slug}/finance?month=${next.slice(0, 7)}`);
    const generateCard = page.getByRole("region", { name: `Gerar mensalidades de ${nextLabel}` });
    const previewLine = generateCard.getByText(/^\d+ mensalidades? ser(á|ão) gerada/);
    await expect(previewLine).toBeVisible();
    expect(digits(await previewLine.textContent())).toBe(sheet.total - 1);
    const trigger = generateCard.getByRole("button", {
      name: `Gerar mensalidades de ${nextLabel}`,
    });
    await waitForHydration(trigger);
    await tap(trigger);
    await tap(generateCard.getByRole("button", { name: "Confirmar geração" }));
    await expect(generateCard.getByRole("status")).toHaveText(
      `${sheet.total - 1} mensalidades geradas para ${nextLabel}.`,
    );
    const { data: invoices } = await academy.owner
      .from("invoices")
      .select("amount_cents, due_on")
      .eq("academy_id", academy.academyId)
      .eq("competence", next);
    expect(invoices).toHaveLength(sheet.total - 1);
    expect(invoices!.reduce((sum, i) => sum + i.amount_cents, 0)).toBe(4 * 18000 + 14000);
    expect(invoices!.map((i) => i.due_on).filter((due) => due < today)).toEqual([]);

    // Um toque por aluno (a marca da faixa, que é do mestre) e o resto é fixo, com 6 ou com 120 alunos.
    expect(taps - sheet.total, `${taps} toques para ${sheet.total} alunos`).toBeLessThanOrEqual(12);
  });

  test("o administrador importa sem os planos, e o dono completa com a mesma planilha", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const id = uniqueSuffix();
    const academy = await academyReadyToImport(id);
    const sheet = firstDaySheet(id);
    const count = async (table: "students" | "class_enrollments" | "student_subscriptions") =>
      (
        await academy.owner
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("academy_id", academy.academyId)
      ).count;

    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(importUrl(academy.slug));
    await uploadSpreadsheet(page, sheet.csv);
    const links = page.locator("[data-import-links]");
    await expect(links.locator("[data-import-plans-owner]")).toBeVisible();
    await expect(links.locator("[data-import-links-plans]")).toHaveCount(0);
    await links.getByLabel(/^Competição \(/).selectOption(academy.classes.night);
    await links.getByRole("button", { name: "Conferir a planilha" }).click();
    const preview = card(page, "4. Conferir e importar");
    await preview.getByRole("button", { name: `Importar ${sheet.total} alunos` }).click();
    await expect(page.getByRole("region", { name: "Resultado da importação" })).toBeVisible({
      timeout: 30_000,
    });
    expect(await count("students")).toBe(sheet.total);
    expect(await count("class_enrollments")).toBe(sheet.total);
    expect(await count("student_subscriptions")).toBe(0);

    // O dono, com a mesma planilha: ninguém é criado de novo, só o plano entra.
    const context = await browser.newContext();
    const owner = await context.newPage();
    try {
      await loginAs(owner, academy.ownerEmail, PASSWORD);
      await owner.goto(importUrl(academy.slug));
      await uploadSpreadsheet(owner, sheet.csv);
      const ownerLinks = owner.locator("[data-import-links]");
      await ownerLinks.getByLabel(/^Competição \(/).selectOption(academy.classes.night);
      await ownerLinks.getByRole("button", { name: "Conferir a planilha" }).click();
      const ownerPreview = card(owner, "4. Conferir e importar");
      await expect(importRow(ownerPreview, 2)).toContainText("Adulto mensal");
      await ownerPreview
        .getByRole("button", { name: `Completar ${sheet.total - 1} alunos` })
        .click();
      await expect(owner.getByRole("region", { name: "Resultado da importação" })).toBeVisible({
        timeout: 30_000,
      });
      expect(await count("students")).toBe(sheet.total);
      expect(await count("class_enrollments")).toBe(sheet.total);
      expect(await count("student_subscriptions")).toBe(sheet.total - 1);

      // Pela terceira vez não há nada a fazer.
      await owner.goto(importUrl(academy.slug));
      await uploadSpreadsheet(owner, sheet.csv);
      await ownerLinks.getByLabel(/^Competição \(/).selectOption(academy.classes.night);
      await ownerLinks.getByRole("button", { name: "Conferir a planilha" }).click();
      await expect(ownerPreview.locator("[data-import-nothing]")).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test("um nome da planilha em duas turmas: cada um só leva falta no dia dele", async ({ page }) => {
  test.setTimeout(180_000);
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const { owner, academyId, slug } = academy;
  // A aula de ontem é a da turma de segunda, quarta e sexta; a de hoje, a da de terça e quinta.
  const mainDays = await gridClass(academy, "Adulto noite (seg, qua e sex)", { 1: "07:00" });
  const otherDays = await gridClass(academy, "Adulto noite (ter e qui)", { 0: "07:00" });
  const everyDay = `Aa Todo Dia ${id}`;
  const twoDays = `Bb Terça E Quinta ${id}`;
  const csv = [
    "Nome completo;Data de nascimento;Data de matrícula;Turma",
    `${everyDay};10/05/1990;01/02/2024;Adulto noite`,
    `${twoDays};11/06/1991;01/02/2024;Adulto noite, ter e qui`,
  ].join("\r\n");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(importUrl(slug));
  await uploadSpreadsheet(page, csv);
  const links = page.locator("[data-import-links]");
  await links.getByLabel(/^Adulto noite \(/).selectOption(mainDays.id);
  await links
    .getByRole("button", { name: "Adicionar outra turma de Adulto noite", exact: true })
    .click();
  await links.getByLabel("Outra turma de Adulto noite", { exact: true }).selectOption(otherDays.id);
  await links.getByLabel(/^Adulto noite, ter e qui \(/).selectOption(otherDays.id);
  await links.getByRole("button", { name: "Conferir a planilha" }).click();
  const preview = card(page, "4. Conferir e importar");
  await expect(importRow(preview, 2)).toContainText(
    "Turmas: Adulto noite (seg, qua e sex) e Adulto noite (ter e qui)",
  );
  await expect(importRow(preview, 3)).toContainText("Turma: Adulto noite (ter e qui)");
  await preview.getByRole("button", { name: "Importar 2 alunos" }).click();
  await expect(page.getByRole("region", { name: "Resultado da importação" })).toBeVisible({
    timeout: 30_000,
  });
  // A matrícula vale a partir de hoje: para a aula de ontem contar, ela recua, só nesta academia.
  psql(
    `update public.class_enrollments set starts_on = starts_on - 1 where academy_id = '${academyId}'`,
  );

  const roll = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
  const closeRoll = async () => {
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
  };
  // Ontem não era dia dele: ele não está na chamada e não leva a falta de quem não foi.
  await page.goto(`${attendanceUrl(slug)}/${await openRoll(owner, mainDays, 1)}`);
  await expect(roll).toHaveCount(1);
  await expect(roll).toContainText(everyDay);
  await waitForHydration(page.getByRole("button", { name: "Fechar chamada" }));
  await closeRoll();
  await expect(rollCount(page, "Faltas")).toHaveText("1");
  // Hoje os dois estão na lista, e os dois vieram.
  await page.goto(`${attendanceUrl(slug)}/${await openRoll(owner, otherDays, 0)}`);
  await expect(roll).toHaveCount(2);
  const markAll = page.getByRole("button", { name: "Marcar todos presentes" });
  await waitForHydration(markAll);
  await markAll.click();
  await expect(roll.getByText("Salvo", { exact: true })).toHaveCount(2);
  await closeRoll();

  // Quem foi a todos os treinos dele tem 100%. Quem treina todo dia soma as duas turmas.
  const { data: students } = await owner
    .from("students")
    .select("id, full_name")
    .eq("academy_id", academyId);
  for (const [name, rate, absences] of [
    [twoDays, "100%", "0"],
    [everyDay, "50%", "1"],
  ] as const) {
    await page.goto(`/app/${slug}/students/${students!.find((s) => s.full_name === name)!.id}`);
    const attendance = card(page, "Frequência");
    await expect(attendance.getByText(rate, { exact: true })).toBeVisible();
    await expect(
      attendance.locator("dl > div").filter({ hasText: "Faltas" }).locator("dd"),
    ).toHaveText(absences);
  }
});
