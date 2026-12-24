import { expect, type Page, test } from "./fixtures";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

import {
  card,
  confirmEmail,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectNotFound,
  expectTapTarget,
  PASSWORD,
  signIn,
  SUPER_ADMIN,
  supabaseAnon,
  supabaseAs,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  openAppMenu,
} from "./helpers";

// Sprint 04 — graduação (plano, seção 8, lista do Playwright; critérios A1, A4, A5, A7, A8, A10).
//
// Re-executável sem `npm run db:reset`: cada teste cria os PRÓPRIOS alunos (nome com o sufixo da
// execução) e os arquiva no fim (afterEach), e arquivado sai das listas e do card do início. Na
// Academia Demo nenhum critério é salvo (só lido): a mudança de critério roda numa academia criada
// pelo próprio teste. Alunos do seed só são lidos (Marco Marrom, para os avisos do aprovador). A
// marca "Aprova graduações" do demo.professor@ é ligada e desligada no mesmo teste, e o afterEach
// desliga de novo pela API se o teste parar no meio.

type Client = SupabaseClient<Database>;
type BeltColor = Database["public"]["Enums"]["belt_color"];
type BeltTrack = Database["public"]["Enums"]["belt_track"];

/** Academia Demo do seed. */
const DEMO_ACADEMY_ID = "d0000000-0000-4000-8000-000000000001";
/** Professor com a marca "Aprova graduações" no seed ("Professora Convidada (teste)", preta 1º grau). */
const APPROVER = "demo.aprovador@beltflow.test";
/** demo.professor@ do seed (sem a marca). */
const PROFESSOR_USER_ID = "b0000000-0000-4000-8000-000000000003";
const PROFESSOR_NAME = "Professor Demo (teste)";
/** Marrom com 4 graus pronto para a preta (matrícula 33). */
const MARCO_REGISTRATION = 33;

const APPROVER_BLACK_WARNING =
  "A IBJJF pede pelo menos 2 graus na preta para promover à faixa preta. Você tem menos de 2 graus registrados no BeltFlow.";
const APPROVER_BELOW_BLACK_WARNING =
  "A IBJJF pede faixa preta filiado para aprovar a filiação. Sua faixa registrada no BeltFlow está abaixo da preta.";
const NOT_REVIEWED_TEXT = "A confirmar pelo mestre.";
const JUSTIFICATION_ERROR = "Escreva a justificativa (de 10 a 500 caracteres)";

// ------------------------------------------------------------------------------------- datas

/** Soma meses a uma data AAAA-MM-DD (no fim do mês, fica no último dia). */
function addMonthsIso(isoDate: string, months: number): string {
  const [y = 0, m = 1, d = 1] = isoDate.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/** "2026-12-18" → "18/12/2026". */
function formatDateBR(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

// ------------------------------------------------------------------- alunos e faixas pela API

/** Alunos criados pelo teste em andamento: o afterEach arquiva todos (mesmo se o teste falhar). */
const createdStudents: { client: () => Promise<Client>; id: string }[] = [];
/** Vínculos com a marca ligada pelo teste: o afterEach desliga de novo. */
const approverMarksToClear: string[] = [];

test.afterEach(async () => {
  for (const membershipId of approverMarksToClear.splice(0)) {
    const owner = await supabaseAs(DEMO.owner);
    const { error } = await owner.rpc("set_graduation_approver", {
      p_membership_id: membershipId,
      p_allowed: false,
    });
    expect(error).toBeNull();
  }
  for (const { client, id } of createdStudents.splice(0)) {
    const owner = await client();
    const { error } = await owner.rpc("set_student_archived", {
      p_student_id: id,
      p_archived: true,
    });
    expect(error).toBeNull();
  }
});

/** Cadastra um aluno adulto ativo (pela RPC, como o app) e registra para arquivar no fim. */
async function createStudent(
  owner: Client,
  opts: {
    academyId?: string;
    name: string;
    belt: BeltColor | null;
    degree?: number;
    birthDate?: string;
    /** Padrão: ativo. Menor de idade ativo pede responsável; experimental, não. */
    status?: Database["public"]["Enums"]["student_status"];
    /** Como obter de novo o cliente do dono para arquivar no fim. */
    ownerClient?: () => Promise<Client>;
  },
): Promise<string> {
  const { data, error } = await owner.rpc("create_student", {
    p_academy_id: opts.academyId ?? DEMO_ACADEMY_ID,
    p_full_name: opts.name,
    p_birth_date: opts.birthDate ?? "1992-04-15",
    p_email: null as unknown as string,
    p_phone: null as unknown as string,
    p_status: opts.status ?? "active",
    p_enrolled_on: todayInAcademy(),
    p_declared_belt: opts.belt as BeltColor,
    p_declared_degree: (opts.degree ?? 0) as number,
    p_notice_version: "e2e-v1",
  });
  expect(error, error?.message).toBeNull();
  const id = data as string;
  createdStudents.push({ client: opts.ownerClient ?? (() => supabaseAs(DEMO.owner)), id });
  return id;
}

/** Id da faixa (belt_levels) de uma trilha na academia. */
async function levelId(
  client: Client,
  academyId: string,
  track: BeltTrack,
  belt: BeltColor,
): Promise<string> {
  const { data: system, error: systemError } = await client
    .from("belt_systems")
    .select("id")
    .eq("academy_id", academyId)
    .eq("track", track)
    .single();
  expect(systemError, systemError?.message).toBeNull();
  const { data, error } = await client
    .from("belt_levels")
    .select("id")
    .eq("system_id", system!.id)
    .eq("belt", belt)
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id;
}

/** Argumentos de confirm_starting_belt (faixa atual = ponto de partida). */
function confirmArgs(studentId: string, level: string, degree: number, beltSince: string) {
  return {
    p_student_id: studentId,
    p_level_id: level,
    p_degree: degree,
    p_belt_since: beltSince,
    p_degree_since: null as unknown as string,
    p_prior_kids_belt: null as unknown as BeltColor,
    p_notes: null as unknown as string,
    p_justification: null as unknown as string,
  };
}

/** Argumentos de approve_graduation. */
function approveArgs(
  studentId: string,
  level: string,
  degree: number,
  graduatedOn: string,
  justification: string | null = null,
) {
  return {
    p_student_id: studentId,
    p_level_id: level,
    p_degree: degree,
    p_graduated_on: graduatedOn,
    p_official_exceptions: [] as string[],
    p_notes: null as unknown as string,
    p_justification: justification as string,
  };
}

/** Confirma a faixa atual de um aluno pela API (como aprovador). */
async function confirmBelt(
  approver: Client,
  academyId: string,
  studentId: string,
  track: BeltTrack,
  belt: BeltColor,
  degree: number,
  beltSince: string,
) {
  const level = await levelId(approver, academyId, track, belt);
  const { error } = await approver.rpc(
    "confirm_starting_belt",
    confirmArgs(studentId, level, degree, beltSince),
  );
  expect(error, error?.message).toBeNull();
}

/** Id de um aluno do seed pela matrícula. */
async function seedStudentId(client: Client, registration: number): Promise<string> {
  const { data, error } = await client
    .from("students")
    .select("id")
    .eq("academy_id", DEMO_ACADEMY_ID)
    .eq("registration_number", registration)
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id;
}

// -------------------------------------------------------------------------------- telas

const studentUrl = (id: string, base = DEMO_BASE) => `${base}/students/${id}`;
const graduationUrl = (base = DEMO_BASE) => `${base}/graduation`;
const approveUrl = (id: string, base = DEMO_BASE) => `${base}/graduation/${id}/approve`;
const confirmUrl = (id: string, base = DEMO_BASE) => `${base}/graduation/${id}/confirm`;

/** Entra com outra pessoa (sem depender do botão "Sair", que no celular fica no menu). */
async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.context().clearCookies();
  await signIn(page, email, password);
}

/** Lista da tela Graduação (seção com o título da lista e a contagem de alunos). */
function listRegion(page: Page, title: string) {
  return page.getByRole("region", { name: new RegExp(`^${title}`) });
}

/** Cartão de um aluno numa lista da tela Graduação. */
function studentCard(page: Page, list: string, name: string) {
  return listRegion(page, list)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
}

/** Seção "Graduação" da ficha do aluno. */
function graduationSection(page: Page) {
  return card(page, "Graduação");
}

/** No celular, a tela de 375 px: sem rolagem horizontal. */
async function atPhoneWidth(page: Page, isMobile: boolean) {
  if (isMobile) await page.setViewportSize({ width: 375, height: 812 });
}

// ======================================================================================

test.describe("Sprint 04 — critérios numa academia criada pelo teste", () => {
  test("o dono salva o critério de uma trilha: a lista muda e o aviso 'a confirmar' some", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(120_000);
    const id = uniqueSuffix();
    const slug = `graduacao-e2e-${id}`;
    const base = `/app/${slug}`;
    const ownerEmail = `mestre-grad-${id}@beltflow.test`;
    const studentName = `E2E Grad Criterio ${id}`;

    // 1. Super Admin cria a academia (create_academy, como a tela da plataforma) e o dono aceita o
    //    convite depois de criar a conta e confirmar o e-mail (Mailpit).
    const admin = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const created = await admin.rpc("create_academy", {
      p_name: `Academia Graduação E2E ${id}`,
      p_slug: slug,
      p_owner_email: ownerEmail,
    });
    expect(created.error, created.error?.message).toBeNull();
    const academyId = created.data![0]!.academy_id;
    const token = created.data![0]!.invitation_token;

    const anon = supabaseAnon();
    const signUp = await anon.auth.signUp({
      email: ownerEmail,
      password: PASSWORD,
      options: { data: { full_name: `Mestre Graduação ${id}` } },
    });
    expect(signUp.error, signUp.error?.message).toBeNull();
    await confirmEmail(ownerEmail);

    const ownerClient = () => supabaseAs(ownerEmail, PASSWORD);
    const owner = await ownerClient();
    const accepted = await owner.rpc("accept_invitation", { p_token: token });
    expect(accepted.error, accepted.error?.message).toBeNull();

    // A academia nova nasce com as duas trilhas do padrão, cada uma "a confirmar" (A1).
    const { data: systems } = await owner
      .from("belt_systems")
      .select("track, reviewed_at")
      .eq("academy_id", academyId);
    expect(systems?.map((s) => [s.track, s.reviewed_at]).sort()).toEqual([
      ["adults", null],
      ["kids", null],
    ]);

    // 2. Ficha de professor com faixa para o dono (aprovador) e um aluno adulto na branca há
    //    3 anos: sem critério de tempo na trilha adulta, a faixa azul fica "sem critério definido".
    const { data: membership } = await owner
      .from("academy_memberships")
      .select("id")
      .eq("academy_id", academyId)
      .eq("role", "owner")
      .single();
    const instructor = await owner.rpc("save_instructor", {
      p_academy_id: academyId,
      p_instructor_id: null as unknown as string,
      p_full_name: `Mestre Graduação ${id}`,
      p_belt: "black",
      p_degree: 3,
      p_membership_id: membership!.id,
      p_active: true,
    });
    expect(instructor.error, instructor.error?.message).toBeNull();
    const studentId = await createStudent(owner, {
      academyId,
      name: studentName,
      belt: "white",
      degree: 0,
      birthDate: "1990-05-10",
      ownerClient,
    });
    await confirmBelt(
      owner,
      academyId,
      studentId,
      "adults",
      "white",
      0,
      addMonthsIso(todayInAcademy(), -36),
    );

    // 3. Na tela: o aviso "a confirmar" e o aluno na lista "Sem critério definido".
    await loginAs(page, ownerEmail, PASSWORD);
    await atPhoneWidth(page, isMobile);
    await page.goto(graduationUrl(base));
    await expect(page.getByRole("heading", { level: 1, name: "Graduações" })).toBeVisible();
    const notice = page.getByRole("status").filter({ hasText: NOT_REVIEWED_TEXT });
    await expect(notice).toBeVisible();
    await expect(studentCard(page, "Sem critério definido", studentName)).toBeVisible();
    await expect(listRegion(page, "Prontos para avaliação")).toContainText(
      "Nenhum aluno pronto para avaliação agora.",
    );
    if (isMobile) await expectNoHorizontalScroll(page);

    // 4. Critérios: a trilha adulta com 12 meses na branca antes da azul.
    await notice.getByRole("link", { name: "Ver critérios" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/graduation/rules$`));
    await page.getByRole("tab", { name: "Adulto" }).click();
    const adults = page.getByRole("tabpanel", { name: "Adulto" });
    const kids = page.getByRole("tabpanel", { name: "Infantil", includeHidden: true });
    await expect(adults.getByRole("status").filter({ hasText: NOT_REVIEWED_TEXT })).toBeVisible();
    const white = adults.getByRole("group", { name: "Faixa 1", exact: true });
    const months = white.getByLabel("Tempo nesta faixa antes da próxima (meses)");
    await waitForHydration(months);
    await months.fill("12");
    await expect(adults.getByText("Há alterações ainda não salvas.")).toBeVisible();
    await adults.getByRole("button", { name: "Salvar critérios" }).click();
    // Salvou: o aviso da trilha adulta some; o da infantil continua (ainda não revisada).
    await expect(adults.getByText("Há alterações ainda não salvas.")).toHaveCount(0);
    await expect(adults.getByText(NOT_REVIEWED_TEXT)).toHaveCount(0);
    await expect(kids.getByText(NOT_REVIEWED_TEXT)).toHaveCount(1);
    await page.reload();
    await page.getByRole("tab", { name: "Adulto" }).click();
    await expect(
      page.getByRole("tabpanel", { name: "Adulto" }).getByText(NOT_REVIEWED_TEXT),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole("tabpanel", { name: "Adulto" })
        .getByRole("group", { name: "Faixa 1", exact: true })
        .getByLabel("Tempo nesta faixa antes da próxima (meses)"),
    ).toHaveValue("12");
    if (isMobile) await expectNoHorizontalScroll(page);

    // Com a infantil salva como está, a tela Graduação deixa de mostrar o aviso.
    await page.getByRole("tab", { name: "Infantil" }).click();
    const kidsPanel = page.getByRole("tabpanel", { name: "Infantil" });
    await waitForHydration(kidsPanel.getByRole("button", { name: "Salvar critérios" }));
    // Na tela mais estreita (320 px), os botões da sugestão quebram a linha e cabem no cartão.
    if (isMobile) {
      const size = page.viewportSize()!;
      await page.setViewportSize({ width: 320, height: size.height });
      await expectNoHorizontalScroll(page);
      await page.setViewportSize(size);
    }
    await kidsPanel.getByRole("button", { name: "Salvar critérios" }).click();
    await expect(kidsPanel.getByText(NOT_REVIEWED_TEXT)).toHaveCount(0);

    // 5. A lista mudou: o aluno está pronto para avaliação, pelo critério da academia.
    await page.goto(graduationUrl(base));
    await expect(page.getByRole("status").filter({ hasText: NOT_REVIEWED_TEXT })).toHaveCount(0);
    const ready = studentCard(page, "Prontos para avaliação", studentName);
    await expect(ready).toBeVisible();
    await expect(ready).toContainText("Faixa azul");
    await expect(ready).toContainText("Tempo nesta faixa: 36 meses, mínimo 12 (academia)");
    await expect(listRegion(page, "Sem critério definido")).toContainText(
      "Nenhum aluno sem critério definido.",
    );

    const { data: reviewed } = await owner
      .from("belt_systems")
      .select("track, reviewed_at")
      .eq("academy_id", academyId);
    expect(reviewed?.every((s) => s.reviewed_at !== null)).toBe(true);
  });
});

test.describe("Sprint 04 — critérios da Academia Demo (só leitura)", () => {
  test("o professor lê os critérios sem poder salvar", async ({ page, isMobile }) => {
    await loginAs(page, DEMO.instructor);
    await atPhoneWidth(page, isMobile);
    await page.goto(`${DEMO_BASE}/graduation/rules`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Critérios de graduação" }),
    ).toBeVisible();
    await expect(page.getByText("Só o dono muda os critérios.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar critérios" })).toHaveCount(0);
    const kids = page.getByRole("tabpanel", { name: "Infantil" });
    await expect(kids.getByText("Regra da IBJJF (não muda)").first()).toBeVisible();
    await page.getByRole("tab", { name: "Adulto" }).click();
    await expect(
      page.getByRole("tabpanel", { name: "Adulto" }).getByText("Regra da IBJJF (não muda)").first(),
    ).toBeVisible();
    if (isMobile) await expectNoHorizontalScroll(page);
  });
});

test.describe("Sprint 04 — aprovação no celular", () => {
  test("o aprovador confirma a faixa e aprova um passo, com a confirmação, em 375 px", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(90_000);
    const id = uniqueSuffix();
    const name = `E2E Grad Celular ${id}`;
    const today = todayInAcademy();
    const beltSince = addMonthsIso(today, -26);
    const owner = await supabaseAs(DEMO.owner);
    const studentId = await createStudent(owner, { name, belt: "blue", degree: 2 });

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);

    // Lista: o aluno está em "Faixa a confirmar", com a faixa declarada e o botão de confirmar.
    await page.goto(`${graduationUrl()}?q=${encodeURIComponent(name)}`);
    const toConfirm = studentCard(page, "Faixa a confirmar", name);
    await expect(toConfirm).toContainText("Azul, 2º grau");
    await expect(toConfirm).toContainText("declarada");
    const confirmLink = toConfirm.getByRole("link", { name: `Confirmar faixa atual de ${name}` });
    if (isMobile) {
      await expectNoHorizontalScroll(page);
      await expectTapTarget(confirmLink);
    }
    await confirmLink.click();
    await expect(page).toHaveURL(new RegExp(`${confirmUrl(studentId)}$`));

    // Confirmar faixa: trilha, faixa e grau vêm da declarada; falta a data.
    const since = page.getByLabel("Na faixa desde");
    await waitForHydration(since);
    await expect(page.getByLabel("Trilha")).toHaveValue("adults");
    await expect(page.getByLabel("Faixa", { exact: true })).toHaveValue(
      await levelId(owner, DEMO_ACADEMY_ID, "adults", "blue"),
    );
    await expect(page.getByLabel("Grau", { exact: true })).toHaveValue("2");
    await since.fill(beltSince);
    if (isMobile) await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Confirmar faixa atual" }).click();
    // Passo de confirmação, com a frase do que vai ser registrado.
    await expect(
      page.getByText(`${name}: faixa atual Azul, 2º grau, desde ${formatDateBR(beltSince)}.`),
    ).toBeVisible();
    const finalConfirm = page.getByRole("button", { name: "Confirmar faixa atual" });
    if (isMobile) await expectTapTarget(finalConfirm);
    await finalConfirm.click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(studentId)}#graduacao$`));
    // A volta diz que gravou, na própria seção, e o aviso não fica no endereço.
    const confirmed = graduationSection(page).getByText("Faixa atual confirmada.");
    await expect(confirmed).toBeInViewport();

    // Ficha: faixa atual confirmada (sem "declarada") e o ponto de partida no histórico.
    const section = graduationSection(page);
    await expect(section).toContainText("Faixa confirmada (ponto de partida)");
    await expect(section).toContainText(`desde ${formatDateBR(beltSince)}`);
    await expect(section.getByText("declarada")).toHaveCount(0);

    // Aprovar: o passo pronto (roxa, 26 de 24 meses) vem escolhido; sem justificativa.
    await section.getByRole("link", { name: "Aprovar graduação" }).click();
    await expect(page).toHaveURL(new RegExp(`${approveUrl(studentId)}$`));
    const destination = page.getByLabel("Destino");
    await waitForHydration(destination);
    await expect(destination.locator("option:checked")).toHaveText(
      "Faixa roxa (pronto para avaliação)",
    );
    await expect(
      page.getByText("Tempo nesta faixa: 26 meses, mínimo 24 (IBJJF)").first(),
    ).toBeVisible();
    await expect(page.getByLabel("Justificativa")).toHaveCount(0);
    if (isMobile) await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(
      page.getByText(`${name} passa de Azul, 2º grau, para Roxa em ${formatDateBR(today)}.`),
    ).toBeVisible();
    const finalApprove = page.getByRole("button", { name: "Aprovar graduação" });
    if (isMobile) await expectTapTarget(finalApprove);
    await finalApprove.click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(studentId)}#graduacao$`));
    await expect(graduationSection(page).getByText(/^Graduação aprovada\./)).toBeInViewport();

    // A faixa atual é a mesma no cabeçalho, na seção e na lista (A8).
    await expect(page.getByRole("main").getByText("Roxa", { exact: true }).first()).toBeVisible();
    await expect(graduationSection(page)).toContainText(
      "Aprovada por Professora Convidada (teste)",
    );
    await page.goto(`${graduationUrl()}?q=${encodeURIComponent(name)}`);
    await expect(
      page.getByRole("listitem").filter({ hasText: name }).getByText("Roxa", { exact: true }),
    ).toBeVisible();
    const { data: belts } = await owner.rpc("student_belts", { p_academy_id: DEMO_ACADEMY_ID });
    expect(belts?.find((b) => b.student_id === studentId)).toMatchObject({
      track: "adults",
      belt: "purple",
      degree: 0,
    });
    if (isMobile) await expectNoHorizontalScroll(page);
  });
});

test.describe("Sprint 10d — conferir faixas", () => {
  test("a aprovadora confirma a faixa de vários alunos de uma vez, só depois da frase final", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(120_000);
    const id = uniqueSuffix();
    const today = todayInAcademy();
    const blueSince = addMonthsIso(today, -18);
    const purpleSince = addMonthsIso(today, -30);
    const purpleDegree = addMonthsIso(today, -8);
    const owner = await supabaseAs(DEMO.owner);
    // "Aa" deixa os três no começo da lista (vem por nome, 20 por página).
    const blueName = `Aa E2E Grad Lote Azul ${id}`;
    const purpleName = `Aa E2E Grad Lote Roxa ${id}`;
    const blackName = `Aa E2E Grad Lote Preta ${id}`;
    const blue = await createStudent(owner, { name: blueName, belt: "blue", degree: 0 });
    const purple = await createStudent(owner, { name: purpleName, belt: "purple", degree: 2 });
    // Preta aos 18 anos: a IBJJF pede 19, então precisa de justificativa e não entra no lote.
    const black = await createStudent(owner, {
      name: blackName,
      belt: "black",
      degree: 0,
      birthDate: `${Number(today.slice(0, 4)) - 18}-01-01`,
    });

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(graduationUrl());
    await page.locator("#a-confirmar").getByRole("link", { name: "Conferir faixas" }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/graduation/confirm$`));
    await expect(page.getByRole("heading", { name: "Conferir faixas", level: 1 })).toBeVisible();

    const main = page.getByRole("main");
    const row = (studentId: string) => page.locator(`li[data-student-id="${studentId}"]`);
    const mark = (studentId: string) => row(studentId).getByRole("checkbox");
    const since = (studentId: string) => row(studentId).getByLabel(/^Na faixa desde/);
    const degreeSince = (studentId: string) => row(studentId).getByLabel(/^Último grau em/);
    const review = page.getByRole("button", { name: "Confirmar marcados" });
    await waitForHydration(mark(blue));

    // Nada vem marcado, a data que falta não é inventada e não existe "marcar todos".
    await expect(main.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await expect(main.getByText(/marcar todos/i)).toHaveCount(0);
    await expect(since(blue)).toHaveValue("");
    await expect(degreeSince(blue)).toHaveCount(0);
    await review.click();
    await expect(main.getByText("Marque pelo menos um aluno.")).toBeVisible();

    // Quem precisa de justificativa não tem caixa: o caminho é a página do aluno.
    await expect(mark(black)).toHaveCount(0);
    await expect(row(black)).toContainText("Fora da regra da IBJJF");
    const withReason = row(black).getByRole("link", { name: /^Confirmar com justificativa/ });
    await expect(withReason).toHaveAttribute("href", `${confirmUrl(black)}?lista=1`);

    // Data faltando, no futuro e grau antes da faixa: a tela aponta o campo e não abre a frase.
    await mark(blue).check();
    await mark(purple).check();
    await expect(main.getByText("2 alunos marcados")).toBeVisible();
    await since(purple).fill(purpleSince);
    await degreeSince(purple).fill(addMonthsIso(purpleSince, -1));
    await review.click();
    await expect(row(blue)).toContainText("Informe desde quando o aluno está nesta faixa.");
    await expect(row(purple)).toContainText(
      "O último grau não pode ser antes da entrada na faixa.",
    );
    await expect(since(blue)).toBeFocused();
    const finalStep = page.getByRole("form", {
      name: "Você vai confirmar a faixa atual de 2 alunos.",
    });
    await expect(finalStep).toHaveCount(0);
    if (isMobile) await expectNoHorizontalScroll(page);

    await since(blue).fill(blueSince);
    await degreeSince(purple).fill(purpleDegree);
    await review.click();
    await expect(finalStep).toBeVisible();
    await expect(finalStep).toContainText("O registro não pode ser editado.");

    // Voltar não grava, e o que foi marcado e digitado continua, mesmo indo à ficha e voltando.
    await finalStep.getByRole("button", { name: "Voltar" }).click();
    await expect(finalStep).toHaveCount(0);
    await row(blue).getByRole("link", { name: blueName }).click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(blue)}$`));
    await expect(graduationSection(page)).toContainText("declarada");
    await page.goBack();
    await waitForHydration(mark(blue));
    await expect(mark(blue)).toBeChecked();
    await expect(since(blue)).toHaveValue(blueSince);
    await expect(degreeSince(purple)).toHaveValue(purpleDegree);

    await review.click();
    const confirm = finalStep.getByRole("button", { name: "Confirmar 2 faixas" });
    if (isMobile) {
      await expectNoHorizontalScroll(page);
      await expectTapTarget(confirm);
    }
    await confirm.click();
    await expect(
      main.getByRole("status").filter({ hasText: "2 faixas confirmadas." }),
    ).toBeVisible();
    await expect(row(blue)).toHaveCount(0);
    await expect(row(purple)).toHaveCount(0);
    await expect(row(black)).toBeVisible();

    // O registro é o mesmo da página individual: ponto de partida, com as datas digitadas.
    await page.goto(studentUrl(purple));
    const section = graduationSection(page);
    await expect(section).toContainText("Faixa confirmada (ponto de partida)");
    await expect(section).toContainText(`desde ${formatDateBR(purpleSince)}`);
    await expect(section.getByText("declarada")).toHaveCount(0);
    const { data: belts } = await owner.rpc("student_belts", { p_academy_id: DEMO_ACADEMY_ID });
    expect(belts?.find((b) => b.student_id === blue)).toMatchObject({ belt: "blue", degree: 0 });
    expect(belts?.find((b) => b.student_id === purple)).toMatchObject({
      belt: "purple",
      degree: 2,
    });

    // Quem abre a página individual pela lista volta para a lista.
    await page.goto(`${DEMO_BASE}/graduation/confirm`);
    await withReason.click();
    await expect(page).toHaveURL(new RegExp(`${confirmUrl(black)}\\?lista=1$`));
    await page.getByRole("link", { name: "Conferir faixas" }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/graduation/confirm`));
  });

  /** Locadores da lista "Conferir faixas". */
  function startingBelts(page: Page) {
    const row = (studentId: string) => page.locator(`li[data-student-id="${studentId}"]`);
    return {
      main: page.getByRole("main"),
      row,
      mark: (studentId: string) => row(studentId).getByRole("checkbox"),
      since: (studentId: string) => row(studentId).getByLabel(/^Na faixa desde/),
      review: page.getByRole("button", { name: "Confirmar marcados" }),
      confirm: page.getByRole("button", { name: /^Confirmar \d+ faixas?$/ }),
    };
  }

  test("o segundo de dois toques rápidos não grava: a frase final continua aberta", async ({
    page,
    isMobile,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const student = await createStudent(owner, {
      name: `Aa E2E Grad Lote Toque ${uniqueSuffix()}`,
      belt: "blue",
    });
    const recorded = async () => {
      const { data, error } = await owner
        .from("graduations")
        .select("id")
        .eq("student_id", student);
      expect(error, error?.message).toBeNull();
      return data?.length;
    };

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(`${DEMO_BASE}/graduation/confirm`);
    const { main, row, mark, since, review, confirm } = startingBelts(page);
    await waitForHydration(mark(student));
    await mark(student).check();
    await since(student).fill(addMonthsIso(todayInAcademy(), -12));

    // O passo final abre no lugar do botão tocado, então o segundo toque cai no botão que grava. Os
    // dois saem de dentro da página: o intervalo não depende da velocidade da máquina.
    await review.evaluate(async (button: HTMLElement) => {
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
      document.querySelector<HTMLElement>('main form button[type="submit"]')?.click();
    });
    await expect(
      page.getByRole("form", { name: "Você vai confirmar a faixa atual de 1 aluno." }),
    ).toBeVisible();
    // Com a frase na tela, o botão liga sozinho.
    await expect(confirm).toBeEnabled();
    expect(await recorded()).toBe(0);

    await confirm.click();
    await expect(main.getByRole("status").filter({ hasText: "1 faixa confirmada." })).toBeVisible();
    await expect(row(student)).toHaveCount(0);
    expect(await recorded()).toBe(1);
  });

  test("outra pessoa já confirmou um dos marcados: só ele sai da lista, e o resto grava em seguida", async ({
    page,
    isMobile,
  }) => {
    const id = uniqueSuffix();
    const beltSince = addMonthsIso(todayInAcademy(), -12);
    const owner = await supabaseAs(DEMO.owner);
    const gone = await createStudent(owner, { name: `Aa E2E Grad Lote Sai ${id}`, belt: "blue" });
    const kept = await createStudent(owner, { name: `Aa E2E Grad Lote Fica ${id}`, belt: "blue" });

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(`${DEMO_BASE}/graduation/confirm`);
    const { main, row, mark, since, review, confirm } = startingBelts(page);
    await waitForHydration(mark(kept));
    for (const student of [gone, kept]) {
      await mark(student).check();
      await since(student).fill(beltSince);
    }
    // Com a lista aberta, o dono confirma um dos dois pela página do aluno.
    await confirmBelt(owner, DEMO_ACADEMY_ID, gone, "adults", "blue", 0, beltSince);

    await review.click();
    await confirm.click();
    await expect(
      main.getByRole("alert").filter({
        hasText:
          "Nada foi gravado agora. 1 aluno já estava confirmado e saiu da lista. Confirme de novo quem continua marcado.",
      }),
    ).toBeVisible();
    await expect(row(gone)).toHaveCount(0);
    await expect(mark(kept)).toBeChecked();
    await expect(since(kept)).toHaveValue(beltSince);
    if (isMobile) await expectNoHorizontalScroll(page);

    await review.click();
    await expect(confirm).toHaveText("Confirmar 1 faixa");
    await confirm.click();
    await expect(main.getByRole("status").filter({ hasText: "1 faixa confirmada." })).toBeVisible();
    await expect(row(kept)).toHaveCount(0);
  });

  test("quem não aprova não vê o botão nem abre a página", async ({ page, isMobile }) => {
    await loginAs(page, DEMO.instructor);
    await atPhoneWidth(page, isMobile);
    await page.goto(graduationUrl());
    await expect(page.getByRole("heading", { name: "Graduações", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Conferir faixas" })).toHaveCount(0);
    await page.goto(`${DEMO_BASE}/graduation/confirm`);
    await expectNotFound(page);
  });
});

test.describe("Sprint 04 — justificativa e data passada", () => {
  test("fora da regra da IBJJF pede justificativa, e o selo fica no histórico", async ({
    page,
    isMobile,
  }) => {
    const id = uniqueSuffix();
    const name = `E2E Grad Fora ${id}`;
    const today = todayInAcademy();
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const studentId = await createStudent(owner, { name, belt: "blue", degree: 0 });
    // Azul há 10 meses: a roxa ainda não (10 de 24 meses, IBJJF).
    await confirmBelt(
      approver,
      DEMO_ACADEMY_ID,
      studentId,
      "adults",
      "blue",
      0,
      addMonthsIso(today, -10),
    );

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(approveUrl(studentId));
    const destination = page.getByLabel("Destino");
    await waitForHydration(destination);
    const degree = page.getByLabel("Grau", { exact: true });

    // Grau diferente do sugerido (pula o 1º): a tela não prevê os selos; sem justificativa, o
    // banco recusa (justification_required) e o formulário abre o campo sem perder o que foi
    // escolhido.
    await destination.selectOption({ label: "1º grau na azul (sem critério definido)" });
    await degree.selectOption("2");
    // O campo aparece, sem "obrigatória": quem decide é o banco.
    await expect(page.getByText("Este não é o passo calculado para essa data.")).toBeVisible();
    await expect(page.getByLabel("Justificativa (obrigatória)")).toHaveCount(0);
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(page.locator("#field-justification-error")).toContainText(JUSTIFICATION_ERROR);
    await expect(page.getByLabel("Justificativa (obrigatória)")).toBeVisible();
    await expect(destination.locator("option:checked")).toHaveText(
      "1º grau na azul (sem critério definido)",
    );
    await expect(degree).toHaveValue("2");

    await destination.selectOption({ label: "Faixa roxa (ainda não)" });
    // Prévia: o selo "Fora da regra da IBJJF", com o motivo, e o campo da justificativa.
    await expect(page.getByText("Este passo sai com o selo:")).toBeVisible();
    await expect(page.getByText("Fora da regra da IBJJF", { exact: true })).toBeVisible();
    await expect(page.getByText("Idade, tempo ou ordem oficial não cumpridos.")).toBeVisible();
    const justification = page.getByLabel("Justificativa (obrigatória)");
    await expect(justification).toBeVisible();

    // Fora da regra, a confirmação não abre sem a justificativa (de 10 a 500 caracteres).
    await justification.fill("curta");
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(page.locator("#field-justification-error")).toContainText(
      "Escreva a justificativa (de 10 a 500 caracteres)",
    );
    await expect(page.getByText(`${name} passa de`)).toHaveCount(0);
    await expect(justification).toBeFocused();
    await justification.fill("");
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(page.locator("#field-justification-error")).toContainText(
      "Ela fica no histórico, junto com o selo.",
    );
    await expect(page.getByText(`${name} passa de`)).toHaveCount(0);
    await expect(destination.locator("option:checked")).toHaveText("Faixa roxa (ainda não)");
    const { data: none } = await owner
      .from("graduations")
      .select("id")
      .eq("student_id", studentId)
      .eq("kind", "promotion");
    expect(none).toEqual([]);

    const reason = `Competiu e venceu o estadual na azul, decisão do mestre (${id}).`;
    await justification.fill(reason);
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(page.getByText(`${name} passa de Azul para Roxa em`)).toBeVisible();
    // A confirmação diz o selo que vai sair e mostra a justificativa digitada.
    await expect(page.getByText("Sai com o selo: Fora da regra da IBJJF.")).toBeVisible();
    await expect(page.getByText(`Justificativa: ${reason}`)).toBeVisible();
    // "Voltar" devolve o foco ao botão do primeiro passo.
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(page.getByRole("button", { name: "Aprovar graduação" })).toBeFocused();
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    const finalButton = page.getByRole("button", { name: "Aprovar graduação" });
    await expect(finalButton).toHaveAccessibleDescription(/não pode ser editado/);
    await finalButton.click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(studentId)}#graduacao$`));

    const history = graduationSection(page).getByRole("listitem").filter({ hasText: reason });
    await expect(history).toContainText("Fora da regra da IBJJF");
    await expect(history).toContainText(`Justificativa: ${reason}`);
    if (isMobile) await expectNoHorizontalScroll(page);
  });

  test("a data passada muda a situação do passo e passa a pedir justificativa", async ({
    page,
    isMobile,
  }) => {
    const id = uniqueSuffix();
    const name = `E2E Grad Data ${id}`;
    const today = todayInAcademy();
    const pastDate = addMonthsIso(today, -3);
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const studentId = await createStudent(owner, { name, belt: "blue", degree: 0 });
    // Azul 23 meses antes da data passada: naquele dia faltava 1 dos 24 meses; hoje, com 26, está
    // pronta para a roxa. A conta parte de `pastDate`, e não de hoje: no fim do mês as duas divergem
    // (31/12 menos 3 meses cai em 30/09, e a tela mostraria 22).
    await confirmBelt(
      approver,
      DEMO_ACADEMY_ID,
      studentId,
      "adults",
      "blue",
      0,
      addMonthsIso(pastDate, -23),
    );

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(approveUrl(studentId));
    const destination = page.getByLabel("Destino");
    await waitForHydration(destination);
    await destination.selectOption({ label: "Faixa roxa (pronto para avaliação)" });
    await expect(page.getByText("Pronto para avaliação", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Justificativa")).toHaveCount(0);

    await page.getByLabel("Data da graduação").fill(pastDate);
    await expect(page.getByText("Próximo nessa data")).toBeVisible();
    await expect(page.getByText("Tempo nesta faixa: 23 meses, mínimo 24 (IBJJF)")).toBeVisible();
    await expect(page.getByText("Fora da regra da IBJJF", { exact: true })).toBeVisible();
    const justification = page.getByLabel("Justificativa (obrigatória)");
    await expect(justification).toBeVisible();
    const reason = `Graduação feita no evento de setembro, lançada agora (${id}).`;
    await justification.fill(reason);
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(
      page.getByText(`${name} passa de Azul para Roxa em ${formatDateBR(pastDate)}.`),
    ).toBeVisible();
    await page.getByRole("button", { name: "Aprovar graduação" }).click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(studentId)}#graduacao$`));

    const history = graduationSection(page).getByRole("listitem").filter({ hasText: reason });
    await expect(history).toContainText(formatDateBR(pastDate));
    await expect(history).toContainText("Fora da regra da IBJJF");
    const { data } = await owner
      .from("graduations")
      .select("graduated_on, within_official, justification")
      .eq("student_id", studentId)
      .eq("kind", "promotion")
      .single();
    expect(data).toEqual({ graduated_on: pastDate, within_official: false, justification: reason });
    if (isMobile) await expectNoHorizontalScroll(page);
  });
});

test.describe("Revisão antes do piloto — data de outro ano e exceção oficial", () => {
  test("quem faz 16 no ano, com data de dezembro anterior, recebe o passo infantil", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(90_000);
    const id = uniqueSuffix();
    const name = `E2E Grad Virada ${id}`;
    const year = Number(todayInAcademy().slice(0, 4));
    const ceremony = `${year - 1}-12-20`;
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    // 16 anos no ano corrente, 15 no anterior. Aluno experimental: menor ativo pede responsável.
    const studentId = await createStudent(owner, {
      name,
      belt: "orange",
      birthDate: `${year - 16}-06-15`,
      status: "experimental",
    });
    await confirmBelt(
      approver,
      DEMO_ACADEMY_ID,
      studentId,
      "kids",
      "orange",
      0,
      `${year - 1}-01-10`,
    );

    // A resposta da data fica presa até o teste soltar: é quando o botão tem de esperar.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.route(`**${approveUrl(studentId)}`, async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await page.goto(approveUrl(studentId));
    const destination = page.getByLabel("Destino");
    await waitForHydration(destination);
    // Hoje só há a passagem para o adulto.
    await expect(destination.locator("option")).toHaveText([
      "Passagem para o adulto: faixa azul (pronto para avaliação)",
    ]);
    const approve = page.getByRole("button", { name: "Aprovar graduação" });
    await expect(approve).toBeEnabled();

    // Na data da cerimônia, a lista passa a ser a infantil, e o botão espera a resposta.
    await page.getByLabel("Data da graduação").fill(ceremony);
    await expect(page.getByText("Conferindo a situação nessa data…")).toBeVisible();
    await expect(approve).toBeDisabled();
    release();
    await expect(destination.locator("option:checked")).toHaveText(
      "1º grau na laranja (pronto para avaliação)",
    );
    await expect(approve).toBeEnabled();
    await expect(destination.locator("option").filter({ hasText: "Passagem" })).toHaveCount(0);
    await expect(
      destination.locator("option").filter({ hasText: "Faixa laranja e preta" }),
    ).toHaveCount(1);
    await expect(page.getByText("O destino mudou:")).toBeVisible();
    await expect(page.getByText(`Idade no ano de ${year - 1}: 15 anos.`)).toBeVisible();
    await expect(page.getByLabel("Justificativa")).toHaveCount(0);
    if (isMobile) await expectNoHorizontalScroll(page);

    await approve.click();
    await expect(
      page.getByText(
        `${name} passa de Laranja para Laranja, 1º grau em ${formatDateBR(ceremony)}.`,
      ),
    ).toBeVisible();
    await approve.click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(studentId)}#graduacao$`));
    const { data } = await owner
      .from("graduations")
      .select("graduated_on, degree, within_official, within_academy, justification")
      .eq("student_id", studentId)
      .eq("kind", "promotion")
      .single();
    expect(data).toEqual({
      graduated_on: ceremony,
      degree: 1,
      within_official: true,
      within_academy: true,
      justification: null,
    });
  });

  test("exceção oficial que não cobre devolve o selo; a que cobre aprova sem justificativa", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(90_000);
    const id = uniqueSuffix();
    const name = `E2E Grad Excecao ${id}`;
    const today = todayInAcademy();
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const studentId = await createStudent(owner, { name, belt: "blue", degree: 0 });
    // Azul há 10 meses: a regra pede 24; quem foi cinza, amarela ou laranja, 12; campeão mundial, 0.
    await confirmBelt(
      approver,
      DEMO_ACADEMY_ID,
      studentId,
      "adults",
      "blue",
      0,
      addMonthsIso(today, -10),
    );

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(approveUrl(studentId));
    const destination = page.getByLabel("Destino");
    await waitForHydration(destination);
    await destination.selectOption({ label: "Faixa roxa (ainda não)" });
    const approve = page.getByRole("button", { name: "Aprovar graduação" });
    const seal = page.getByText("Este passo sai com o selo:");
    const required = page.getByLabel("Justificativa (obrigatória)");
    const kids = page.getByLabel("Foi faixa cinza, amarela ou laranja no infantil (antes do app)");
    const champion = page.getByLabel("Campeão mundial adulto na faixa atual");
    await expect(seal).toBeVisible();
    await expect(required).toBeVisible();

    // Marcada, a exceção tira o selo da prévia; o banco confere, não basta, e o selo volta.
    await kids.check();
    await expect(seal).toHaveCount(0);
    await expect(required).toHaveCount(0);
    await approve.click();
    await expect(page.getByText(`${name} passa de Azul para Roxa em`)).toBeVisible();
    await approve.click();
    await expect(page.locator("#field-justification-error")).toContainText(JUSTIFICATION_ERROR);
    await expect(seal).toBeVisible();
    await expect(required).toBeVisible();
    await expect(kids).toBeChecked();

    // Outra exceção é outro pedido: a obrigação sai, e o passo é aprovado sem justificativa.
    await kids.uncheck();
    await champion.check();
    await expect(seal).toHaveCount(0);
    await expect(required).toHaveCount(0);
    if (isMobile) await expectNoHorizontalScroll(page);
    await approve.click();
    await expect(
      page.getByText("Exceção declarada: Campeão mundial adulto na faixa atual."),
    ).toBeVisible();
    await approve.click();
    await expect(page).toHaveURL(new RegExp(`${studentUrl(studentId)}#graduacao$`));
    await expect(graduationSection(page)).toContainText(
      "Exceção oficial declarada: Campeão mundial adulto na faixa atual.",
    );
    const { data } = await owner
      .from("graduations")
      .select("within_official, within_academy, official_exceptions, justification")
      .eq("student_id", studentId)
      .eq("kind", "promotion")
      .single();
    expect(data).toEqual({
      within_official: true,
      within_academy: true,
      official_exceptions: ["world_champion"],
      justification: null,
    });
  });
});

test.describe("Sprint 04 — avisos do aprovador", () => {
  test("a aprovadora com 1 grau na preta vê o aviso ao promover à preta; o dono não", async ({
    page,
    isMobile,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const marco = await seedStudentId(owner, MARCO_REGISTRATION);

    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(approveUrl(marco));
    const destination = page.getByLabel("Destino");
    await waitForHydration(destination);
    await expect(destination.locator("option:checked")).toHaveText(
      "Faixa preta (pronto para avaliação)",
    );
    await expect(page.getByText(APPROVER_BLACK_WARNING)).toBeVisible();
    if (isMobile) await expectNoHorizontalScroll(page);
    // Só leitura: nada é enviado para o aluno do seed.

    await loginAs(page, DEMO.owner);
    await page.goto(approveUrl(marco));
    await waitForHydration(page.getByLabel("Destino"));
    await expect(page.getByLabel("Destino").locator("option:checked")).toHaveText(
      "Faixa preta (pronto para avaliação)",
    );
    await expect(page.getByText(APPROVER_BLACK_WARNING)).toHaveCount(0);
  });
});

test.describe("Sprint 04 — marca 'Aprova graduações'", () => {
  test("o dono liga a marca de um professor, o professor passa a aprovar, e o dono desliga", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(90_000);
    const owner = await supabaseAs(DEMO.owner);
    const { data: membership } = await owner
      .from("academy_memberships")
      .select("id, permissions")
      .eq("academy_id", DEMO_ACADEMY_ID)
      .eq("user_id", PROFESSOR_USER_ID)
      .single();
    expect(membership?.permissions).toEqual([]);
    approverMarksToClear.push(membership!.id);
    const marco = await seedStudentId(owner, MARCO_REGISTRATION);

    // Sem a marca, o professor não abre a aprovação.
    await loginAs(page, DEMO.instructor);
    await page.goto(approveUrl(marco));
    await expectNotFound(page);

    // O dono liga, com confirmação.
    await loginAs(page, DEMO.owner);
    await atPhoneWidth(page, isMobile);
    await page.goto(`${DEMO_BASE}/team`);
    const row = card(page, "Aprovação de graduações")
      .getByRole("listitem")
      .filter({ hasText: PROFESSOR_NAME });
    const off = row.getByRole("switch", {
      name: `Aprova graduações: desligado. Ligar para ${PROFESSOR_NAME}`,
    });
    await waitForHydration(off);
    await expect(off).toHaveAttribute("aria-checked", "false");
    if (isMobile) {
      await expectNoHorizontalScroll(page);
      await expectTapTarget(off);
    }
    await off.click();
    await expect(
      row.getByText(`Ligar: ${PROFESSOR_NAME} vai poder confirmar faixas e aprovar graduações.`),
    ).toBeVisible();
    await row.getByRole("button", { name: "Ligar", exact: true }).click();
    const on = row.getByRole("switch", {
      name: `Aprova graduações: ligado. Desligar para ${PROFESSOR_NAME}`,
    });
    await expect(on).toHaveAttribute("aria-checked", "true");

    // Com a marca, o professor (marrom, 2º grau) abre a aprovação, com o aviso da faixa dele.
    await loginAs(page, DEMO.instructor);
    await page.goto(approveUrl(marco));
    await expect(page.getByRole("heading", { level: 1, name: "Aprovar graduação" })).toBeVisible();
    await waitForHydration(page.getByLabel("Destino"));
    await expect(page.getByText(APPROVER_BELOW_BLACK_WARNING)).toBeVisible();
    await page.goto(graduationUrl());
    await expect(page.getByRole("link", { name: /^Avaliar / }).first()).toBeVisible();

    // O dono desliga (sem confirmação) e o professor volta a receber 404.
    await loginAs(page, DEMO.owner);
    await page.goto(`${DEMO_BASE}/team`);
    const onAgain = card(page, "Aprovação de graduações")
      .getByRole("listitem")
      .filter({ hasText: PROFESSOR_NAME })
      .getByRole("switch", { name: `Aprova graduações: ligado. Desligar para ${PROFESSOR_NAME}` });
    await waitForHydration(onAgain);
    await onAgain.click();
    await expect(
      card(page, "Aprovação de graduações")
        .getByRole("listitem")
        .filter({ hasText: PROFESSOR_NAME })
        .getByRole("switch", { name: /desligado/ }),
    ).toHaveAttribute("aria-checked", "false");
    const { data: after } = await owner
      .from("academy_memberships")
      .select("permissions")
      .eq("id", membership!.id)
      .single();
    expect(after?.permissions).toEqual([]);

    await loginAs(page, DEMO.instructor);
    await page.goto(approveUrl(marco));
    await expectNotFound(page);
  });
});

test.describe("Sprint 04 — anulação e permissões de quem aprovou", () => {
  test("a aprovadora não vê 'Anular' no passo do dono; o dono anula com motivo", async ({
    page,
    isMobile,
  }) => {
    const id = uniqueSuffix();
    const name = `E2E Grad Anular ${id}`;
    const today = todayInAcademy();
    const owner = await supabaseAs(DEMO.owner);
    const studentId = await createStudent(owner, { name, belt: "white", degree: 0 });
    await confirmBelt(
      owner,
      DEMO_ACADEMY_ID,
      studentId,
      "adults",
      "white",
      0,
      addMonthsIso(today, -12),
    );
    const white = await levelId(owner, DEMO_ACADEMY_ID, "adults", "white");
    const approved = await owner.rpc("approve_graduation", approveArgs(studentId, white, 1, today));
    expect(approved.error, approved.error?.message).toBeNull();

    // A aprovadora (professora com a marca) vê o histórico, mas não anula o passo do dono.
    await loginAs(page, APPROVER);
    await atPhoneWidth(page, isMobile);
    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);
    await expect(section).toContainText("Aprovada por Mestre Demo (teste)");
    await expect(section.getByRole("link", { name: "Aprovar graduação" })).toBeVisible();
    await expect(section.getByRole("button", { name: /^Anular/ })).toHaveCount(0);

    // O dono anula o passo mais recente, com motivo e confirmação.
    await loginAs(page, DEMO.owner);
    await page.goto(studentUrl(studentId));
    const voidButton = graduationSection(page).getByRole("button", {
      name: `Anular graduação: ${formatDateBR(today)}, Branca, 1º grau`,
    });
    await waitForHydration(voidButton);
    if (isMobile) await expectTapTarget(voidButton);
    await voidButton.click();
    const reason = `Grau lançado no aluno errado (${id}).`;
    await graduationSection(page).getByLabel("Motivo da anulação").fill(reason);
    await graduationSection(page).getByRole("button", { name: "Confirmar anulação" }).click();

    const voided = graduationSection(page).getByRole("listitem").filter({ hasText: reason });
    await expect(voided).toContainText("Anulada");
    await expect(voided).toContainText("Por Mestre Demo (teste)");
    await expect(voided).toContainText(`Motivo: ${reason}`);
    // A faixa volta à anterior (branca sem grau), no banco e na tela.
    const { data: belts } = await owner.rpc("student_belts", { p_academy_id: DEMO_ACADEMY_ID });
    expect(belts?.find((b) => b.student_id === studentId)).toMatchObject({
      belt: "white",
      degree: 0,
    });
    await expect(page.getByRole("main").getByText("Branca, 1º grau")).toHaveCount(1); // só a linha riscada
    if (isMobile) await expectNoHorizontalScroll(page);
  });
});

test.describe("Sprint 04 — concorrência (A7)", () => {
  test.skip(({ isMobile }) => isMobile, "Só API: roda uma vez, no projeto desktop.");

  test("confirmações, aprovações e anulação contra aprovação em paralelo gravam uma só", async () => {
    const id = uniqueSuffix();
    const today = todayInAcademy();
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const studentId = await createStudent(owner, {
      name: `E2E Grad Concorrencia ${id}`,
      belt: "white",
      degree: 0,
    });
    const white = await levelId(owner, DEMO_ACADEMY_ID, "adults", "white");

    // Duas confirmações da faixa atual ao mesmo tempo.
    const confirmations = await Promise.all([
      owner.rpc(
        "confirm_starting_belt",
        confirmArgs(studentId, white, 0, addMonthsIso(today, -12)),
      ),
      approver.rpc(
        "confirm_starting_belt",
        confirmArgs(studentId, white, 0, addMonthsIso(today, -12)),
      ),
    ]);
    expect(confirmations.filter((r) => r.error === null)).toHaveLength(1);
    expect(confirmations.map((r) => r.error?.message).filter(Boolean)).toEqual([
      "belt_already_confirmed",
    ]);

    // Duas aprovações do mesmo passo (1º grau) ao mesmo tempo.
    const justification = "Teste de concorrência do E2E (dados fictícios).";
    const approvals = await Promise.all([
      owner.rpc("approve_graduation", approveArgs(studentId, white, 1, today, justification)),
      approver.rpc("approve_graduation", approveArgs(studentId, white, 1, today, justification)),
    ]);
    expect(approvals.filter((r) => r.error === null)).toHaveLength(1);
    expect(approvals.map((r) => r.error?.message).filter(Boolean)).toEqual([
      "graduation_not_forward",
    ]);
    const firstDegree = approvals.find((r) => r.error === null)!.data as string;

    // Anulação do 1º grau contra a aprovação do 2º (o passo seguinte, sem justificativa). Se a
    // anulação vence, o 2º grau vira pulo de grau e pede justificativa; se a aprovação vence, o
    // 1º grau deixa de ser o mais recente. Nos dois casos, uma só grava.
    const [voidResult, approveResult] = await Promise.all([
      owner.rpc("void_graduation", {
        p_graduation_id: firstDegree,
        p_reason: "Anulação concorrente do E2E (fictício).",
      }),
      approver.rpc("approve_graduation", approveArgs(studentId, white, 2, today)),
    ]);
    const winners = [voidResult, approveResult].filter((r) => r.error === null);
    expect(winners).toHaveLength(1);
    const { data: belts } = await owner.rpc("student_belts", { p_academy_id: DEMO_ACADEMY_ID });
    const belt = belts?.find((b) => b.student_id === studentId);
    if (voidResult.error === null) {
      expect(approveResult.error?.message).toBe("justification_required");
      expect(belt).toMatchObject({ belt: "white", degree: 0 });
    } else {
      expect(voidResult.error.message).toBe("graduation_not_latest");
      expect(belt).toMatchObject({ belt: "white", degree: 2 });
    }
    const { data: active } = await owner
      .from("graduations")
      .select("kind, degree")
      .eq("student_id", studentId)
      .is("voided_at", null)
      .order("degree");
    expect(active).toEqual(
      voidResult.error === null
        ? [{ kind: "starting_point", degree: 0 }]
        : [
            { kind: "starting_point", degree: 0 },
            { kind: "promotion", degree: 1 },
            { kind: "promotion", degree: 2 },
          ],
    );
  });
});

test.describe("Sprint 04 — quem não aprova", () => {
  test("o professor sem a marca vê as listas sem aprovar e recebe 404 na aprovação", async ({
    page,
    isMobile,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const marco = await seedStudentId(owner, MARCO_REGISTRATION);
    // Um aluno do seed ainda "a confirmar" (matrícula múltipla de 4).
    const toConfirm = await seedStudentId(owner, 4);

    await loginAs(page, DEMO.instructor);
    await atPhoneWidth(page, isMobile);
    await page.goto(graduationUrl());
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1, name: "Graduações" })).toBeVisible();
    await expect(
      listRegion(page, "Prontos para avaliação").getByRole("listitem").first(),
    ).toBeVisible();
    await expect(main.getByRole("link", { name: /^Avaliar / })).toHaveCount(0);
    await expect(main.getByRole("link", { name: /^Confirmar faixa/ })).toHaveCount(0);
    await expect(main.getByRole("link", { name: /^Ver aluno / }).first()).toBeVisible();
    await expect(
      main.getByText("Só o dono e os professores com a marca Aprova graduações avaliam."),
    ).toBeVisible();
    if (isMobile) await expectNoHorizontalScroll(page);

    await page.goto(approveUrl(marco));
    await expectNotFound(page);
    await page.goto(confirmUrl(toConfirm));
    await expectNotFound(page);

    // Na ficha, a seção aparece sem os botões de aprovar.
    await page.goto(studentUrl(marco));
    const section = graduationSection(page);
    await expect(section).toContainText("Faixa preta");
    await expect(
      section.getByRole("link", { name: /Aprovar graduação|Confirmar faixa/ }),
    ).toHaveCount(0);
  });

  test("o financeiro não abre a graduação (404) e vê só a faixa atual", async ({
    page,
    isMobile,
  }) => {
    const owner = await supabaseAs(DEMO.owner);
    const marco = await seedStudentId(owner, MARCO_REGISTRATION);

    await loginAs(page, DEMO.financial);
    await atPhoneWidth(page, isMobile);
    for (const url of [
      graduationUrl(),
      `${DEMO_BASE}/graduation/rules`,
      `${DEMO_BASE}/graduation/confirm`,
      approveUrl(marco),
      confirmUrl(marco),
    ]) {
      await page.goto(url);
      await expectNotFound(page);
    }

    // Início sem o card e menu sem o item.
    await page.goto(DEMO_BASE);
    await expect(card(page, "Graduação")).toHaveCount(0);
    // No celular, o menu fica numa folha: abre para conferir o item.
    const menu = await openAppMenu(page);
    await expect(menu.getByRole("link", { name: "Graduações", exact: true })).toHaveCount(0);
    await expect(menu.getByRole("link", { name: "Certificados", exact: true })).toHaveCount(0);

    // Ficha: a faixa atual no cabeçalho, sem a seção Graduação.
    await page.goto(studentUrl(marco));
    await expect(
      page.getByRole("heading", { level: 1, name: "Marco Marrom (fictício)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("main").getByText("Marrom, 4º grau", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Graduação" })).toHaveCount(0);
    await expect(page.getByText("Histórico", { exact: true })).toHaveCount(0);

    // No banco: nada das tabelas da graduação; só a faixa atual (A10).
    const financial = await supabaseAs(DEMO.financial);
    for (const table of ["graduations", "belt_levels", "belt_systems", "student_ranks"] as const) {
      const { data } = await financial.from(table).select("id").limit(1);
      expect(data ?? [], table).toEqual([]);
    }
    const eligibility = await financial.rpc("graduation_eligibility", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_student_id: null as unknown as string,
      p_on: null as unknown as string,
    });
    expect(eligibility.error?.message).toBe("forbidden");
    const { data: belts } = await financial.rpc("student_belts", { p_academy_id: DEMO_ACADEMY_ID });
    expect(belts?.find((b) => b.student_id === marco)).toEqual({
      student_id: marco,
      track: "adults",
      belt: "brown",
      degree: 4,
    });
  });
});

test.describe("Sprint 04 — card do início", () => {
  test("o card Graduação mostra os números calculados pelo banco", async ({ page, isMobile }) => {
    const owner = await supabaseAs(DEMO.owner);
    const { data, error } = await owner.rpc("graduation_eligibility", {
      p_academy_id: DEMO_ACADEMY_ID,
      p_student_id: null as unknown as string,
      p_on: null as unknown as string,
    });
    expect(error, error?.message).toBeNull();
    // Um aluno por lista, pelo melhor estado entre os passos (a mesma regra da tela).
    const byStudent = new Map<string, { situation: string; step_kind: string | null }[]>();
    for (const row of data ?? []) {
      byStudent.set(row.student_id, [...(byStudent.get(row.student_id) ?? []), row]);
    }
    const counts = { ready: 0, adult_transition: 0, no_criterion: 0, to_confirm: 0 };
    for (const steps of byStudent.values()) {
      if (steps.some((s) => s.situation === "to_confirm")) counts.to_confirm += 1;
      else if (steps.some((s) => s.step_kind === "adult_transition" && s.situation === "ready"))
        counts.adult_transition += 1;
      else if (steps.some((s) => s.situation === "ready")) counts.ready += 1;
      else if (steps.some((s) => s.situation === "near")) continue;
      else if (steps.some((s) => s.situation === "no_criterion")) counts.no_criterion += 1;
    }
    // O seed tem casos em todas as linhas (passagem aos 16, prontos e "a confirmar").
    expect(counts.ready).toBeGreaterThan(0);
    expect(counts.adult_transition).toBeGreaterThan(0);
    expect(counts.to_confirm).toBeGreaterThan(0);

    await loginAs(page, DEMO.owner);
    await atPhoneWidth(page, isMobile);
    await page.goto(DEMO_BASE);
    const home = card(page, "Graduação");
    await expect(home).toContainText(
      counts.ready === 1
        ? "1 aluno pronto para avaliação."
        : `${counts.ready} alunos prontos para avaliação.`,
    );
    await expect(home).toContainText(`${counts.adult_transition} na passagem para o adulto.`);
    await expect(home).toContainText(`${counts.to_confirm} com faixa a confirmar.`);
    const rules = home.getByRole("link", { name: `${counts.no_criterion} sem critério definido.` });
    await expect(rules).toHaveAttribute("href", `${DEMO_BASE}/graduation/rules?trilha=adulto`);
    await expect(
      home.getByRole("link", { name: `${counts.to_confirm} com faixa a confirmar.` }),
    ).toHaveAttribute("href", `${DEMO_BASE}/graduation#a-confirmar`);
    await home.getByRole("link", { name: "Ver graduação" }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/graduation$`));
    // As contagens dos atalhos da tela batem com o card.
    const shortcuts = page.getByRole("navigation", { name: "Listas da graduação" });
    await expect(
      shortcuts.getByRole("link", { name: `Prontos para avaliação (${counts.ready})` }),
    ).toBeVisible();
    await expect(
      shortcuts.getByRole("link", { name: `Faixa a confirmar (${counts.to_confirm})` }),
    ).toBeVisible();
    if (isMobile) await expectNoHorizontalScroll(page);
  });
});

test.describe("Fim da trilha infantil antes dos 16", () => {
  test("a aluna sem passo à frente aparece na lista, na ficha e na aprovação, sem beco sem saída", async ({
    page,
  }) => {
    const name = `E2E Grad Sem Passo ${uniqueSuffix()}`;
    const year = Number(todayInAcademy().slice(0, 4));
    const opens = `A passagem para o adulto abre em ${year + 1}, o ano em que o aluno faz 16.`;
    const since = addMonthsIso(todayInAcademy(), -10);
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const systems = await approver
      .from("belt_levels")
      .select("max_degrees")
      .eq("academy_id", DEMO_ACADEMY_ID)
      .eq("belt", "green_black")
      .single();
    expect(systems.error).toBeNull();
    const degree = systems.data!.max_degrees;
    const studentId = await createStudent(owner, {
      name,
      belt: "green_black",
      degree,
      birthDate: `${year - 15}-04-04`,
      status: "experimental",
    });
    await confirmBelt(approver, DEMO_ACADEMY_ID, studentId, "kids", "green_black", degree, since);

    await loginAs(page, DEMO.owner);
    await page.goto(`${graduationUrl()}?q=${encodeURIComponent(name)}`);
    const card = studentCard(page, "Sem passo à frente", name);
    await expect(card).toContainText(opens);
    await expect(card.getByRole("link", { name: /^Avaliar/ })).toHaveCount(0);

    await page.goto(studentUrl(studentId));
    const section = graduationSection(page);
    await expect(section).toContainText(opens);
    await expect(section.getByRole("link", { name: "Aprovar graduação" })).toHaveCount(0);

    await page.goto(`${DEMO_BASE}/graduation/${studentId}/approve`);
    const main = page.getByRole("main");
    await expect(main).toContainText(opens);
    await expect(main).toContainText("15 anos");
    await expect(main).not.toContainText("Não informad");
  });
});

test.describe("Sprint 04 — re-execução", () => {
  test("alunos arquivados pelo teste saem das listas da graduação", async ({ page }) => {
    const id = uniqueSuffix();
    const name = `E2E Grad Arquivado ${id}`;
    const owner = await supabaseAs(DEMO.owner);
    const approver = await supabaseAs(APPROVER);
    const studentId = await createStudent(owner, { name, belt: "blue", degree: 0 });
    await confirmBelt(
      approver,
      DEMO_ACADEMY_ID,
      studentId,
      "adults",
      "blue",
      0,
      addMonthsIso(todayInAcademy(), -30),
    );

    await loginAs(page, DEMO.owner);
    await page.goto(`${graduationUrl()}?q=${encodeURIComponent(name)}`);
    await expect(studentCard(page, "Prontos para avaliação", name)).toBeVisible();

    const archived = await owner.rpc("set_student_archived", {
      p_student_id: studentId,
      p_archived: true,
    });
    expect(archived.error).toBeNull();
    await page.reload();
    await expect(page.getByRole("main").getByText(name)).toHaveCount(0);
    // Com a busca, as listas vazias somem e fica uma frase só.
    for (const list of [
      "Passagem para o adulto",
      "Prontos para avaliação",
      "Próximos",
      "Sem critério definido",
      "Faixa a confirmar",
    ]) {
      await expect(listRegion(page, list)).toHaveCount(0);
    }
    await expect(
      page.getByText(
        "Nenhum aluno nestas listas. Quem ainda não está perto do próximo passo aparece só na ficha.",
      ),
    ).toBeVisible();
    // Nenhum aluno de execuções anteriores deste arquivo continua nas listas.
    await page.goto(`${graduationUrl()}?q=${encodeURIComponent("E2E Grad")}`);
    await expect(
      page.getByRole("main").getByRole("listitem").filter({ hasText: "E2E Grad" }),
    ).toHaveCount(0);
  });
});
