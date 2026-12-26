import { expect, type Locator, type Page, test } from "./fixtures";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

import {
  addDaysIso,
  card,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNotFound,
  expectTapTarget,
  finishTestSessions,
  freeStartTimeVia,
  openFreshExtraSession,
  rollCount,
  sessionIdOf,
  signIn,
  signOut,
  slotCards,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  weekdayOfIso,
} from "./helpers";

// Sprint 03 contra a "Academia Demo" do seed sintético (npm run db:reset). Re-executável sem
// reset: as turmas criadas têm nome único e ficam arquivadas no fim (a grade delas não ocupa o
// card "Chamadas de hoje" das próximas execuções), as aulas de hoje são abertas ou continuadas
// (abrir é idempotente), e as aulas extras abertas pela API são canceladas no fim. A chamada no
// celular está em attendance-mobile.spec.ts.

/** Argumentos de open_session para uma aula extra (sem horário da grade). */
function extraSessionArgs(classId: string, date: string, time: string, minutes = 60) {
  return {
    p_class_id: classId,
    p_schedule_id: null as unknown as string,
    p_session_date: date,
    p_start_time: time,
    p_duration_minutes: minutes,
  };
}

/** Cancela uma aula aberta pelo teste (sem marcações): ela sai das "Chamadas em aberto". */
async function cancelTestSession(client: SupabaseClient<Database>, sessionId: string) {
  const { error } = await client.rpc("cancel_session", {
    p_session_id: sessionId,
    p_reason: "Aula de teste do E2E",
  });
  expect(error).toBeNull();
}

const WEEKDAY_LABELS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

/** "2026-12-18" → "18/12/2026". */
function formatDateBR(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

/** Abre a ficha do aluno do seed pela matrícula ("0001"). */
async function openStudent(page: Page, registration: string) {
  await page.goto(`${DEMO_BASE}/students?q=${registration}`);
  const result = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: `Matrícula ${registration}` });
  await expect(result).toHaveCount(1);
  await result.getByRole("link").first().click();
  await page.waitForURL(/\/students\/[0-9a-f-]{36}$/);
}

/** Número de uma contagem (<dt>rótulo</dt><dd>número</dd>) dentro de um trecho da página. */
function countIn(scope: Locator, label: string) {
  return scope
    .locator("dl > div")
    .filter({ has: scope.page().locator("dt", { hasText: new RegExp(`^${label}$`) }) })
    .locator("dd");
}

/** Nenhuma ação de chamada na tela (financeiro): nem abrir, nem continuar, nem ver a chamada. */
async function expectNoAttendanceActions(page: Page) {
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: /Abrir chamada|Abrir aula extra/ })).toHaveCount(0);
  await expect(main.getByRole("link", { name: /Continuar chamada|Ver chamada/ })).toHaveCount(0);
  await expect(main.locator('a[href*="/attendance/"]')).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Aula extra" })).toHaveCount(0);
}

test.describe.serial("Sprint 03 — turmas e matrículas", () => {
  const id = uniqueSuffix();
  const className = `Kids E2E ${id}`;
  const ageWarning = "Fora da faixa etária da turma (6 a 11 anos).";
  const today = todayInAcademy();
  // O primeiro horário cai hoje (a turma aparece na Chamada do dia); o segundo, dois dias depois.
  const todayWeekday = weekdayOfIso(today);
  const otherWeekday = (todayWeekday + 2) % 7;
  let classUrl = "";

  // A turma criada aqui fica arquivada no fim: a grade dela (hoje às 21:10 e daqui a dois dias às
  // 18:30) não pode ocupar o card "Chamadas de hoje" das próximas execuções sem reset (tests-T2).
  test.afterAll(async () => {
    const classId = classUrl.split("/").pop();
    if (!classId) return;
    const owner = await supabaseAs(DEMO.owner);
    const { error } = await owner.rpc("set_class_archived", {
      p_class_id: classId,
      p_archived: true,
    });
    expect(error).toBeNull();
  });

  test("dono cria turma com dois horários na grade e ela aparece na Chamada do dia", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/classes`);
    await page.getByRole("link", { name: "Nova turma" }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/classes/new$`));

    // Formulário com React Hook Form: só depois da hidratação o que é digitado fica no estado.
    const name = page.getByLabel("Nome da turma");
    await waitForHydration(name);
    await name.fill(className);
    await page.getByRole("radio", { name: "Kids", exact: true }).check();
    await page.getByLabel("Idade mínima (opcional)").fill("6");
    await page.getByLabel("Idade máxima (opcional)").fill("11");

    const first = page.getByRole("group", { name: "Horário 1", exact: true });
    await first.getByLabel("Dia", { exact: true }).selectOption(String(todayWeekday));
    await first.getByLabel("Início", { exact: true }).fill("21:10");
    await page.getByRole("button", { name: "Adicionar horário" }).click();
    const second = page.getByRole("group", { name: "Horário 2", exact: true });
    await second.getByLabel("Dia", { exact: true }).selectOption(String(otherWeekday));
    await second.getByLabel("Início", { exact: true }).fill("18:30");
    await second.getByLabel("Duração (min)", { exact: true }).fill("45");
    // O resumo da grade acompanha o que foi digitado (sinal de que o formulário tem os valores).
    await expect(page.getByText("Resumo:")).toBeVisible();

    await page.getByRole("button", { name: "Cadastrar turma" }).click();
    await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);
    classUrl = new URL(page.url()).pathname;

    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();
    await expect(page.getByText("Kids, 6 a 11 anos", { exact: true })).toBeVisible();
    const grid = card(page, "Grade").getByRole("listitem");
    await expect(grid).toHaveCount(2);
    await expect(grid.filter({ hasText: WEEKDAY_LABELS[todayWeekday] })).toContainText(
      "21:10–22:10 (60 min)",
    );
    await expect(grid.filter({ hasText: WEEKDAY_LABELS[otherWeekday] })).toContainText(
      "18:30–19:15 (45 min)",
    );
    await expect(card(page, "Alunos matriculados")).toContainText(
      "Nenhum aluno matriculado ainda.",
    );

    // A grade vira aula na tela Chamada: hoje é dia do primeiro horário.
    await page.goto(`${DEMO_BASE}/attendance`);
    const slot = slotCards(page, className);
    await expect(slot).toHaveCount(1);
    await expect(slot).toContainText("21:10–22:10");
    await expect(slot).toContainText("Não aberta");
    await expect(slot.getByRole("button", { name: /^Abrir chamada/ })).toBeVisible();
  });

  test("chamada vazia: Matricular alunos só aparece quando matricular enche a chamada", async ({
    page,
  }) => {
    // A turma acabou de ser criada e ainda não tem alunos (os próximos testes matriculam e removem
    // hoje, e quem sai hoje continua na chamada de hoje). Uma aula extra hoje e outra ontem.
    const owner = await supabaseAs(DEMO.owner);
    const classId = classUrl.split("/").pop()!;
    const yesterday = addDaysIso(today, -1);
    const [todaySession, pastSession] = await Promise.all([
      owner.rpc("open_session", extraSessionArgs(classId, today, "06:30", 30)),
      owner.rpc("open_session", extraSessionArgs(classId, yesterday, "06:30", 30)),
    ]);
    expect(todaySession.error).toBeNull();
    expect(pastSession.error).toBeNull();

    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    const enrollLink = page.getByRole("link", { name: "Matricular alunos na turma" });
    const emptyText = page.getByText("Nenhum aluno matriculado nesta turma na data da aula.");

    // Hoje: matricular agora já põe o aluno nesta chamada.
    await page.goto(`${DEMO_BASE}/attendance/${todaySession.data}`);
    await expect(emptyText).toBeVisible();
    await expect(enrollLink).toHaveAttribute("href", classUrl);
    // Fechar a chamada vazia: ninguém leva falta (e não "todos já têm marcação").
    const close = page.getByRole("button", { name: "Fechar chamada" });
    await waitForHydration(close);
    await close.click();
    await expect(page.getByText("Nenhum aluno na lista: ninguém leva falta.")).toBeVisible();
    await expect(page.getByText("Todos os alunos da lista já têm marcação.")).toHaveCount(0);
    await page.getByRole("button", { name: "Voltar", exact: true }).click();

    // Ontem: a matrícula vale a partir de hoje e nunca entra nesta chamada (pages-PAGES-01).
    await page.goto(`${DEMO_BASE}/attendance/${pastSession.data}`);
    await expect(emptyText).toBeVisible();
    await expect(
      page.getByText("Quem treinou sem matrícula entra como avulso, logo abaixo."),
    ).toBeVisible();
    await expect(enrollLink).toHaveCount(0);

    await cancelTestSession(owner, todaySession.data!);
    await cancelTestSession(owner, pastSession.data!);
    // Cancelada: também sem o link (aula cancelada não tem chamada).
    await page.goto(`${DEMO_BASE}/attendance/${todaySession.data}`);
    await expect(page.getByText(/^Aula cancelada: /)).toBeVisible();
    await expect(enrollLink).toHaveCount(0);
  });

  test("dono matricula aluno fora da faixa etária (só aviso) e depois o remove da turma", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(classUrl);

    const enroll = card(page, "Matricular aluno");
    const search = enroll.getByLabel("Buscar aluno");
    await waitForHydration(search);
    // O seed tem dois "Henrique Duarte": o 0001 é adulto (fora de 6 a 11 anos), o 0021 é criança.
    await search.fill("Henrique Duarte");
    const results = enroll.getByRole("listitem");
    const adult = results.filter({ hasText: "Matrícula 0001" });
    const kid = results.filter({ hasText: "Matrícula 0021" });
    await expect(adult).toContainText(ageWarning);
    await expect(kid).toBeVisible();
    await expect(kid).not.toContainText("Fora da faixa etária");

    // D-S3-6: fora da faixa é só aviso; a matrícula continua liberada.
    await adult.getByRole("button", { name: /^Matricular / }).click();
    await expect(enroll.getByRole("status")).toContainText("Aluno matriculado na turma.");
    const enrolled = card(page, "Alunos matriculados")
      .getByRole("listitem")
      .filter({ hasText: "Matrícula 0001" });
    await expect(enrolled).toContainText("Henrique Duarte");
    await expect(enrolled).toContainText(`desde ${formatDateBR(today)}`);
    await expect(enrolled).toContainText(ageWarning);
    await expect(
      card(page, "Alunos matriculados").getByText("1 aluno", { exact: true }),
    ).toBeVisible();

    // Busca pela matrícula (um resultado só): depois de matricular, a busca recomeça vazia, sem
    // "Nenhum aluno encontrado" logo abaixo de "Aluno matriculado na turma." (pages-PAGES-04).
    await search.fill("0021");
    await expect(kid).toBeVisible();
    await expect(results).toHaveCount(1);
    await kid.getByRole("button", { name: /^Matricular / }).click();
    await expect(
      card(page, "Alunos matriculados").getByText("2 alunos", { exact: true }),
    ).toBeVisible();
    await expect(enroll.getByRole("status")).toContainText("Aluno matriculado na turma.");
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(enroll.getByText(/Nenhum aluno encontrado/)).toHaveCount(0);
    await expect(results).toHaveCount(0);
    const kidEnrolled = card(page, "Alunos matriculados")
      .getByRole("listitem")
      .filter({ hasText: "Matrícula 0021" });
    await kidEnrolled.getByRole("button", { name: /^Remover da turma: / }).click();
    await kidEnrolled.getByRole("button", { name: "Confirmar remoção" }).click();
    await expect(
      card(page, "Alunos matriculados").getByText("1 aluno", { exact: true }),
    ).toBeVisible();

    // WCAG 2.5.3: o nome acessível começa pelo texto visível do botão.
    const remove = enrolled.getByRole("button", { name: /^Remover da turma: .*Henrique Duarte/ });
    await expect(remove).toHaveText("Remover da turma");
    await remove.click();
    // Confirmação pelo nome, sem "ele" ou "ela".
    await expect(enrolled).toContainText(
      /Henrique Duarte.* sai da turma depois de hoje e ainda aparece na chamada de hoje\./,
    );
    await enrolled.getByRole("button", { name: "Confirmar remoção" }).click();
    const list = card(page, "Alunos matriculados");
    await expect(list.getByRole("status")).toContainText(
      "Matrícula encerrada. O aluno sai da turma depois de hoje.",
    );
    await expect(list).toContainText("Nenhum aluno matriculado ainda.");
  });

  test("dono arquiva e desarquiva a turma; a aula já aberta continua na Chamada", async ({
    page,
  }) => {
    // Uma aula extra aberta hoje, antes de arquivar (a grade da turma tem hoje às 21:10).
    const owner = await supabaseAs(DEMO.owner);
    const classId = classUrl.split("/").pop()!;
    const extra = await owner.rpc("open_session", extraSessionArgs(classId, today, "06:00", 30));
    expect(extra.error).toBeNull();

    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(classUrl);

    await page.getByRole("button", { name: "Arquivar turma" }).click();
    await expect(
      page.getByText(
        "A turma sai da lista de turmas e os horários dela saem da Frequência. Aulas já abertas continuam na Frequência até serem fechadas. O histórico fica guardado e dá para desarquivar depois.",
      ),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirmar arquivamento" }).click();
    await expect(page.getByRole("button", { name: "Desarquivar turma" })).toBeVisible();
    await expect(
      page.getByText(
        "Turma arquivada. Os horários dela saem da Frequência e ela não recebe matrículas. Aulas já abertas continuam na Frequência até serem fechadas. O histórico continua aqui.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Editar turma" })).toHaveCount(0);
    await expect(card(page, "Matricular aluno")).toHaveCount(0);

    // Sai da lista principal e fica entre as arquivadas.
    await page.goto(`${DEMO_BASE}/classes`);
    await expect(page.getByRole("link", { name: className })).toHaveCount(0);
    await page.goto(`${DEMO_BASE}/classes?archived=1`);
    await expect(page.getByRole("link", { name: className })).toBeVisible();
    // Na Chamada do dia, o horário da grade (21:10) sai; a aula já aberta continua, com o selo
    // e a ação de continuar, como o aviso da turma diz (pages-PAGES-02).
    await page.goto(`${DEMO_BASE}/attendance`);
    const extraSlot = slotCards(page, className, "06:00–06:30");
    await expect(extraSlot).toHaveCount(1);
    await expect(extraSlot).toContainText("Turma arquivada");
    await expect(extraSlot.getByRole("link", { name: /^Continuar chamada/ })).toBeVisible();
    await expect(slotCards(page, className, "21:10–22:10")).toHaveCount(0);

    await page.goto(classUrl);
    await page.getByRole("button", { name: "Desarquivar turma" }).click();
    await expect(page.getByRole("button", { name: "Arquivar turma" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Turma desarquivada." })).toBeVisible();
    await expect(page.getByText(/^Turma arquivada\./)).toHaveCount(0);
    await page.goto(`${DEMO_BASE}/classes`);
    await expect(page.getByRole("link", { name: className })).toBeVisible();
    await cancelTestSession(owner, extra.data!);
  });

  test("professor matricula pela ficha do aluno, vê o aviso de faixa etária e remove", async ({
    page,
  }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await openStudent(page, "0001");

    const classes = card(page, "Turmas");
    const picker = classes.getByLabel("Matricular em turma");
    await waitForHydration(picker);
    await picker.selectOption({ label: className });
    await expect(classes.getByText(ageWarning)).toBeVisible();
    await classes.getByRole("button", { name: "Matricular", exact: true }).click();
    await expect(classes.getByRole("status")).toContainText("Aluno matriculado na turma.");

    const item = classes.getByRole("listitem").filter({ hasText: className });
    await expect(item).toContainText(`Na turma desde ${formatDateBR(today)}`);
    await item.getByRole("button", { name: `Remover da turma ${className}` }).click();
    await expect(item).toContainText(
      /Henrique Duarte.* sai da turma depois de hoje e ainda aparece na chamada de hoje\./,
    );
    await item.getByRole("button", { name: "Confirmar remoção" }).click();
    await expect(classes.getByRole("status")).toContainText(
      "Matrícula encerrada. O aluno sai da turma depois de hoje.",
    );
    await expect(classes.getByRole("listitem").filter({ hasText: className })).toHaveCount(0);

    // O histórico fica: as duas matrículas de hoje (do dono e do professor) seguem no banco,
    // encerradas hoje (o aluno ainda está na chamada de hoje).
    const classId = classUrl.split("/").pop();
    const studentId = new URL(page.url()).pathname.split("/").pop();
    const db = await supabaseAs(DEMO.instructor);
    const history = await db
      .from("class_enrollments")
      .select("starts_on, ends_on")
      .eq("class_id", classId!)
      .eq("student_id", studentId!);
    expect(history.error).toBeNull();
    expect(history.data).toEqual([
      { starts_on: today, ends_on: today },
      { starts_on: today, ends_on: today },
    ]);
  });
});

test.describe("Sprint 03 — permissões de turmas", () => {
  test("professor consulta e matricula, mas não cria nem edita turma (404)", async ({ page }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/classes`);
    await expect(page.getByRole("heading", { level: 1, name: "Turmas" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Nova turma" })).toHaveCount(0);

    await page.getByRole("link", { name: "Adulto — Fundamentos" }).click();
    await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);
    const classUrl = new URL(page.url()).pathname;
    await expect(
      page.getByRole("heading", { level: 1, name: "Adulto — Fundamentos" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Editar turma" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Arquivar turma" })).toHaveCount(0);
    // D-S3-2: o professor matricula e remove alunos da turma.
    await expect(card(page, "Matricular aluno")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Remover da turma: / }).first()).toBeVisible();

    for (const path of [`${DEMO_BASE}/classes/new`, `${classUrl}/edit`]) {
      await page.goto(path);
      await expectNotFound(page);
    }
  });

  test("financeiro consulta Chamada e Turmas sem ações, não abre a chamada e vê só o percentual", async ({
    page,
  }) => {
    // No banco: o financeiro lê as aulas, mas o RLS não devolve nenhuma presença (D-S3-10).
    const financial = await supabaseAs(DEMO.financial);
    const marks = await financial.from("attendance").select("session_id").limit(5);
    expect(marks.error).toBeNull();
    expect(marks.data).toEqual([]);
    const sessions = await financial
      .from("class_sessions")
      .select("id")
      .eq("status", "closed")
      .limit(1);
    expect(sessions.error).toBeNull();
    const sessionId = sessions.data?.[0]?.id;
    expect(sessionId, "o seed tem aulas fechadas").toBeTruthy();

    await signIn(page, DEMO.financial, DEMO_PASSWORD);
    await page.goto(DEMO_BASE);
    // O card mostra até 4 aulas, abertas e por vir primeiro: qual aparece depende da hora e das
    // aulas do dia. O que vale para o financeiro: aulas sem nenhuma ação (o 07:00 do Treino livre
    // é conferido na tela Chamada, abaixo).
    const todayCard = card(page, "Agenda de hoje");
    await expect(todayCard.getByRole("listitem").first()).toBeVisible();
    await expect(todayCard.getByRole("link", { name: /^Ver todas/ })).toBeVisible();
    await expect(todayCard.getByRole("button")).toHaveCount(0);
    await expect(todayCard.locator('a[href*="/attendance/"]')).toHaveCount(0);

    const nav = page.getByRole("navigation", { name: "Seções da academia" });
    await nav.getByRole("link", { name: "Frequência", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await expect(page.getByRole("heading", { level: 1, name: "Frequência" })).toBeVisible();
    await expect(page.getByText(/Só a equipe do tatame registra presença\.$/)).toBeVisible();
    await expect(slotCards(page, "Treino livre", "07:00–08:00")).toBeVisible();
    await expectNoAttendanceActions(page);
    // Ontem (aulas fechadas do seed): também sem "Ver chamada".
    await page.getByRole("link", { name: "Ontem", exact: true }).click();
    await expect(page).toHaveURL(/\/attendance\?date=\d{4}-\d{2}-\d{2}$/);
    await expect(slotCards(page, "Treino livre").first()).toBeVisible();
    await expectNoAttendanceActions(page);

    await nav.getByRole("link", { name: "Turmas", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Turmas" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Nova turma" })).toHaveCount(0);
    await page.getByRole("link", { name: "Treino livre" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Treino livre" })).toBeVisible();
    for (const name of ["Editar turma", "Mudar a grade", "Matricular aluno"]) {
      await expect(page.getByRole("link", { name })).toHaveCount(0);
    }
    await expect(page.getByRole("button", { name: "Arquivar turma" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Remover / })).toHaveCount(0);
    await expect(page.getByLabel("Buscar aluno")).toHaveCount(0);
    // "Últimas aulas" aparece, sem link para a chamada nem contagens.
    await expect(card(page, "Últimas aulas").getByRole("listitem").first()).toBeVisible();
    await expect(page.getByRole("main").locator('a[href*="/attendance/"]')).toHaveCount(0);
    await expect(card(page, "Últimas aulas")).not.toContainText("presentes");

    // A chamada de uma aula não existe para o financeiro. A página de não encontrado fica dentro
    // da academia: o menu continua e a volta é para o início dela (44 px).
    await page.goto(`${DEMO_BASE}/attendance/${sessionId}`);
    await expectNotFound(page);
    await expect(nav.getByRole("link", { name: "Frequência", exact: true })).toBeVisible();
    const home = page.getByRole("main").getByRole("link", { name: "Voltar ao início" });
    await expect(home).toHaveAttribute("href", DEMO_BASE);
    await expectTapTarget(home);

    // Ficha do aluno: só o percentual, sem contagens nem últimas aulas.
    await openStudent(page, "0001");
    // O que vai ao navegador: as turmas do aluno sim, o id da matrícula não (security-SEC-S3-R4).
    const payload = await (await page.request.get(page.url())).text();
    expect(payload).toContain("Treino livre");
    expect(payload).not.toContain("enrollmentId");
    const attendance = card(page, "Frequência");
    await expect(attendance.getByText(/^\d{1,3}%$/)).toBeVisible();
    await expect(attendance.getByText("nos últimos 30 dias", { exact: true })).toBeVisible();
    for (const label of ["Presenças", "Faltas", "Justificadas"]) {
      await expect(attendance.getByText(label, { exact: true })).toHaveCount(0);
    }
    await expect(attendance.getByRole("heading", { name: "Últimas aulas" })).toHaveCount(0);
    await expect(page.getByRole("main").locator('a[href*="/attendance/"]')).toHaveCount(0);
    // Turmas do aluno: só a lista, sem matricular nem remover.
    const classes = card(page, "Turmas");
    await expect(classes.getByRole("link", { name: /Treino livre/ })).toBeVisible();
    await expect(classes.getByLabel("Matricular em turma")).toHaveCount(0);
    await expect(classes.getByRole("button")).toHaveCount(0);
  });
});

test.describe("Sprint 03 — chamada e frequência", () => {
  // Aulas extras abertas pela tela: no fim do teste, saem das "Chamadas em aberto" (re-execução
  // sem reset; ux-E2E-AULAS-ABERTAS-ACUMULAM).
  const opened: string[] = [];
  test.afterEach(async () => {
    await finishTestSessions(opened);
  });
  test("professor abre a chamada de hoje do Treino livre pelo início; abrir de novo leva à mesma aula", async ({
    page,
  }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(DEMO_BASE);
    // O card do início leva à tela Chamada (qual aula aparece nele depende da hora e das aulas do
    // dia; o 07:00 do Treino livre é conferido na tela Chamada).
    const todayCard = card(page, "Agenda de hoje");
    await todayCard.getByRole("link", { name: /^Ver todas/ }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));

    // Na primeira execução do dia a aula ainda não existe ("Abrir chamada"); depois, continua.
    const slot = slotCards(page, "Treino livre", "07:00–08:00");
    await expect(slot).toHaveCount(1);
    await slot
      .getByRole("button", { name: /^Abrir chamada/ })
      .or(slot.getByRole("link", { name: /^(Continuar chamada|Ver chamada|Ver ou corrigir)/ }))
      .click();
    await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
    const rollUrl = page.url();
    await expect(page.getByRole("heading", { level: 1, name: "Treino livre" })).toBeVisible();
    await expect(page.getByText(/^Hoje, .+, 07:00–08:00$/)).toBeVisible();

    // Abrir de novo não cria outra aula: o card agora leva à mesma chamada.
    await page.goto(`${DEMO_BASE}/attendance`);
    await expect(slot).toHaveCount(1);
    await slot
      .getByRole("link", { name: /^(Continuar chamada|Ver chamada|Ver ou corrigir)/ })
      .click();
    await page.waitForURL(rollUrl);
  });

  test("registro único por aluno e aula, mesmo com gravações simultâneas", async () => {
    const today = todayInAcademy();
    const instructor = await supabaseAs(DEMO.instructor);

    const openClass = await instructor
      .from("classes")
      .select("id, class_schedules(id, weekday, active)")
      .eq("name", "Treino livre")
      .is("archived_at", null)
      .single();
    expect(openClass.error).toBeNull();
    const classId = openClass.data!.id;
    const schedule = openClass.data!.class_schedules.find(
      (s) => s.active && s.weekday === weekdayOfIso(today),
    );
    expect(schedule, "o Treino livre do seed tem aula todo dia").toBeTruthy();

    // Abre a aula de hoje, ou recebe a que já existe (open_session é idempotente). Com horário
    // da grade, a hora e a duração vêm dele: vão nulas.
    const openArgs = {
      p_class_id: classId,
      p_schedule_id: schedule!.id,
      p_session_date: today,
      p_start_time: null as unknown as string,
      p_duration_minutes: null as unknown as number,
    };
    const opened = await instructor.rpc("open_session", openArgs);
    expect(opened.error).toBeNull();
    const sessionId = opened.data!;
    const reopened = await instructor.rpc("open_session", openArgs);
    expect(reopened.data).toBe(sessionId);

    // Dois celulares abrem a MESMA aula extra nova ao mesmo tempo (professor e admin): os dois
    // recebem a mesma aula, sem erro, e o banco tem uma só (tests-T3).
    const admin = await supabaseAs(DEMO.admin);
    const extraTime = await freeStartTimeVia(instructor, classId, today);
    const extraArgs = extraSessionArgs(classId, today, extraTime);
    const [first, second] = await Promise.all([
      instructor.rpc("open_session", extraArgs),
      admin.rpc("open_session", extraArgs),
    ]);
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(first.data).toBeTruthy();
    expect(second.data).toBe(first.data);
    const sameStart = await admin
      .from("class_sessions")
      .select("id, starts_at")
      .eq("class_id", classId)
      .eq("session_date", today)
      .is("schedule_id", null);
    expect(sameStart.error).toBeNull();
    const startsAt = (sameStart.data ?? []).find((row) => row.id === first.data)?.starts_at;
    expect(startsAt).toBeTruthy();
    expect(
      (sameStart.data ?? []).filter((row) => Date.parse(row.starts_at) === Date.parse(startsAt!)),
    ).toHaveLength(1);
    await cancelTestSession(admin, first.data!);

    // Um aluno matriculado no Treino livre que pode treinar (fora do grupo de avulsos).
    const enrollments = await instructor
      .from("class_enrollments")
      .select("student_id, students(registration_number, status, archived_at)")
      .eq("class_id", classId)
      .is("ends_on", null);
    expect(enrollments.error).toBeNull();
    const student = (enrollments.data ?? [])
      .filter(
        (e) =>
          e.students?.archived_at === null &&
          (e.students.status === "active" || e.students.status === "experimental"),
      )
      .sort((a, b) => b.students!.registration_number - a.students!.registration_number)[0];
    expect(student, "o seed tem alunos ativos no Treino livre").toBeTruthy();
    const studentId = student!.student_id;

    const mark = (client: SupabaseClient<Database>, status: "present" | "absent") =>
      client.rpc("record_attendance", {
        p_session_id: sessionId,
        p_entries: [{ student_id: studentId, status }],
      });

    // Dois toques ao mesmo tempo no mesmo celular e, depois, em dois celulares (professor e admin).
    for (const [first, second] of [
      [instructor, instructor],
      [instructor, admin],
    ] as const) {
      const results = await Promise.all([mark(first, "present"), mark(second, "absent")]);
      for (const result of results) expect(result.error).toBeNull();
    }

    // Lido por outra pessoa da equipe: uma linha só para o aluno nesta aula.
    const owner = await supabaseAs(DEMO.owner);
    const rows = await owner
      .from("attendance")
      .select("status, drop_in")
      .eq("session_id", sessionId)
      .eq("student_id", studentId);
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
    expect(["present", "absent"]).toContain(rows.data![0]!.status);
    expect(rows.data![0]!.drop_in).toBe(false);
  });

  test("professor só consulta a chamada de aula cancelada ou fora do prazo de 72 horas; o dono corrige", async ({
    page,
  }) => {
    const today = todayInAcademy();
    const instructor = await supabaseAs(DEMO.instructor);
    const cancelled = await instructor
      .from("class_sessions")
      .select("id")
      .eq("status", "cancelled")
      .order("session_date", { ascending: false })
      .limit(1);
    // Fechada há pelo menos 4 dias (o prazo do professor acaba 72 h depois do fim da aula) e
    // ainda dentro dos 30 dias que a tela Chamada navega.
    // De preferência uma aula da grade do seed (as aulas extras dos E2E também ficam fechadas).
    const old = await instructor
      .from("class_sessions")
      .select("id, session_date")
      .eq("status", "closed")
      .not("schedule_id", "is", null)
      .lte("session_date", addDaysIso(today, -4))
      .gte("session_date", addDaysIso(today, -30))
      .order("session_date", { ascending: false })
      .limit(1);
    expect(cancelled.error).toBeNull();
    expect(old.error).toBeNull();
    const cancelledId = cancelled.data?.[0]?.id;
    const oldSession = old.data?.[0];
    expect(cancelledId, "o seed tem uma aula cancelada").toBeTruthy();
    expect(oldSession, "o seed tem aulas fechadas de dias atrás").toBeTruthy();

    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance/${cancelledId}`);
    // O motivo aparece inteiro no aviso (no celular não há dica ao passar o mouse).
    await expect(
      page.getByText(
        /^Aula cancelada: .+\. A chamada fica só para consulta e não conta na frequência\.$/,
      ),
    ).toBeVisible();
    await expect(page.getByText(/^Cancelada: /)).toBeVisible();
    await expectReadOnlyRoll(page);

    await page.goto(`${DEMO_BASE}/attendance/${oldSession!.id}`);
    await expect(
      page.getByText(
        "O prazo de 72 horas para o professor terminou. O dono ou um administrador ainda podem corrigir.",
      ),
    ).toBeVisible();
    await expectReadOnlyRoll(page);

    // Na tela Chamada daquele dia, a aula só tem "Ver chamada" (fora do prazo, nada de corrigir).
    // O link é achado pela aula, e não pelo nome da turma: no mesmo dia pode haver várias aulas da
    // turma (as aulas extras dos E2E de outras execuções), cada uma com o seu link (tests-T1).
    const rollLink = page.getByRole("main").locator(`a[href$="/attendance/${oldSession!.id}"]`);
    await page.goto(`${DEMO_BASE}/attendance?date=${oldSession!.session_date}`);
    await expect(rollLink).toHaveCount(1);
    await expect(rollLink).toHaveAccessibleName(/^Ver chamada/);
    await signOut(page);

    // O dono não tem prazo: a mesma chamada fechada continua editável para ele.
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance/${oldSession!.id}`);
    await expect(
      page.getByText("Chamada fechada. Você ainda pode corrigir as marcações."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Presente", exact: true }).first()).toBeVisible();
    // Na tela Chamada, a mesma aula diz que ainda dá para corrigir.
    await page.goto(`${DEMO_BASE}/attendance?date=${oldSession!.session_date}`);
    await expect(rollLink).toHaveCount(1);
    await expect(rollLink).toHaveAccessibleName(/^Ver ou corrigir/);
  });

  test("dia anterior à grade: a tela vazia explica que a grade só vale a partir do cadastro", async ({
    page,
  }) => {
    // Um dia da janela de 30 dias, antes de a grade do seed existir e sem aula nenhuma: o Treino
    // livre tem aula todo dia na grade, então a tela NÃO pode dizer que "nenhuma turma tem aula".
    const today = todayInAcademy();
    const owner = await supabaseAs(DEMO.owner);
    const [schedules, sessions] = await Promise.all([
      owner.from("class_schedules").select("weekday, created_at").eq("active", true),
      owner
        .from("class_sessions")
        .select("session_date")
        .gte("session_date", addDaysIso(today, -30)),
    ]);
    expect(schedules.error).toBeNull();
    expect(sessions.error).toBeNull();
    const createdOn = (schedules.data ?? [])
      .map((row) => todayInAcademy(new Date(row.created_at)))
      .sort()[0];
    const busy = new Set((sessions.data ?? []).map((row) => row.session_date));
    let date: string | null = null;
    for (let day = addDaysIso(today, -30); createdOn && day < createdOn; day = addDaysIso(day, 1)) {
      const weekday = weekdayOfIso(day);
      if (!busy.has(day) && (schedules.data ?? []).some((row) => row.weekday === weekday)) {
        date = day;
        break;
      }
    }
    test.skip(
      !date,
      "A grade do seed é mais antiga que a janela de 30 dias (rode npm run db:reset).",
    );

    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance?date=${date}`);
    await expect(
      page.getByText("Nenhuma aula registrada neste dia.", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Os horários da grade só valem a partir do dia em que foram cadastrados. Se houve treino, abra uma aula extra.",
      ),
    ).toBeVisible();
    await expect(page.getByText(/Nenhuma turma tem aula na grade neste dia da semana/)).toHaveCount(
      0,
    );
  });

  test("a ficha do aluno mostra a frequência dos últimos 30 dias e as últimas aulas", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    // Matrícula 0001: adulto ativo do seed, com aulas fechadas nos últimos dias.
    await openStudent(page, "0001");
    const attendance = card(page, "Frequência");
    const rate = attendance.getByText(/^\d{1,3}%$/);
    await expect(rate).toBeVisible();
    await expect(attendance.getByText("nos últimos 30 dias", { exact: true })).toBeVisible();
    await expect(attendance.getByText("Falta justificada não pesa na frequência.")).toBeVisible();

    // O percentual bate com as contagens: presenças ÷ (presenças + faltas), D-S3-3.
    const present = Number(await countIn(attendance, "Presenças").innerText());
    const absent = Number(await countIn(attendance, "Faltas").innerText());
    await expect(countIn(attendance, "Justificadas")).toHaveText(/^\d+$/);
    expect(present + absent).toBeGreaterThan(0);
    await expect(rate).toHaveText(`${Math.round((present * 100) / (present + absent))}%`);

    // Últimas aulas: cada linha abre a chamada daquela aula.
    await expect(attendance.getByRole("heading", { name: "Últimas aulas" })).toBeVisible();
    const lastClass = attendance.getByRole("link").first();
    await expect(lastClass).toHaveAttribute("href", /\/attendance\/[0-9a-f-]{36}$/);
    await lastClass.click();
    await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Alunos da turma" })).toBeVisible();
  });

  test("professor cancela aula sem marcações, com motivo; a aula fica só para consulta", async ({
    page,
  }) => {
    const reason = `Chuva forte, tatame alagado (E2E ${uniqueSuffix()})`;
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time, rollUrl: cancelledUrl } = await openFreshExtraSession(page, "Treino livre");
    opened.push(sessionIdOf(cancelledUrl));

    const cancel = page.getByRole("button", { name: "Cancelar aula" });
    await waitForHydration(cancel);
    await cancel.click();
    const reasonField = page.getByLabel("Motivo do cancelamento");
    await reasonField.fill("ab");
    await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await expect(
      page.getByText("Informe o motivo do cancelamento (de 3 a 300 caracteres)."),
    ).toBeVisible();
    // O formulário volta com o que foi digitado, e o foco vai para o campo com o erro
    // (ux-A11Y-FOCO-BODY-ERRO-SEM-CONEXAO).
    await expect(reasonField).toHaveValue("ab");
    await expect(reasonField).toBeFocused();

    await reasonField.fill(reason);
    await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Aula cancelada." })).toBeVisible();
    await expect(
      page.getByText(
        `Aula cancelada: ${reason}. A chamada fica só para consulta e não conta na frequência.`,
      ),
    ).toBeVisible();
    // O selo do status (o aviso acima também traz o motivo, por isso exact).
    await expect(page.getByText(`Cancelada: ${reason}`, { exact: true })).toBeVisible();
    await expectReadOnlyRoll(page);
    // Aula que não aconteceu: sem contagens nem "Sem marcação" em cada aluno, só a lista.
    await expect(rollCount(page, "Sem marcação")).toHaveCount(0);
    await expect(page.getByText("Sem marcação", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 2, name: /^Alunos da turma \(\d+\)$/ }),
    ).toBeVisible();

    // Na tela Chamada, a aula aparece cancelada, com o motivo, e só para consulta.
    await page.goto(`${DEMO_BASE}/attendance`);
    const slot = slotCards(page, "Treino livre", `${time}–`);
    await expect(slot).toContainText(`Cancelada: ${reason}`);
    await expect(slot.getByRole("link", { name: /^Ver chamada/ })).toBeVisible();
  });

  test("depois de marcar, a tela Chamada e o voltar do navegador mostram a marcação nova", async ({
    page,
  }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time, rollUrl } = await openFreshExtraSession(page, "Treino livre");
    opened.push(sessionIdOf(rollUrl));

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    const present = rows.first().getByRole("button", { name: "Presente", exact: true });
    await waitForHydration(present);
    await present.click();
    await expect(rows.first().getByText("Salvo", { exact: true })).toBeVisible();

    // Volta para a tela Chamada pelo link do topo (navegação dentro do app): contagem nova.
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    const slot = slotCards(page, "Treino livre", `${time}–`);
    await expect(slot).toContainText(`Aberta: 1 de ${total} marcados`);

    // Voltar pelo navegador: a chamada mostra a marcação feita, não a tela de antes do toque.
    await page.goBack();
    await expect(page).toHaveURL(rollUrl);
    await expect(rollCount(page, "Presentes")).toHaveText("1");
    await expect(
      rows.first().getByRole("button", { name: "Presente", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    // Avançar de novo: a tela Chamada continua com a contagem nova.
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await expect(slot).toContainText(`Aberta: 1 de ${total} marcados`);
  });
});

test.describe("Sprint 03 — turma Kids e início", () => {
  test("turma: contagens das últimas aulas para a equipe e o selo Menor na chamada", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/classes`);
    await page.getByRole("link", { name: /^Kids — 6 a 11 anos/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Kids — 6 a 11 anos" })).toBeVisible();

    // Últimas aulas com a contagem de presença (só a equipe vê; o financeiro, não).
    const lastSessions = card(page, "Últimas aulas");
    const closed = lastSessions.getByRole("listitem").filter({ hasText: "Fechada" }).first();
    await expect(closed).toBeVisible();
    await expect(closed).toContainText(/\d+ (presentes?|faltas?|justificadas?)/);

    // A chamada de uma aula da turma Kids mostra quem é menor (selo "Menor" na linha do aluno).
    await closed.getByRole("link").first().click();
    await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    await expect(
      rows.filter({ has: page.getByText("Menor", { exact: true }) }).first(),
    ).toBeVisible();
  });

  test("visão geral no computador: destaque e agenda lado a lado; alunos e equipe numa coluna ao lado da graduação", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Com o painel da academia (Sprint 05), o dono, o admin e o financeiro trocam o card "Alunos
    // ativos" pelo card "Alunos" do painel; o professor continua com os cards de antes.
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(DEMO_BASE);
    const box = async (target: Locator) => {
      await expect(target).toBeVisible();
      return (await target.boundingBox())!;
    };
    // O card "Graduação" chega depois (Suspense): o esqueleto tem o mesmo título e é trocado pelo
    // card de verdade. Medir antes da troca pega um elemento que some (caixa nula).
    await expect(page.getByText("Carregando a graduação…")).toHaveCount(0);
    const highlight = await box(page.locator('[data-slot="highlight-card"]'));
    const agenda = await box(card(page, "Agenda de hoje"));
    const graduation = await box(card(page, "Graduação"));
    const students = await box(card(page, "Alunos ativos"));
    const team = await box(card(page, "Equipe ativa"));
    // Destaque e agenda na mesma linha, com a agenda à direita.
    expect(agenda.x).toBeGreaterThan(highlight.x + highlight.width - 1);
    expect(Math.abs(agenda.y - highlight.y)).toBeLessThan(2);
    // Alunos e equipe na coluna da direita, um embaixo do outro, ao lado da graduação.
    expect(students.x).toBeGreaterThan(graduation.x + graduation.width - 1);
    expect(team.x).toBe(students.x);
    expect(team.y).toBeGreaterThan(students.y);
  });
});

test.describe("Sprint 03 — datas no fuso da academia", () => {
  // Navegador em Tóquio (12 horas à frente): "hoje" continua sendo o da academia (São Paulo).
  test.use({ timezoneId: "Asia/Tokyo" });

  test("a Chamada mostra o dia da academia e recusa dia futuro", async ({ page }) => {
    const today = todayInAcademy();
    const tomorrow = addDaysIso(today, 1);
    const todayLabel = new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(`${today}T00:00:00Z`));

    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance?date=${tomorrow}`);
    await expect(
      page.getByText("Escolha um dia entre hoje e 30 dias atrás. Mostrando hoje."),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: `Hoje, ${todayLabel}` }),
    ).toBeVisible();

    // Aula extra sem turma: pede a turma (não "Turma inválida") e leva o foco até ela.
    const extra = card(page, "Aula extra");
    const classSelect = extra.getByLabel("Turma");
    await waitForHydration(classSelect);
    await extra.getByRole("button", { name: "Abrir aula extra" }).click();
    await expect(extra.getByText("Escolha a turma.", { exact: true })).toBeVisible();
    await expect(extra.getByText("Turma inválida.")).toHaveCount(0);
    await expect(classSelect).toBeFocused();

    // Aula extra com data futura: o servidor recusa e nada é aberto.
    await classSelect.selectOption({ label: "Treino livre" });
    await extra.getByLabel("Data", { exact: true }).fill(tomorrow);
    await extra.getByLabel("Horário").fill("10:00");
    await extra.getByRole("button", { name: "Abrir aula extra" }).click();
    await expect(
      extra.getByText("Ainda não é possível fazer a chamada de uma aula futura."),
    ).toBeVisible();
    await expect(extra.getByLabel("Data", { exact: true })).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance\\?date=${tomorrow}$`));
  });
});

/** Chamada só para consulta: nenhum botão de marcação, nem fechar, nem avulso, nem trocar professor. */
async function expectReadOnlyRoll(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const name of ["Presente", "Falta", "Justificada"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  for (const name of [
    "Marcar todos presentes",
    "Fechar chamada",
    "Cancelar aula",
    "Incluir avulso",
    "Trocar professor",
  ]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  }
}

test.describe("Sprint 10c — matrícula com data retroativa (A1)", () => {
  test("dono matricula 7 dias para trás e o aluno aparece na aula fechada, sem marcação; o professor não vê a data", async ({
    page,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const today = todayInAcademy();
    const weekAgo = addDaysIso(today, -7);
    const created = await owner.rpc("save_class", {
      p_academy_id: (
        await owner.from("academies").select("id").eq("slug", "academia-demo").single()
      ).data!.id,
      p_class_id: null as unknown as string,
      p_name: `Retroativa E2E ${uniqueSuffix()}`,
      p_audience: "all",
      p_min_age: null as unknown as number,
      p_max_age: null as unknown as number,
      p_default_instructor_id: null as unknown as string,
      p_capacity: null as unknown as number,
      p_schedules: [],
    });
    expect(created.error).toBeNull();
    const classId = created.data!;
    const past = await owner.rpc("open_session", extraSessionArgs(classId, weekAgo, "07:00", 60));
    expect(past.error).toBeNull();
    expect((await owner.rpc("close_session", { p_session_id: past.data! })).error).toBeNull();

    try {
      await signIn(page, DEMO.owner, DEMO_PASSWORD);
      await page.goto(`${DEMO_BASE}/classes/${classId}`);
      const enroll = card(page, "Matricular aluno");
      await expect(enroll).toContainText("A matrícula vale a partir da data escolhida.");
      const start = enroll.getByLabel("A partir de");
      await waitForHydration(start);
      await expect(start).toHaveValue(today);
      await expect(start).toHaveAttribute("min", addDaysIso(today, -30));
      await expect(start).toHaveAttribute("max", today);
      await start.fill(weekAgo);
      // A data vale para os próximos "Matricular" da lista: a tela diz isso e oferece voltar.
      await expect(
        enroll.getByText(
          `Os próximos alunos entram na turma a partir de ${formatDateBR(weekAgo)}.`,
        ),
      ).toBeVisible();

      const search = enroll.getByLabel("Buscar aluno");
      await search.fill("Henrique Duarte");
      const adult = enroll.getByRole("listitem").filter({ hasText: "Matrícula 0001" });
      await adult.getByRole("button", { name: /^Matricular / }).click();
      await expect(
        enroll.getByText(`Matrícula feita a partir de ${formatDateBR(weekAgo)}.`),
      ).toBeVisible();
      await expect(
        card(page, "Alunos matriculados")
          .getByRole("listitem")
          .filter({ hasText: "Matrícula 0001" }),
      ).toContainText(`desde ${formatDateBR(weekAgo)}`);

      // D-10c-2: a aula de 7 dias atrás, fechada antes, mostra o aluno sem falta automática.
      await page.goto(`${DEMO_BASE}/attendance/${past.data}`);
      await expect(page.getByText("Henrique Duarte").first()).toBeVisible();
      const marks = await owner
        .from("attendance")
        .select("student_id")
        .eq("session_id", past.data!);
      expect(marks.error).toBeNull();
      expect(marks.data).toEqual([]);

      // O professor matricula a partir de hoje: sem o campo "A partir de".
      await signOut(page);
      await signIn(page, DEMO.instructor, DEMO_PASSWORD);
      await page.goto(`${DEMO_BASE}/classes/${classId}`);
      await expect(card(page, "Matricular aluno")).toContainText(
        "A matrícula vale a partir de hoje",
      );
      await expect(card(page, "Matricular aluno").getByLabel("A partir de")).toHaveCount(0);
    } finally {
      const archived = await owner.rpc("set_class_archived", {
        p_class_id: classId,
        p_archived: true,
      });
      expect(archived.error).toBeNull();
    }
  });
});
