import { alertCard, chooseFromMore, clickOpenWhatsApp } from "./actions-helpers";
import { reactivateIfSuspended } from "./billing-helpers";
import { expect, type Locator, test } from "./fixtures";
import {
  addDaysIso,
  expectNoHorizontalScroll,
  expectTapTarget,
  openAppMenu,
  PASSWORD,
  signIn,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  addStudent,
  alertRow,
  classAt,
  enroll,
  expectOnFirstScreen,
  highlight,
  menuCount,
  openAlert,
  timeIn,
} from "./home-day-helpers";
import { addMember, createRollAcademy, gridClass } from "./missed-rolls-helpers";
import { addPlan, ok } from "./new-student-helpers";
import { suspendAcademy } from "./pilot-helpers";
import { psql } from "./site-helpers";

// Sprint 18, parte A — o dia a dia mais leve: o aviso respondido descansa 3 dias, a chamada vem primeiro na hora da
// aula, e a Visão geral diz quem falta completar. Tudo com duas academias. Computador e celular (320 px).

const noNumber = null as unknown as number;

const ddmm = (days: number) => {
  const [, m, d] = addDaysIso(todayInAcademy(), days).split("-");
  return `${d}/${m}`;
};

test.beforeEach(async ({ page, isMobile }) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
});

test("aviso respondido vai para Lembrar depois por 3 dias, com a resposta à vista e outro prazo a um toque", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const [a, b] = [await createRollAcademy(id), await createRollAcademy(`${id}b`)];
  const names = ["Ana", "Bruno", "Caio"].map((name) => `${name} Sumido ${id}`);
  const alerts: string[] = [];
  for (const name of names) alerts.push(openAlert(a, await addStudent(a, name)));
  const other = openAlert(b, await addStudent(b, `Vizinho ${id}`));
  const [ana, bruno, caio] = alerts as [string, string, string];

  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}/actions` });
  const pill = (name: RegExp) =>
    page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link", { name });
  await expect(pill(/^Todos/)).toHaveText(/3/);
  await expect(pill(/^Lembrar depois/)).toHaveCount(0);

  // "Sim, mandei", com a página recarregada no meio.
  await waitForHydration(alertCard(page, ana).getByRole("link", { name: /Abrir WhatsApp/ }));
  await clickOpenWhatsApp(page, alertCard(page, ana));
  await page.reload();
  const sent = alertCard(page, ana).getByRole("button", { name: "Sim, mandei" });
  await waitForHydration(sent);
  await sent.click();
  const reply = page.getByRole("region", { name: `Resposta do aviso: ${names[0]}` });
  await expect(reply).toContainText(
    `Contato registrado. O aviso volta em ${ddmm(3)} se nada mudar.`,
  );
  await expect(reply).toBeFocused();
  await expect(reply).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalScroll(page);
  await expect(alertCard(page, ana)).toHaveCount(0);
  expect(alertRow(ana)).toEqual({ status: "snoozed", days: 3 });
  // O número da lista, o do menu e a contagem de "Lembrar depois" batem.
  await expect(pill(/^Todos/)).toHaveText(/2/);
  await expect(pill(/^Lembrar depois/)).toHaveText(/1/);

  // Outro prazo, dali mesmo.
  const choose = reply.getByRole("button", { name: "Escolher outro prazo" });
  await expectTapTarget(choose);
  await choose.click();
  await expect(reply.getByRole("radio", { name: /^Em 3 dias/ })).toBeFocused();
  await reply.getByRole("radio", { name: /^Em 7 dias/ }).check();
  await expect(reply.getByRole("button", { name: "Lembrar depois" })).toBeInViewport({ ratio: 1 });
  await reply.getByRole("button", { name: "Lembrar depois" }).click();
  await expect(reply).toContainText(`O aviso volta em ${ddmm(7)} se nada mudar.`);
  expect(alertRow(ana)).toEqual({ status: "snoozed", days: 7 });

  // Registrar o contato faz o mesmo, e a resposta nova toma o lugar da outra.
  const record = alertCard(page, bruno).getByRole("button", { name: /^Registrar contato/ });
  await record.click();
  const form = alertCard(page, bruno).getByRole("form");
  await form.getByRole("radio", { name: "Conversamos" }).check();
  await form.getByRole("button", { name: "Registrar contato" }).click();
  const second = page.getByRole("region", { name: `Resposta do aviso: ${names[1]}` });
  await expect(second).toContainText(`O aviso volta em ${ddmm(3)} se nada mudar.`);
  await expect(reply).toHaveCount(0);
  // O painel não cobre os botões do último aviso: a página ganha folga embaixo.
  const last = alertCard(page, caio).getByRole("button", { name: /^Mais/ });
  await expect
    .poll(async () => {
      // A folga entra logo depois do painel: rola de novo a cada medida, até o fim que já conta com ela.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const [button, panel] = [await last.boundingBox(), await second.boundingBox()];
      return button!.y + button!.height <= panel!.y;
    })
    .toBe(true);
  // Fechado, o foco vai para o próximo aviso, e a folga some.
  const close = second.getByRole("button", { name: "Fechar" });
  await expectTapTarget(close);
  await close.click();
  await expect(second).toHaveCount(0);
  await expect(alertCard(page, caio)).toBeFocused();
  expect(await page.evaluate(() => document.body.style.paddingBottom)).toBe("");
  await expect(pill(/^Todos/)).toHaveText(/1/);

  const nav = await openAppMenu(page);
  expect(await menuCount(nav)).toBe(1);
  await page.keyboard.press("Escape");

  // Em Lembrar depois: os dois, com o dia, e sem a pergunta "Mandou a mensagem?" de volta.
  await pill(/^Lembrar depois/).click();
  await expect(alertCard(page, ana)).toContainText(`Lembrar em ${ddmm(7)}`);
  await expect(alertCard(page, bruno)).toContainText(`Lembrar em ${ddmm(3)}`);
  await expect(page.getByText("Mandou a mensagem?")).toHaveCount(0);
  // A página do aviso usa o mesmo nome da lista.
  await page.goto(`/app/${a.slug}/actions/${ana}`);
  await expect(page.getByText("Situação: Lembrar depois.")).toBeVisible();
  await expect(page.getByText(/Silenciado/)).toHaveCount(0);
  await page.goBack();
  await expect(alertCard(page, caio)).toHaveCount(0);

  // Outro contato num aviso guardado por mais tempo: a data dele fica.
  const contact = alertCard(page, ana).getByRole("button", { name: /^Registrar contato/ });
  await waitForHydration(contact);
  await contact.click();
  const again = alertCard(page, ana).getByRole("form");
  await again.getByRole("radio", { name: "Conversamos" }).check();
  await again.getByRole("button", { name: "Registrar contato" }).click();
  await expect(alertCard(page, ana)).toContainText(
    `Contato registrado. O aviso volta em ${ddmm(7)} se nada mudar.`,
  );
  expect(alertRow(ana)).toEqual({ status: "snoozed", days: 7 });

  // Chegou o dia: volta sozinho.
  psql(`update public.alerts set snoozed_until = current_date - 1 where id = '${bruno}'`);
  await page.goto(`/app/${a.slug}/actions`);
  await expect(alertCard(page, bruno)).toBeVisible();
  // O da outra academia ficou como estava.
  expect(alertRow(other)).toEqual({ status: "open", days: null });
});

test("na ficha do aluno, o painel de avisos some com o último, e a resposta fica", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const name = `Ana Ficha ${id}`;
  const student = await addStudent(a, name);
  const alert = openAlert(a, student);
  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}/students/${student}` });
  await chooseFromMore(page, alertCard(page, alert), "Lembrar depois");
  await alertCard(page, alert).getByRole("button", { name: "Lembrar depois" }).click();
  await expect(page.getByRole("region", { name: `Resposta do aviso: ${name}` })).toContainText(
    `O aviso volta em ${ddmm(3)} se nada mudar.`,
  );
  await expect(alertCard(page, alert)).toHaveCount(0);
  // Sem outro aviso, o foco vai para o título.
  await page
    .getByRole("region", { name: /^Resposta/ })
    .getByRole("button", { name: "Fechar" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("com nome de turma comprido e a faixa da assinatura no alto, Abrir chamada aparece sem rolar", async ({
  page,
  isMobile,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const soon = await classAt(a, `Infantil de 7 a 9 anos, segunda e quarta ${id}`, 20);
  test.skip(!soon, "Perto da meia-noite, a aula cai em outro dia.");
  openAlert(a, await addStudent(a, `Sumido ${id}`));
  // Teste acabando: a faixa do dono, com a frase e o link.
  psql(
    `update public.platform_subscriptions set trial_ends_on = current_date + 2 where academy_id = '${a.academyId}'`,
  );
  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}` });
  await expect(page.locator("[data-billing-banner]")).toBeVisible();
  // A data mais larga do ano, em qualquer dia que o teste rode: ela quebrava, e só falhava às segundas.
  const date = highlight(page).getByText(/^(domingo|sábado|.+-feira), \d+ de /);
  await date.evaluate((el) => (el.textContent = "segunda-feira, 28 de novembro"));
  if (isMobile) expect((await date.boundingBox())!.height).toBeLessThan(30);
  // Uma linha de sobra: noutro sistema as letras são um pouco mais largas, e a saudação quebra.
  await expectOnFirstScreen(
    page,
    highlight(page).getByRole("button", { name: /^Abrir chamada/ }),
    24,
  );
  await expectNoHorizontalScroll(page);
});

test("o professor: a aula dele toma a frente do aviso, e a de outro professor, não", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const start = timeIn(20);
  test.skip(!start, "Perto da meia-noite, a aula cai em outro dia.");
  const email = await addMember(a, "instructor");
  const other = await gridClass(
    a,
    `Do outro ${id}`,
    { 0: start! },
    { instructorName: `Paulo ${id}` },
  );
  const mine = await gridClass(a, `Da Bia ${id}`, { 0: start! }, { instructorName: `Bia ${id}` });
  psql(
    `update public.instructors set membership_id = (select m.id from public.academy_memberships m
       join auth.users u on u.id = m.user_id where m.academy_id = '${a.academyId}' and u.email = '${email}')
     where academy_id = '${a.academyId}' and full_name = 'Bia ${id}'`,
  );
  const student = await addStudent(a, `Sumido ${id}`);
  await enroll(a, mine, student);
  openAlert(a, student);
  await signIn(page, email, PASSWORD, { next: `/app/${a.slug}` });
  await expect(highlight(page)).toContainText(`Da Bia ${id} começa às ${start}.`);
  await expect(highlight(page)).not.toContainText("Do outro");
  // Sem a aula dela, o aviso; a do outro professor continua na Agenda.
  psql(
    `update public.class_schedules set active = false where class_id = '${mine.id}' and academy_id = '${a.academyId}'`,
  );
  await page.reload();
  await expect(
    highlight(page).getByRole("link", { name: "Ver o aviso", exact: true }),
  ).toBeVisible();
  await expect(page.locator("main")).toContainText(other.name);
});

test("na hora da aula, o primeiro botão abre a chamada, e o aviso fica ao lado; fora dela, o aviso", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const [a, b] = [await createRollAcademy(id), await createRollAcademy(`${id}b`)];
  const soon = await classAt(a, `Adulto ${id}`, 20);
  const later = await classAt(b, `Vizinha ${id}`, 45);
  test.skip(!soon || !later, "Perto da meia-noite, a aula cai em outro dia.");
  for (const academy of [a, b]) openAlert(academy, await addStudent(academy, `Sumido ${id}`));
  const instructor = await addMember(a, "instructor");

  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}` });
  const card = highlight(page);
  await expect(card).toContainText(`Adulto ${id} começa às ${soon!.start}.`);
  const open = card.getByRole("button", { name: /^Abrir chamada/ });
  await expectOnFirstScreen(page, open);
  await expectNoHorizontalScroll(page);
  const link = card.getByRole("link", { name: "Ver o aviso mais urgente" });
  await expect(link).toHaveAttribute("href", /\/actions\/[0-9a-f-]{36}$/);
  await expectTapTarget(link);

  // Abre de verdade e, aberta, o destaque continua nela.
  await waitForHydration(open);
  await open.click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}/);
  await page.goto(`/app/${a.slug}`);
  await expectOnFirstScreen(page, card.getByRole("link", { name: "Continuar chamada" }));
  await expect(link).toBeVisible();

  // Na vizinha, a aula ainda está longe: o aviso na frente. Fechada a chamada, também.
  await page.context().clearCookies();
  await signIn(page, b.ownerEmail, PASSWORD, { next: `/app/${b.slug}` });
  await expect(card.getByRole("link", { name: "Ver o aviso", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: /^Abrir chamada/ })).toHaveCount(0);

  psql(
    `update public.class_sessions set status = 'closed', closed_at = now() where academy_id = '${a.academyId}'`,
  );
  await page.context().clearCookies();
  await signIn(page, instructor, PASSWORD, { next: `/app/${a.slug}` });
  await expect(card.getByRole("link", { name: "Ver a chamada" })).toBeVisible();
  await expect(card.getByRole("link", { name: "Continuar chamada" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: /^Abrir chamada/ })).toHaveCount(0);
});

test("alunos para completar: o dono vê turma e plano, o administrador só turma, e a lista esvazia", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const [a, b] = [await createRollAcademy(id), await createRollAcademy(`${id}b`)];
  const grid = await gridClass(a, `Adulto ${id}`, { 0: "19:00" });
  const gone = await gridClass(a, `Encerrada ${id}`, { 0: "20:00" });
  const plan = await addPlan({ ...a, id }, `Plano Sigiloso ${id}`, 15000);
  const subscribe = async (studentId: string, discount: "none" | "scholarship" = "none") =>
    ok(
      await a.owner.rpc("subscribe_student", {
        p_student_id: studentId,
        p_plan_id: plan,
        p_starts_on: todayInAcademy(),
        p_discount_kind: discount,
        p_discount_value: noNumber,
        p_due_day: noNumber,
        p_notes: null as unknown as string,
      }),
    );
  const name = (first: string) => `${first} ${id}`;
  // Completo; bolsa conta como plano; só sem plano; só sem turma; turma arquivada; sem nada.
  const student = Object.fromEntries(
    await Promise.all(
      ["Completa", "Bolsista", "Semplano", "Semturma", "Arquivada", "Semnada", "Anulado"].map(
        async (first) => [first, await addStudent(a, name(first))] as const,
      ),
    ),
  ) as Record<string, string>;
  for (const first of ["Completa", "Bolsista", "Semplano", "Anulado"])
    await enroll(a, grid, student[first]!);
  await enroll(a, gone, student.Arquivada!);
  await a.owner.rpc("set_class_archived", { p_class_id: gone.id, p_archived: true });
  for (const first of ["Completa", "Semturma", "Arquivada"]) await subscribe(student[first]!);
  await subscribe(student.Bolsista!, "scholarship");
  const wrong = await subscribe(student.Anulado!);
  await a.owner.rpc("void_subscription", { p_subscription_id: wrong, p_reason: "Ligação errada" });
  // Fora da conta: experimental, arquivado e o da outra academia.
  await addStudent(a, name("Experimental"), { status: "experimental" });
  // Dentro da conta: a criança experimental sem responsável legal.
  const kid = await addStudent(a, name("Criança"), {
    status: "experimental",
    birthDate: "2018-05-10",
  });
  const archived = await addStudent(a, name("Guardado"));
  psql(`update public.students set archived_at = now() where id = '${archived}'`);
  await addStudent(b, name("Vizinho"));

  const rows = page.locator("main").getByRole("listitem").filter({ hasText: "Matrícula" });
  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}` });
  await expect(
    page.getByText(
      /^6 alunos para completar: Ativo sem turma ou sem plano, ou menor sem responsável legal\.$/,
    ),
  ).toBeVisible();
  const see = page.getByRole("link", { name: "Ver quem são" });
  await expectTapTarget(see);
  await see.click();
  await expect(rows).toHaveCount(6);
  await expect(rows.filter({ hasText: name("Criança") })).toContainText(/Sem responsável legal/);
  await expect(rows.filter({ hasText: name("Semnada") })).toContainText("Sem turma e sem plano");
  await expect(rows.filter({ hasText: name("Semplano") })).toContainText("Sem plano");
  await expect(rows.filter({ hasText: name("Anulado") })).toContainText("Sem plano");
  for (const first of ["Semturma", "Arquivada"])
    await expect(rows.filter({ hasText: name(first) })).toContainText(/Sem turma(?! e)/);
  await expectTapTarget(page.getByRole("link", { name: "Para completar" }));
  await expect(page.getByRole("link", { name: "Para completar" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expectNoHorizontalScroll(page);
  // A busca fica dentro do filtro.
  await page.getByLabel(/^Buscar pelo aluno/).fill("Semnada");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(rows).toHaveCount(1);
  await expect(page).toHaveURL(/missing=1/);

  // O administrador: só os sem turma, e nada de plano na tela nem no HTML.
  await page.context().clearCookies();
  await signIn(page, a.adminEmail, PASSWORD, { next: `/app/${a.slug}/students?missing=1` });
  await expect(rows).toHaveCount(4);
  expect(await page.content()).not.toMatch(/sem plano|Plano Sigiloso|open_plan|planMonth/i);
  await page.goto(`/app/${a.slug}`);
  await expect(
    page.getByText(/^4 alunos para completar: Ativo sem turma, ou menor sem responsável legal\.$/),
  ).toBeVisible();
  expect(await page.content()).not.toMatch(/sem plano|Plano Sigiloso/i);

  // Professor e financeiro: nem o aviso, nem o filtro, nem pelo endereço.
  for (const role of ["instructor", "financial"] as const) {
    const email = await addMember(a, role);
    await page.context().clearCookies();
    await signIn(page, email, PASSWORD, { next: `/app/${a.slug}` });
    await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
    await expect(page.getByText(/alunos? para completar/)).toHaveCount(0);
    await page.goto(`/app/${a.slug}/students?missing=1`);
    await expect(page.getByText(/^9 alunos/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Para completar" })).toHaveCount(0);
    await expect(page.getByText(/^Sem (turma|plano)/)).toHaveCount(0);
  }

  // Com turma e plano, e a criança com a mãe como responsável legal, saem da lista, e o aviso some.
  psql(`
    with mother as (
      insert into public.guardians (academy_id, full_name, email, created_by)
        select academy_id, 'Mãe ${id}', 'mae${id}@exemplo.test', created_by from public.students where id = '${kid}'
        returning id, academy_id, created_by)
    insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
      select academy_id, '${kid}', id, 'mother', true, created_by from mother`);
  for (const first of ["Semturma", "Arquivada", "Semnada"]) await enroll(a, grid, student[first]!);
  for (const first of ["Semplano", "Semnada", "Anulado"]) await subscribe(student[first]!);
  await page.context().clearCookies();
  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}` });
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
  await expect(page.getByText(/alunos? para completar/)).toHaveCount(0);
  await page.goto(`/app/${a.slug}/students?missing=1`);
  await expect(page.getByText("Nenhum aluno para completar.")).toBeVisible();
});

test("academia suspensa: a chamada não toma a frente, e ninguém é mandado completar", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const soon = await classAt(a, `Adulto ${id}`, 20);
  test.skip(!soon, "Perto da meia-noite, a aula cai em outro dia.");
  openAlert(a, await addStudent(a, `Sumido ${id}`));
  try {
    await suspendAcademy(a.academyId);
    await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}` });
    await expect(
      highlight(page).getByRole("link", { name: "Ver o aviso", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Ativos? est/)).toHaveCount(0);
  } finally {
    await reactivateIfSuspended(a.academyId);
  }
});

test("com aula hoje, o destaque e a agenda vêm antes de Primeiros passos; sem aula, depois", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const [a, b] = [await createRollAcademy(id), await createRollAcademy(`${id}b`)];
  // Fora da hora da aula (na hora, a chamada já vinha primeiro).
  await gridClass(a, `Adulto ${id}`, { 0: timeIn(180) ?? "00:10" });
  const steps = page.getByRole("region", { name: "Primeiros passos" });
  const agenda = page.getByRole("heading", { name: "Agenda de hoje" });
  const top = async (target: Locator) => (await target.boundingBox())!.y;

  await signIn(page, a.ownerEmail, PASSWORD, { next: `/app/${a.slug}` });
  await expect(steps).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await top(highlight(page))).toBeLessThan(page.viewportSize()!.height / 2);
  expect(await top(agenda)).toBeLessThan(await top(steps));
  // A ordem do teclado e do leitor de tela é a do documento, a mesma da tela.
  const agendaFirst = (el: Element) =>
    Boolean(
      el.compareDocumentPosition(document.querySelector("[data-onboarding]")!) &
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  expect(await agenda.evaluate(agendaFirst)).toBe(true);
  await expectNoHorizontalScroll(page);

  await page.context().clearCookies();
  await signIn(page, b.ownerEmail, PASSWORD, { next: `/app/${b.slug}` });
  await expect(steps).toBeVisible();
  expect(await top(steps)).toBeLessThan(await top(highlight(page)));
  expect(await agenda.evaluate(agendaFirst)).toBe(false);
});
