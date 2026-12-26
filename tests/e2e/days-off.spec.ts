import path from "node:path";

import { confirmedAccount } from "./billing-helpers";
import { expect, type Locator, type Page, test } from "./fixtures";
import {
  addDaysIso,
  card,
  expectNoHorizontalScroll,
  expectTapTarget,
  PASSWORD,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { addStudent, enroll, highlight, openAlert } from "./home-day-helpers";
import {
  addMember,
  attendanceUrl,
  closeRoll,
  createRollAcademy,
  daysAgo,
  gridClass,
  openRoll,
  type RollAcademy,
  startedLongAgo,
} from "./missed-rolls-helpers";
import { subscribe } from "./finance-helpers";
import { ok, Taps } from "./new-student-helpers";
import { acceptByApi } from "./portal-invites-helpers";
import { loginAs } from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 19b — os dias da academia: dias sem aula, ausência combinada, Sua semana, a experimental do dia, o telefone no
// portal e o convite com a conta errada. Academia descartável por teste, com dados sintéticos. No computador e no celular.

const none = null as unknown as string;
const TODAY = todayInAcademy();
const br = (iso: string) => iso.split("-").reverse().join("/");
const dm = (iso: string) => br(iso).slice(0, 5);
const url = {
  days: (slug: string) => `/app/${slug}/classes/no-class-days`,
  week: (slug: string) => `/app/${slug}/week`,
  student: (slug: string, id: string) => `/app/${slug}/students/${id}`,
};

/** Capturas para olhar (SHOTS=<pasta>), em 390 e 320 px, no Claro e no Escuro. Sem a pasta, só confere a rolagem. */
async function look(page: Page, name: string) {
  const size = page.viewportSize()!;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoHorizontalScroll(page);
    if (!process.env.SHOTS) continue;
    for (const theme of ["claro", "escuro"]) {
      await page.evaluate((dark) => {
        document.documentElement.dataset.theme = dark ? "dark" : "light";
      }, theme === "escuro");
      // As cores mudam com transição: sem esperar, os campos saem apagados.
      await page.waitForTimeout(400);
      await page.screenshot({
        path: path.join(process.env.SHOTS, `${name}-${width}-${theme}.png`),
        fullPage: true,
        animations: "disabled",
      });
    }
    await page.evaluate(() => {
      document.documentElement.dataset.theme = "light";
    });
  }
  await page.setViewportSize(size);
}

const preview = (page: Page) => page.locator("[data-no-class-preview]");
const registerButton = (page: Page) =>
  page.getByRole("button", { name: "Registrar dias sem aula" });

const MONTH = `${TODAY.slice(0, 7)}-01`;

const addPlan = async ({ owner, academyId }: RollAcademy) =>
  ok(
    await owner.rpc("save_membership_plan", {
      p_academy_id: academyId,
      p_plan_id: none,
      p_name: "Mensal",
      p_amount_cents: 18000,
      p_description: none,
    }),
  );

const generate = async (owner: RollAcademy["owner"], competence: string, academyId: string) => {
  const { error } = await owner.rpc("generate_invoices", {
    p_academy_id: academyId,
    p_competence: competence,
  });
  expect(error, error?.message).toBeNull();
};

async function addDays(
  { owner, academyId }: RollAcademy,
  from: string,
  to: string,
  { classIds = null, reason = null }: { classIds?: string[] | null; reason?: string | null } = {},
) {
  return ok(
    await owner.rpc("add_no_class_days", {
      p_academy_id: academyId,
      p_starts_on: from,
      p_ends_on: to,
      p_class_ids: classIds as string[],
      p_reason: reason as string,
    }),
  );
}

test.describe("dias sem aula", () => {
  test.setTimeout(120_000);

  test("o recesso inteiro de uma vez: a prévia, o recado pronto, a agenda, e desfazer", async ({
    page,
  }) => {
    const academy = await createRollAcademy(uniqueSuffix());
    // Duas turmas, com 14 aulas nos 7 dias que vêm e 2 por dia em todos os outros.
    const everyDay = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((ago) => [ago, "23:00"]));
    const adults = await gridClass(academy, "Adulto noite", everyDay, { minutes: 30 });
    await gridClass(
      academy,
      "Kids",
      Object.fromEntries(Object.keys(everyDay).map((d) => [d, "22:00"])),
      {
        minutes: 30,
      },
    );
    const [from, to] = [addDaysIso(TODAY, 1), addDaysIso(TODAY, 7)];
    await loginAs(page, academy.ownerEmail, PASSWORD);

    // Dos dois lados: Turmas e Frequência.
    await page.goto(`/app/${academy.slug}/classes`);
    await expect(page.getByRole("link", { name: /Dias sem aula$/ })).toHaveAttribute(
      "href",
      url.days(academy.slug),
    );
    await page.goto(attendanceUrl(academy.slug));
    const taps = new Taps();
    await taps.press(page.getByRole("link", { name: /Dias sem aula$/ }));
    await expect(page.getByRole("heading", { level: 1, name: "Dias sem aula" })).toBeVisible();
    const first = page.getByLabel("Primeiro dia");
    await waitForHydration(first);
    // Já vem com hoje: a prévia conta antes de qualquer toque.
    await expect(preview(page)).toContainText("Saem 2 aulas da grade.");
    await taps.fill(first, from);
    await taps.fill(page.getByLabel("Último dia"), to);
    await expect(preview(page)).toContainText("Saem 14 aulas da grade.");
    await taps.fill(page.getByLabel("Motivo (opcional)"), "Recesso de fim de ano");
    await look(page, "dias-sem-aula-preenchido");
    await taps.press(registerButton(page));
    const done = page.getByRole("status").filter({ hasText: "Registrado: sem aula" });
    await expect(done).toContainText(`de ${dm(from)} a ${dm(to)}, para toda a academia.`);
    // O formulário voltou ao começo: o foco vai para a resposta, e não para o botão, lá embaixo.
    await expect(done).toBeFocused();
    await expect(done).toBeInViewport();
    test
      .info()
      .annotations.push({ type: "toques: recesso de 14 aulas", description: `${taps.count}` });
    expect(taps.count).toBeLessThanOrEqual(8);
    const list = card(page, "Registrados");
    await expect(list).toContainText("Recesso de fim de ano");
    await look(page, "dias-sem-aula-registrado");

    // O formulário voltou limpo, e a aula que já saiu não conta de novo.
    await page.getByLabel("Primeiro dia").fill(from);
    await page.getByLabel("Último dia").fill(to);
    await expect(preview(page)).toContainText("Nenhuma aula da grade sai nesses dias.");

    // O recado já escrito, sem o motivo, e nada publicado sozinho.
    await page.getByRole("link", { name: "Escrever o recado" }).click();
    await expect(page.getByLabel("Título")).toHaveValue(`Sem aula de ${dm(from)} a ${dm(to)}`);
    const body = page.getByRole("textbox", { name: "Recado" });
    await expect(body).toHaveValue(/^Não haverá aula de .+\nAs aulas voltam n[ao] .+\.$/);
    await expect(body).not.toHaveValue(/recesso/i);
    await expect(page.getByLabel("Vale até")).toHaveValue(to);
    const { data: published } = await academy.owner.from("announcements").select("id");
    expect(published).toEqual([]);

    // Só uma turma, num dia só, com a data em branco.
    await page.goto(url.days(academy.slug));
    await waitForHydration(page.getByLabel("Primeiro dia"));
    await page.getByText("Algumas turmas", { exact: true }).click();
    await registerButton(page).click();
    await expect(page.getByText("Escolha pelo menos uma turma.")).toBeVisible();
    await page.getByText("Adulto noite", { exact: true }).first().click();
    await expect(preview(page)).toContainText("Sai 1 aula da grade.");
    await registerButton(page).click();
    await expect(
      page.getByRole("status").filter({ hasText: `Registrado: sem aula em ${dm(TODAY)}.` }),
    ).toBeVisible();

    // A Visão geral e a Frequência: a Kids continua, a outra saiu.
    await page.goto(`/app/${academy.slug}`);
    const agenda = card(page, "Agenda de hoje");
    await expect(agenda).toContainText("1 aula hoje.");
    await expect(agenda).toContainText(`Sem aula em ${dm(TODAY)}: Adulto noite.`);
    await expect(highlight(page)).not.toContainText("Adulto noite");
    await page.goto(attendanceUrl(academy.slug));
    await expect(page.getByRole("heading", { level: 3, name: "Kids" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Adulto noite" })).toHaveCount(0);

    // Houve treino mesmo assim: o aviso vem antes, e a chamada só abre com a confirmação.
    const anyway = page.getByText("Houve treino mesmo assim?");
    await anyway.click();
    await look(page, "frequencia-dia-sem-aula");
    const open = page.getByRole("button", { name: /^Abrir chamada\s*: Adulto noite/ });
    await waitForHydration(open);
    await open.click();
    await expect(page.getByRole("alert").filter({ hasText: "está sem aula" })).toContainText(
      `Esta turma está sem aula em ${dm(TODAY)}. Se houve treino, abra mesmo assim`,
    );
    const { data: before } = await academy.owner
      .from("class_sessions")
      .select("id")
      .eq("class_id", adults.id);
    expect(before).toEqual([]);
    await page.getByRole("button", { name: /^Abrir mesmo assim\s*: Adulto noite/ }).click();
    await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
    // Com a chamada aberta, o dia voltou a contar para a turma.
    await page.goto(attendanceUrl(academy.slug));
    await expect(page.getByRole("heading", { level: 3, name: "Adulto noite" })).toBeVisible();

    // Desfazer: dois toques, e a resposta fica na lista.
    await page.goto(url.days(academy.slug));
    const undo = page.getByRole("button", {
      name: `Desfazer: sem aula de ${dm(from)} a ${dm(to)}`,
    });
    await waitForHydration(undo);
    await undo.click();
    await page.getByRole("button", { name: "Desfazer", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Desfeito." })).toBeVisible();
    await expect(list).not.toContainText("Recesso de fim de ano");
    // Só alguns dias voltam: as datas antigas já estão no formulário, e a pessoa registra o pedaço que continua.
    await expect(page.getByLabel("Primeiro dia")).toHaveValue(from);
    await expect(page.getByLabel("Último dia")).toHaveValue(to);
    await expect(page.getByLabel("Motivo (opcional)")).toHaveValue("Recesso de fim de ano");
    await expect(preview(page)).toContainText("Saem 14 aulas da grade.");
    await look(page, "dias-sem-aula-desfeito");
    await page.getByRole("button", { name: "Mudar as datas" }).click();
    await expect(page.getByLabel("Primeiro dia")).toBeFocused();
    await expect(page.getByLabel("Primeiro dia")).toBeInViewport();
    const piece = addDaysIso(from, 2);
    await page.getByLabel("Último dia").fill(piece);
    await registerButton(page).click();
    await expect(done).toContainText(`de ${dm(from)} a ${dm(piece)}, para toda a academia.`);
    await expect(list.getByRole("button", { name: /^Desfazer/ })).toHaveCount(2);
  });

  test("a semana que passou sai de Aulas sem chamada, e a chamada feita continua valendo", async ({
    page,
  }) => {
    const academy = await createRollAcademy(uniqueSuffix());
    const grid = await gridClass(academy, "Adulto", { 1: "07:00", 2: "07:00", 3: "07:00" });
    await startedLongAgo(academy, grid);
    await closeRoll(academy.owner, await openRoll(academy.owner, grid, 2));
    const teacher = await addMember(academy, "instructor");
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(attendanceUrl(academy.slug));
    const missed = page.getByRole("region", { name: /^Aulas sem chamada/ });
    await expect(missed.getByRole("listitem")).toHaveCount(2);
    await missed.getByRole("link", { name: "Registre os dias sem aula de uma vez" }).click();
    await waitForHydration(page.getByLabel("Primeiro dia"));
    await page.getByLabel("Primeiro dia").fill(daysAgo(3));
    await page.getByLabel("Último dia").fill(daysAgo(1));
    await expect(preview(page)).toContainText("Saem 2 aulas da grade.");
    await expect(preview(page)).toContainText(
      "1 aula desses dias já tem chamada: ela continua valendo, com as presenças.",
    );
    await registerButton(page).click();
    await expect(page.getByRole("status").filter({ hasText: "Registrado" })).toBeVisible();
    // O que já passou não pede recado.
    await expect(page.getByRole("link", { name: "Escrever o recado" })).toHaveCount(0);
    await expect(page.getByText("Já passaram (1)")).toBeVisible();
    await page.goto(attendanceUrl(academy.slug));
    await expect(missed).toHaveCount(0);
    const { data: sessions } = await academy.owner
      .from("class_sessions")
      .select("status")
      .eq("class_id", grid.id)
      .eq("session_date", daysAgo(2));
    expect(sessions).toEqual([{ status: "closed" }]);

    // O professor vê o registro, sem poder mexer.
    await loginAs(page, teacher, PASSWORD);
    await page.goto(url.days(academy.slug));
    await expect(card(page, "Registrados")).toBeVisible();
    await expect(registerButton(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Desfazer/ })).toHaveCount(0);
  });

  test("o dia inteiro parado: a Visão geral e a Frequência dizem, com o motivo, e o financeiro também vê", async ({
    page,
  }) => {
    const academy = await createRollAcademy(uniqueSuffix());
    await gridClass(academy, "Adulto", { 0: "23:00" }, { minutes: 30 });
    await addDays(academy, TODAY, addDaysIso(TODAY, 3), { reason: "Recesso" });
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    const text = `Sem aula de ${dm(TODAY)} a ${dm(addDaysIso(TODAY, 3))}, para toda a academia. Motivo: Recesso.`;
    await expect(card(page, "Agenda de hoje")).toContainText("Hoje não tem aula.");
    // Uma vez só: no destaque, e não de novo na agenda.
    await expect(highlight(page)).toContainText(text);
    await expect(page.getByText(text)).toHaveCount(1);
    await look(page, "visao-geral-recesso");
    await page.goto(attendanceUrl(academy.slug));
    await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByText("Nenhuma aula neste dia.")).toHaveCount(0);
  });
});

test.describe("ausência combinada", () => {
  test.setTimeout(120_000);

  test("na resposta do aviso e na ficha: o aviso fecha, e a turma, a chamada e a ficha dizem até quando", async ({
    page,
  }) => {
    const academy = await createRollAcademy(uniqueSuffix());
    const grid = await gridClass(academy, "Adulto", { 0: "23:00" }, { minutes: 30 });
    const bruno = await addStudent(academy, "Bruno Viajante (fictício)");
    await enroll(academy, grid, bruno);
    const alert = openAlert(academy, bruno);
    const financial = await addMember(academy, "financial");
    const backOn = addDaysIso(TODAY, 10);
    const badge = `Ausência combinada até ${dm(addDaysIso(backOn, -1))}`;

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}/actions`);
    const box = page.locator(`[data-alert-id="${alert}"]`);
    const more = box.getByRole("button", { name: /^Mais/ });
    await waitForHydration(more);
    await more.click();
    await page.getByRole("menuitem", { name: "Avisou quando volta" }).click();
    const field = box.getByLabel("Volta em");
    await expect(field).toBeFocused();
    await expect(box).toContainText("Não muda a situação, a turma, as faltas nem a cobrança.");
    await look(page, "aviso-ausencia");
    await field.fill(backOn);
    await box.getByRole("button", { name: "Combinar ausência" }).click();
    await expect(page.getByText(`Volta em ${br(backOn)}, e o aviso`)).toBeVisible();
    await expect(box).toHaveCount(0);
    await page.goto(`/app/${academy.slug}/actions/${alert}`);
    await expect(page.getByText("Fechou sozinho: a ausência foi combinada.")).toBeVisible();

    // A turma e a chamada mostram, e ninguém é marcado sozinho.
    await page.goto(`/app/${academy.slug}/classes/${grid.id}`);
    await expect(page.getByText(badge)).toBeVisible();
    await page.goto(`/app/${academy.slug}/attendance/${await openRoll(academy.owner, grid, 0)}`);
    await expect(page.getByText(badge)).toBeVisible();
    await expect(page.getByRole("button", { name: "Justificada", pressed: true })).toHaveCount(0);
    await look(page, "chamada-ausencia");
    // Em 320 px, a data do selo não pode sair cortada.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 844 });
    const cut = await page.getByText(badge).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(cut).toBeLessThanOrEqual(0);
    await page.setViewportSize(size);

    // Na ficha: trocar a data e tirar.
    await page.goto(url.student(academy.slug, bruno));
    const section = card(page, "Ausência combinada");
    await expect(section).toContainText(`${badge}. Volta em ${br(backOn)}.`);
    const back = section.getByLabel("Volta em");
    await waitForHydration(back);
    await back.fill(TODAY);
    await section.getByRole("button", { name: "Trocar a data" }).click();
    await expect(section).toContainText("Escolha um dia de amanhã até 180 dias à frente.");
    await back.fill(addDaysIso(TODAY, 4));
    await section.getByRole("button", { name: "Trocar a data" }).click();
    await expect(section).toContainText(`Ausência combinada até ${dm(addDaysIso(TODAY, 3))}`);
    await section.scrollIntoViewIfNeeded();
    await look(page, "ficha-ausencia");
    await section.getByRole("button", { name: "Tirar a ausência" }).click();
    await expect(section).toContainText("Ausência combinada tirada.");
    await expect(section).toContainText("Avisou que vai viajar");

    // Combinou há três dias e veio hoje, antes da data: a turma e a chamada tiram o selo, e a ficha diz que voltou.
    ok(
      await academy.owner
        .rpc("set_planned_absence", { p_student_id: bruno, p_away_until: addDaysIso(TODAY, 5) })
        .then(({ error }) => ({ data: true, error })),
    );
    psql(
      `update public.student_planned_absences set updated_at = now() - interval '3 days' where student_id = '${bruno}'`,
    );
    await page.goto(`/app/${academy.slug}/attendance/${await openRoll(academy.owner, grid, 0)}`);
    const roll = page.getByRole("main");
    await expect(roll).toContainText("Ausência combinada até");
    const present = page.getByRole("button", { name: "Presente", exact: true });
    await waitForHydration(present);
    await present.click();
    await expect(present).toHaveAttribute("aria-pressed", "true");
    await expect(roll).not.toContainText("Ausência combinada até");
    await expect(async () => {
      await page.goto(`/app/${academy.slug}/classes/${grid.id}`);
      await expect(page.getByRole("main")).toContainText("Bruno Viajante", { timeout: 2_000 });
      await expect(page.getByRole("main")).not.toContainText("Ausência combinada até", {
        timeout: 500,
      });
    }).toPass();
    await page.goto(url.student(academy.slug, bruno));
    await expect(section).toContainText(`Voltou em ${br(TODAY)}, antes da data combinada`);
    await expect(page.getByRole("main")).not.toContainText("Ausência combinada até");
    await look(page, "ficha-voltou");

    // O financeiro não vê, nem no que o servidor manda.
    ok(
      await academy.owner
        .rpc("set_planned_absence", { p_student_id: bruno, p_away_until: addDaysIso(TODAY, 5) })
        .then(({ error }) => ({ data: true, error })),
    );
    await loginAs(page, financial, PASSWORD);
    const html = await (await page.goto(url.student(academy.slug, bruno)))!.text();
    expect(html).toContain("Bruno Viajante");
    expect(html).not.toMatch(/ausência combinada/i);
  });
});

test.describe("Sua semana", () => {
  test.setTimeout(120_000);

  test("os números, quem faltou a todas, o que entrou, e o professor só com as aulas dele", async ({
    page,
  }) => {
    const academy = await createRollAcademy(uniqueSuffix());
    const { owner, academyId, slug } = academy;
    const mine = await gridClass(
      academy,
      "Kids tarde",
      { 1: "07:00", 2: "07:00" },
      { instructorName: "Lia Professora (fictícia)" },
    );
    const other = await gridClass(academy, "Adulto manhã", { 3: "07:00", 4: "07:00" });
    const names = ["Ana Presente", "Beto Sumido", "Caio Viajante", "Duda Adulta"];
    const [ana, beto, caio, duda] = (await Promise.all(
      names.map((name) => addStudent(academy, `${name} (fictícia)`)),
    )) as [string, string, string, string];
    const since = (classId: string, student: string) =>
      owner.rpc("enroll_student", {
        p_class_id: classId,
        p_student_id: student,
        p_starts_on: daysAgo(20),
      });
    psql(
      `update public.students set enrolled_on = '${daysAgo(20)}' where academy_id = '${academyId}'`,
    );
    for (const student of [ana, beto, caio]) ok(await since(mine.id, student));
    ok(await since(other.id, duda));
    const roll = async (grid: typeof mine, ago: number, present: string[]) => {
      const id = await openRoll(owner, grid, ago);
      if (present.length > 0)
        ok(
          await owner.rpc("record_attendance", {
            p_session_id: id,
            p_entries: present.map((student_id) => ({ student_id, status: "present" })),
          }),
        );
      await closeRoll(owner, id);
    };
    await roll(mine, 1, [ana]);
    await roll(mine, 2, [ana]);
    await roll(other, 3, []);
    ok(
      await owner
        .rpc("cancel_session", {
          p_session_id: await openRoll(owner, other, 4),
          p_reason: "Professor doente",
        })
        .then(({ error }) => ({ data: true, error })),
    );
    // A matrícula de hoje não punha o aluno na chamada de um dia que já passou.
    ok(
      await owner
        .rpc("set_planned_absence", { p_student_id: caio, p_away_until: addDaysIso(TODAY, 5) })
        .then(({ error }) => ({ data: true, error })),
    );
    // Dois pagamentos na semana, um estornado; um na semana anterior.
    const planId = await addPlan(academy);
    const pay = async (student: string, cents: number, on: string, reverse = false) => {
      await subscribe(owner, student, planId, MONTH);
      await generate(owner, MONTH, academyId);
      const { data: invoice } = await owner
        .from("invoices")
        .select("id")
        .eq("student_id", student)
        .single();
      const payment = ok(
        await owner.rpc("record_payment", {
          p_invoice_id: invoice!.id,
          p_amount_cents: cents,
          p_paid_on: on,
          p_method: "pix",
          p_reference: none,
          p_request_id: crypto.randomUUID(),
        }),
      );
      if (reverse)
        ok(
          await owner
            .rpc("reverse_payment", { p_payment_id: payment, p_reason: "Lançado no aluno errado" })
            .then(({ error }) => ({ data: true, error })),
        );
    };
    await pay(ana, 12000, TODAY);
    await pay(beto, 5000, daysAgo(6), true);
    await pay(duda, 7000, daysAgo(8));

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${slug}`);
    const home = card(page, "Sua semana");
    await expect(home).toContainText("Aulas dadas3");
    await expect(home).toContainText(/Entrou.*120,00/);
    await expect(home).toContainText("3 alunos faltaram a todas as aulas, 1 deles com ausência");
    await home.scrollIntoViewIfNeeded();
    await look(page, "visao-geral-semana");
    await home.getByRole("link", { name: "Ver a semana" }).click();
    await expect(page).toHaveURL(url.week(slug));
    const stat = (label: string) =>
      page.locator('[data-slot="card"]').filter({
        has: page.getByRole("heading", { name: label, exact: true }),
      });
    await expect(stat("Aulas dadas")).toContainText("3Semana anterior: 0");
    await expect(page.getByRole("main")).toContainText("1 aula foi cancelada.");
    await expect(stat("Presença")).toContainText("29%Semana anterior: Sem dados");
    await expect(stat("Entrou")).toContainText(/120,00.*anterior:.*70,00/);
    const absent = card(page, "Faltaram a todas");
    const row = (name: string): Locator => absent.getByRole("listitem").filter({ hasText: name });
    await expect(row("Beto Sumido")).toContainText("Faltou às 2 aulas da semana, Kids tarde");
    const whatsapp = row("Beto Sumido").getByRole("link", { name: /^Abrir WhatsApp/ });
    await expect(whatsapp).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/5521977776666\?text=Oi%2C%20Beto!.*Sentimos%20a%20sua%20falta/,
    );
    await expectTapTarget(whatsapp);
    await expect(row("Caio Viajante")).toContainText(
      `Ausência combinada até ${dm(addDaysIso(TODAY, 5))}`,
    );
    await expect(row("Caio Viajante").getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await expect(absent.getByRole("listitem").last()).toContainText("Caio Viajante");
    await expect(absent).not.toContainText("Ana Presente");
    // Quem só teve uma aula vem depois de quem faltou a duas.
    await expect(absent.getByRole("listitem").nth(1)).toContainText(
      "Faltou à única aula da semana, Adulto manhã",
    );
    await look(page, "sua-semana");

    // O professor: só as aulas dele, sem dinheiro em lugar nenhum do que o servidor manda.
    const teacher = await addMember(academy, "instructor");
    await loginAs(page, teacher, PASSWORD);
    await page.goto(url.week(slug));
    await expect(page.getByText("ainda não está ligado a um cadastro de professor")).toBeVisible();
    psql(
      `update public.instructors i set membership_id = m.id
         from public.academy_memberships m
        where i.academy_id = '${academyId}' and i.full_name like 'Lia%'
          and m.academy_id = i.academy_id and m.role = 'instructor'`,
    );
    const html = await (await page.goto(url.week(slug)))!.text();
    expect(html).not.toMatch(/Entrou|R\$/);
    await expect(stat("Aulas dadas")).toContainText("2Semana anterior: 0");
    await expect(row("Beto Sumido")).toBeVisible();
    await expect(absent).not.toContainText("Duda Adulta");
    await look(page, "sua-semana-professor");

    const financial = await addMember(academy, "financial");
    await loginAs(page, financial, PASSWORD);
    await page.goto(url.week(slug));
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  });
});

test("experimental: Interessados pede a turma, e a chamada do dia mostra o nome e a idade", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const academy = await createRollAcademy(uniqueSuffix());
  const { owner, academyId, slug } = academy;
  const grid = await gridClass(academy, "Kids", { 0: "23:00" }, { minutes: 30 });
  const teacher = await addMember(academy, "instructor");
  const lead = ok(
    await owner.rpc("create_lead", {
      p_academy_id: academyId,
      p_source: "walk_in",
      p_full_name: "Marta Responsável (fictícia)",
      p_phone: "20977776666",
      p_email: "",
      p_for_minor: true,
      p_participant_first_name: "Otto",
      p_participant_age: 9,
      p_class_id: none,
      p_preferred_period: none,
      p_message: none,
    }),
  );
  await addDays(academy, TODAY, TODAY, { reason: "Torneio" });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${slug}/leads/${lead}`);
  const date = page.getByLabel("Data da aula");
  await waitForHydration(date);
  await date.fill(TODAY);
  await expect(
    page.getByText(
      "O professor vê o nome e a idade de quem vem na chamada desta turma, nesse dia.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Agendar aula" }).click();
  await expect(
    page.getByText("Escolha a turma: é nela que o professor vê quem vem."),
  ).toBeVisible();
  await look(page, "interessado-turma");
  await page.getByLabel("Turma", { exact: true }).selectOption(grid.id);
  // Num dia sem aula, avisa, sem o motivo e sem impedir; noutro dia, o aviso sai.
  const warning = page.getByRole("status").filter({ hasText: "está sem aula" });
  await expect(warning).toContainText(`Esta turma está sem aula em ${dm(TODAY)}.`);
  await expect(page.getByRole("main")).not.toContainText("Torneio");
  await date.fill(addDaysIso(TODAY, 7));
  await expect(warning).toHaveCount(0);
  await date.fill(TODAY);
  await expect(warning).toBeVisible();
  await look(page, "interessado-dia-sem-aula");
  await page.getByRole("button", { name: "Agendar aula" }).click();
  await expect(page.getByText("Aula experimental agendada.")).toBeVisible();

  await loginAs(page, teacher, PASSWORD);
  const html = await (await page.goto(
    `/app/${slug}/attendance/${await openRoll(owner, grid, 0)}`,
  ))!.text();
  await expect(page.getByText("Experimental hoje: Otto, 9 anos.")).toBeVisible();
  // Nada de contato nem do responsável.
  expect(html).not.toMatch(/Marta|20977776666|97777-6666/);
  await look(page, "chamada-experimental");
});

test("portal: a parada e o telefone da academia; sem telefone, nada; e o convite com a conta errada", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const { owner, academyId, slug } = academy;
  const grid = await gridClass(
    academy,
    "Adulto",
    Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, "19:00"])),
  );
  const email = `aluna-${id}@beltflow.test`;
  const student = await addStudent(academy, "Alice Portal (fictícia)");
  psql(`update public.students set email = '${email}' where id = '${student}'`);
  await enroll(academy, grid, student);
  const [from, to] = [TODAY, addDaysIso(TODAY, 4)];
  await addDays(academy, from, to, { reason: "Reforma do tatame" });
  const invite = async () =>
    ok(
      await owner.rpc("create_portal_invitation", {
        p_academy_id: academyId,
        p_kind: "student",
        p_target_id: student,
      }),
    )[0]!.token;
  const token = await invite();

  // A conta de outra pessoa no aparelho: a tela diz antes, e não oferece aceitar.
  const wrong = `alguem-${id}@beltflow.test`;
  await confirmedAccount(wrong, "Outra Pessoa (fictícia)");
  await loginAs(page, wrong, PASSWORD);
  await page.goto(`/invite/portal/${token}`);
  await expect(page.getByText("Este convite é para outro e-mail.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Aceitar/ })).toHaveCount(0);
  await look(page, "convite-conta-errada");
  await page.getByRole("button", { name: "Sair e entrar com o e-mail do convite" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);

  await confirmedAccount(email, "Alice Portal (fictícia)");
  await acceptByApi(email, token);
  const phone = (value: string | null) =>
    psql(
      `update public.academy_settings set phone = ${value ? `'${value}'` : "null"} where academy_id = '${academyId}'`,
    );
  await subscribe(owner, student, await addPlan(academy), MONTH);
  await generate(owner, MONTH, academyId);

  phone("21988887777");
  await loginAs(page, email, PASSWORD);
  const html = await (await page.goto(`/portal/${slug}`))!.text();
  expect(html).not.toContain("Reforma do tatame");
  const next = card(page, "Próximo treino");
  await expect(next).toContainText(`Sem aula até ${dm(to)}.`);
  await expect(next).toContainText(`${dm(addDaysIso(to, 1))}, 19:00`);
  const invoice = card(page, "Mensalidade");
  await expect(invoice.getByRole("link", { name: /^Ligar para a academia/ })).toHaveAttribute(
    "href",
    "tel:+5521988887777",
  );
  await expect(invoice.getByRole("link", { name: /^WhatsApp/ })).toHaveAttribute(
    "href",
    "https://wa.me/5521988887777",
  );
  await look(page, "portal-inicio");
  await page.goto(`/portal/${slug}/horarios`);
  await expect(
    page.getByText(`Sem aula até ${dm(to)}. Próximo treino: ${dm(addDaysIso(to, 1))}.`),
  ).toBeVisible();
  await page.goto(`/portal/${slug}/mensalidades`);
  await expect(page.getByRole("link", { name: /^Ligar para a academia/ })).toBeVisible();
  await look(page, "portal-mensalidades");

  // Fixo: só ligar. Sem telefone: nada.
  phone("2133334444");
  await page.goto(`/portal/${slug}`);
  await expect(invoice.getByRole("link", { name: /^Ligar para a academia/ })).toBeVisible();
  await expect(invoice.getByRole("link", { name: /^WhatsApp/ })).toHaveCount(0);
  phone(null);
  await page.goto(`/portal/${slug}`);
  await expect(invoice).toContainText("O pagamento é feito direto com a academia.");
  await expect(invoice.getByRole("link", { name: /Ligar|WhatsApp/ })).toHaveCount(0);
});
