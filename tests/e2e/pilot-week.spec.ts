import { alertCard } from "./actions-helpers";
import { cleanupCertificates, graduatedStudent } from "./certificates-helpers";
import { expect, type Page, test } from "./fixtures";
import {
  DEMO,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  PASSWORD,
  signIn,
  supabaseAs,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { addStudent, enroll, highlight, openAlert, timeIn } from "./home-day-helpers";
import {
  addMember,
  createRollAcademy,
  gridClass,
  openRoll,
  type RollAcademy,
  startedLongAgo,
} from "./missed-rolls-helpers";
import { ok } from "./new-student-helpers";
import { psql } from "./site-helpers";

// O que o ensaio da primeira semana do piloto achou no uso do mestre e dos professores: a chamada esquecida antes dos
// avisos, a graduação numa linha só, a busca pelo responsável, o substituto e a criança que ninguém conhece. Computador e
// celular (320 px).

const SOON_AFTER_MIDNIGHT = "Logo depois da meia-noite, a aula cai no dia anterior.";

test.beforeEach(async ({ page, isMobile }) => {
  test.setTimeout(150_000);
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
});

test.afterAll(cleanupCertificates);

/** Liga a ficha de professor `fullName` ao acesso deste e-mail. */
const linkTeacher = ({ academyId }: RollAcademy, fullName: string, email: string) =>
  psql(
    `update public.instructors set membership_id = (select m.id from public.academy_memberships m
       join auth.users u on u.id = m.user_id where m.academy_id = '${academyId}' and u.email = '${email}')
     where academy_id = '${academyId}' and full_name = '${fullName}'`,
  );

/** A rodada do dia não confere quem está pronto: estes alunos só existem para o teste, e ela fecharia os avisos. */
const holdRound = ({ academyId }: RollAcademy) =>
  psql(
    `update public.alert_settings set last_refreshed_at = now(), graduation_refreshed_on = current_date + 1
      where academy_id = '${academyId}'`,
  );

/** Um aviso "Pronto para avaliação" aberto para cada aluno. */
function readyAlerts(academy: RollAcademy, studentIds: readonly string[]) {
  const { academyId } = academy;
  holdRound(academy);
  psql(
    `insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, status, details)
       select '${academyId}', 'graduation_ready', 'student', id, id, 'graduation_ready:' || id, 'open', '{}'
         from public.students where id in (${studentIds.map((id) => `'${id}'`).join(", ")})`,
  );
}

async function asPerson(page: Page, academy: RollAcademy, email: string, path = "") {
  await page.context().clearCookies();
  await signIn(page, email, PASSWORD, { next: `/app/${academy.slug}${path}` });
}

test("a chamada esquecida vem antes do aviso, com o nome de quem dá a aula; ao professor, só as dele", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const [ended, now] = [timeIn(-25), timeIn(-10)];
  test.skip(!ended || !now, SOON_AFTER_MIDNIGHT);
  const a = await createRollAcademy(id);
  const [raul, caio] = [`Raul Andrade ${id}`, `Caio Ferraz ${id}`];
  await gridClass(a, "Adulto manhã", { 0: ended! }, { instructorName: raul, minutes: 20 });
  const kids = await gridClass(a, "Infantil", { 0: now! }, { instructorName: caio });
  linkTeacher(a, raul, a.ownerEmail);
  const teacher = await addMember(a, "instructor");
  linkTeacher(a, caio, teacher);
  openAlert(a, await addStudent(a, `Sumido ${id}`));

  // A aula de agora na frente, com o nome do professor dela, e a esquecida embaixo do botão.
  await asPerson(page, a, a.ownerEmail);
  const card = highlight(page);
  await expect(card).toContainText(`Infantil, com ${caio}, está acontecendo agora`);
  await expect(card).toContainText(`A aula de Adulto manhã das ${ended} ficou sem chamada.`);
  await expectNoHorizontalScroll(page);
  // O professor não recebe a esquecida do mestre.
  await asPerson(page, a, teacher);
  await expect(card).toContainText("Infantil está acontecendo agora");
  await expect(card).not.toContainText("sem chamada");

  psql(
    `update public.class_schedules set active = false where class_id = '${kids.id}' and academy_id = '${a.academyId}'`,
  );
  await asPerson(page, a, a.ownerEmail);
  await expect(card).toContainText(
    `A aula de Adulto manhã das ${ended} ficou sem chamada. Abra a chamada para registrar quem treinou.`,
  );
  await expectTapTarget(card.getByRole("link", { name: "Ver o aviso mais urgente" }));
  // O botão abre a chamada dela, e não a lista do dia.
  const openRollButton = card.getByRole("button", { name: /^Abrir chamada/ });
  await waitForHydration(openRollButton);
  await openRollButton.click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Adulto manhã");
});

test("o professor vê a aula de outro dia que ainda pode fazer, e até quando", async ({ page }) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const [lia, caio] = [`Lia Moura ${id}`, `Caio Ferraz ${id}`];
  const grid = await gridClass(a, "Feminino", { 1: "10:30" }, { instructorName: lia });
  await gridClass(a, "Do Caio", { 1: "10:30" }, { instructorName: caio });
  await startedLongAgo(a, grid);
  const teacher = await addMember(a, "instructor");
  linkTeacher(a, lia, teacher);
  await asPerson(page, a, teacher);
  await expect(highlight(page)).toContainText(
    /A aula de Feminino das 10:30 de [a-záç-]+, \d\d\/\d\d, ficou sem chamada\. Você pode fazer até .+ às 11:30\./,
  );
  await expect(highlight(page)).not.toContainText("Do Caio");
  await highlight(page).getByRole("link", { name: "Ver a aula" }).click();
  await expect(page.getByRole("region", { name: /^Aulas sem chamada/ })).toContainText("Feminino");
});

test("prontos para avaliação: uma linha em Ações, fora do destaque, e somem ao desligar", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const ready = [];
  for (const name of ["Mônica", "Breno", "Beatriz"])
    ready.push(await addStudent(a, `${name} ${id}`));
  readyAlerts(a, ready);
  const TEXT = "3 alunos cumprem os critérios de graduação.";

  await asPerson(page, a, a.ownerEmail);
  await expect(highlight(page)).toContainText(TEXT);
  await expect(highlight(page).getByRole("link", { name: /aviso/ })).toHaveCount(0);
  await expectTapTarget(highlight(page).getByRole("link", { name: "Ver a lista" }));

  await page.goto(`/app/${a.slug}/actions`);
  const main = page.locator("main");
  await expect(main).toContainText(`${TEXT} A avaliação é do mestre.`);
  await expect(main).toContainText("3 alunos prontos para avaliação.");
  await expect(main).not.toContainText(`Mônica ${id}`);
  await expectTapTarget(main.getByRole("link", { name: "Ver em Graduações" }));
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: /^Prontos para avaliação/ }).click();
  await expect(main).toContainText(`Mônica ${id}`);
  await expect(main.locator("[data-alert-id]")).toHaveCount(3);

  // Desligar, pela tela do dono, tira os abertos na hora; religar traz de volta.
  const toggle = async (on: boolean) => {
    await page.goto(`/app/${a.slug}/settings/actions`);
    const box = page.getByRole("checkbox", { name: /^Pronto para avaliação/ });
    await waitForHydration(box);
    await box.setChecked(on);
    await page.getByRole("button", { name: "Salvar prazos" }).click();
    await expect(page.getByText(/^Configuração salva/)).toBeVisible();
    // Salvar pede uma rodada nova, que fecharia estes, inventados: eles continuam abertos no banco, como os de verdade.
    holdRound(a);
    psql(
      `update public.alerts set status = 'open', closed_at = null, close_reason = null, evidence = null where academy_id = '${a.academyId}'`,
    );
    await page.goto(`/app/${a.slug}/actions`);
  };
  await toggle(false);
  await expect(main).toContainText("Nada pedindo ação agora.");
  await expect(main).not.toContainText("critérios de graduação");
  await page.goto(`/app/${a.slug}`);
  await expect(highlight(page)).toBeVisible();
  await expect(highlight(page)).not.toContainText("critérios de graduação");
  await toggle(true);
  await expect(main).toContainText(TEXT);
});

test("aviso de sumiço de quem tem aula da turma sem chamada: diz qual, com o caminho para fazer", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const grid = await gridClass(a, "Feminino", { 2: "10:30" });
  await startedLongAgo(a, grid);
  const [monica, vera] = [
    await addStudent(a, `Mônica Prestes ${id}`),
    await addStudent(a, `Vera ${id}`),
  ];
  await enroll(a, grid, monica);
  psql(
    `update public.class_enrollments set starts_on = current_date - 40 where student_id = '${monica}'`,
  );
  const [alert, other] = [openAlert(a, monica), openAlert(a, vera)];
  await asPerson(page, a, a.ownerEmail, "/actions");
  await expect(alertCard(page, alert)).toContainText(
    /A aula de Feminino de [a-záç-]+, \d\d\/\d\d, ficou sem chamada\. Antes de escrever, confira se Mônica treinou\./,
  );
  await expect(alertCard(page, other)).not.toContainText("sem chamada");
  await expectNoHorizontalScroll(page);
  const link = alertCard(page, alert).getByRole("link", { name: "Fazer a chamada" });
  await expectTapTarget(link);
  await link.click();
  await expect(page).toHaveURL(/\/attendance\?date=/);
  await expect(page.getByRole("button", { name: /^Abrir chamada/ }).first()).toBeVisible();
});

test("a busca de Alunos acha pelo nome e pelo telefone do responsável, com mil alunos, só nesta academia", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const [a, b] = [await createRollAcademy(id), await createRollAcademy(`${id}b`)];
  // 1.000 alunos: a Neide é mãe do 7, e 30 dividem o mesmo pai. Na vizinha, a mesma família.
  for (const [academy, count] of [
    [a, 1000],
    [b, 10],
  ] as const) {
    const at = `'${academy.academyId}'::uuid`;
    psql(`
      with me as (select created_by as id from public.academies where id = ${at}),
      father as (insert into public.guardians (academy_id, full_name, phone, email, created_by)
        select ${at}, 'João Paulo Reis', '5521977770000', 'joao@exemplo.test', id from me returning id),
      mother as (insert into public.guardians (academy_id, full_name, phone, email, created_by)
        select ${at}, 'Neide Conceição', '5521988887777', 'neide@exemplo.test', id from me returning id),
      kids as (insert into public.students (academy_id, full_name, birth_date, status, registration_number, enrolled_on,
          data_notice_version, data_notice_confirmed_by, created_by)
        select ${at}, 'Aluno Número ' || n, '1995-05-10', 'active', n, current_date, 'e2e-v1', me.id, me.id
          from generate_series(1, ${count}) n, me returning id, registration_number)
      insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
        select ${at}, kids.id, mother.id, 'mother'::public.guardian_relationship, true, me.id from kids, mother, me where registration_number = 7
        union all
        select ${at}, kids.id, father.id, 'father'::public.guardian_relationship, false, me.id from kids, father, me where registration_number between 101 and 130`);
  }
  const rows = page.locator("main").getByRole("listitem").filter({ hasText: "Matrícula" });
  const search = async (text: string) => {
    await page.getByLabel(/^Buscar pelo aluno/).fill(text);
    await page.getByRole("button", { name: "Buscar" }).click();
    await page.waitForURL((url) => url.searchParams.get("q") === text);
  };

  // O professor já vê o responsável na ficha: a busca vale para ele também.
  await asPerson(page, a, await addMember(a, "instructor"), "/students");
  for (const text of ["neide conceicao", "(21) 98888-7777"]) {
    await search(text);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Aluno Número 7");
    await expect(rows).toContainText("Responsável: Neide Conceição");
  }
  await expectNoHorizontalScroll(page);
  await search("joao paulo");
  await expect(page.getByText(/^30 alunos/)).toBeVisible();
  await expect(rows).toHaveCount(20);
  await page.getByRole("link", { name: "Próxima" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(rows).toHaveCount(10);
  await search("0007");
  await expect(rows).toHaveCount(1);
  await expect(rows).not.toContainText("Responsável");
});

/** A turma com aula hoje, a chamada aberta e um aluno sem marcação. */
async function openToday(a: RollAcademy, id: string, teacher: string) {
  const grid = await gridClass(a, "Adulto noite", { 0: "06:00" }, { instructorName: teacher });
  const student = await addStudent(a, `William ${id}`);
  await enroll(a, grid, student);
  return { grid, student, session: await openRoll(a.owner, grid, 0) };
}

test("o substituto fecha a chamada: a tela pergunta quem deu a aula, e um toque troca", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const [raul, caio] = [`Raul Andrade ${id}`, `Caio Ferraz ${id}`];
  const { session } = await openToday(a, id, raul);
  await gridClass(a, "Do Caio", { 3: "06:00" }, { instructorName: caio });
  const email = await addMember(a, "instructor");
  linkTeacher(a, caio, email);
  const teacherOf = async () =>
    ok(await a.owner.from("class_sessions").select("instructors(full_name)").eq("id", session))[0]!
      .instructors?.full_name;

  await asPerson(page, a, email, `/attendance/${session}`);
  const close = page.getByRole("button", { name: "Fechar chamada" });
  await waitForHydration(close);
  await close.click();
  await expect(page.getByText(`Quem deu esta aula? Ela está no nome de ${raul}.`)).toBeVisible();
  expect(await teacherOf()).toBe(raul);
  const mine = page.getByRole("button", { name: `Fui eu, ${caio}` });
  await expectTapTarget(mine);
  await expectNoHorizontalScroll(page);
  // A troca demora e falha: enquanto ela está no ar, fechar espera, e a falha não some.
  const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
  let fail = () => {};
  const failing = new Promise<void>((resolve) => (fail = resolve));
  await page.route(`**/attendance/${session}`, async (route) => {
    if (!route.request().headers()["next-action"]) return route.fallback();
    await failing;
    await route.abort();
  });
  await mine.click();
  await expect(page.getByText("Trocando o professor da aula.")).toBeVisible();
  await expect(confirm).toBeDisabled();
  fail();
  await expect(
    page.getByText(
      `Tente de novo ou feche assim mesmo. Fechando, a aula pode ficar no nome de ${raul}.`,
    ),
  ).toBeVisible();
  await expect(confirm).toBeEnabled();
  await expectNoHorizontalScroll(page);
  expect(await teacherOf()).toBe(raul);
  await page.unroute(`**/attendance/${session}`);
  await mine.click();
  const reply = page.getByText(`A aula ficou no nome de ${caio}.`);
  await expect(reply).toBeVisible();
  expect(await teacherOf()).toBe(caio);
  // A confirmação continua aberta, e a chamada fecha.
  await confirm.click();
  await expect(page.getByText(/^Chamada fechada\./).first()).toBeVisible();
  await expect(page.getByText(`Professor: ${caio}`)).toBeVisible();
});

test("a criança que ninguém conhece: da chamada ao cadastro, com o contato para passar ao mestre", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const { session } = await openToday(a, id, `Raul Andrade ${id}`);
  await asPerson(page, a, await addMember(a, "instructor"), `/attendance/${session}`);
  const add = page.getByRole("button", { name: "Incluir avulso" });
  await waitForHydration(add);
  await add.click();
  await page.getByLabel("Buscar aluno para incluir como avulso").fill("Kaique");
  const link = page.getByRole("link", { name: "Cadastrar como experimental" });
  await expectTapTarget(link);
  await expectNoHorizontalScroll(page);
  await link.click();
  await expect(page.getByRole("radio", { name: /^Veio experimentar/ })).toBeChecked();
  const name = page.getByLabel("Nome completo");
  await waitForHydration(name);
  await name.fill(`Kaique ${id}`);
  await page.getByLabel("Data de nascimento").fill("2018-05-10");
  await page.getByRole("checkbox", { name: /dados/i }).check();
  await page.getByRole("button", { name: "Cadastrar aluno" }).click();
  await expect(page.locator("[data-enrollment-receipt]")).toContainText(
    "Responsável. Passe ao mestre o nome e o telefone dele, para a academia ter a quem ligar.",
  );
  await expectNoHorizontalScroll(page);
});

test("remover da turma: quem já está presente hoje fica presente, e a tela não manda marcar Justificada", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const a = await createRollAcademy(id);
  const { grid, student, session } = await openToday(a, id, `Raul Andrade ${id}`);
  const remove = async (path: string, name: string | RegExp) => {
    await page.goto(`/app/${a.slug}${path}`);
    const button = page.getByRole("button", { name });
    await waitForHydration(button);
    await button.click();
  };
  const [record, list] = [`/students/${student}`, `/classes/${grid.id}`];
  await asPerson(page, a, a.ownerEmail);
  for (const [path, name] of [
    [record, "Remover da turma Adulto noite"],
    [list, /^Remover da turma: William/],
  ] as const) {
    await remove(path, name);
    await expect(page.getByText(/antes de fechar, marque Justificada\./)).toBeVisible();
  }
  ok(
    await a.owner.rpc("record_attendance", {
      p_session_id: session,
      p_entries: [{ student_id: student, status: "present" }],
    }),
  );
  for (const [path, name] of [
    [record, "Remover da turma Adulto noite"],
    [list, /^Remover da turma: William/],
  ] as const) {
    await remove(path, name);
    await expect(page.getByText(/A presença de hoje fica\./)).toBeVisible();
    await expect(page.getByText(/Justificada/)).toHaveCount(0);
  }
});

test("Certificados diz que grau não gera certificado, até a BeltFlow ligar a opção", async ({
  page,
}) => {
  const a = await createRollAcademy(uniqueSuffix());
  const TEXT =
    "Esta academia emite certificado só na troca de faixa. Quem quiser o de grau pede em Fale com a BeltFlow.";
  await asPerson(page, a, a.ownerEmail, "/graduation/certificates");
  await expect(page.getByText(TEXT)).toBeVisible();
  await expectNoHorizontalScroll(page);
  psql(`update public.academies set degree_certificates = true where id = '${a.academyId}'`);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Certificados", level: 1 })).toBeVisible();
  await expect(page.getByText(TEXT)).toHaveCount(0);
});

test("aprovado um grau, a ficha diz que ele não gera certificado; na troca de faixa, não", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const owner = await supabaseAs(DEMO.owner, DEMO_PASSWORD);
  const [degree, belt] = [
    await graduatedStudent(owner, `Grau ${id}`, { to: { belt: "white", degree: 1 } }),
    await graduatedStudent(owner, `Faixa ${id}`),
  ];
  const record = (studentId: string) => `/app/academia-demo/students/${studentId}`;
  const notice = page.getByText(/^Graduação aprovada\./);
  await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: record(degree.studentId) });
  await page.goto(`${record(degree.studentId)}?graduacao=aprovada`);
  await expect(notice).toContainText(
    "Esta academia emite certificado só na troca de faixa. Quem quiser o de grau pede em Fale com a BeltFlow.",
  );
  await expectNoHorizontalScroll(page);
  await page.goto(`${record(belt.studentId)}?graduacao=aprovada`);
  await expect(notice).toBeVisible();
  await expect(notice).not.toContainText("certificado");
});
