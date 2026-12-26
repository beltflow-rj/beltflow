import { expect, type Page, test } from "./fixtures";

import {
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  PASSWORD,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  actionsUrl,
  addClass,
  addMember,
  addRoll,
  addStudent,
  createNeverCameAcademy,
  daysAgo,
  type NeverCameAcademy,
  neverCameUrl,
} from "./never-came-helpers";
import { reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";
import { importStudents } from "./portal-invites-helpers";
import { psql } from "./site-helpers";

// Sprint 15 — "Ainda não vieram", nas Ações: o aluno ativo que levou falta e nunca treinou. Só dono e administrador.
// Academia descartável por teste; dados sintéticos. A equipe roda no computador; o celular, nas larguras de 375 e 320.

const br = (iso: string) => iso.split("-").reverse().join("/");
const section = (page: Page) => page.getByRole("region", { name: /^Ainda não vieram/ });
const rows = (page: Page) => section(page).getByRole("listitem");
const pill = (page: Page) =>
  page
    .getByRole("navigation", { name: "Filtrar avisos" })
    .getByRole("link", { name: /^Ainda não vieram/ });
const INSTRUCTION = "Quem parou de vez, mude o status na ficha";

/** `count` alunos que faltaram há 10 dias e nunca vieram, numa turma só. */
async function seedNeverCame(academy: NeverCameAcademy, count: number, label = "Aluno") {
  const classId = await addClass(academy, "Adulto Noite");
  const names = Array.from(
    { length: count },
    (_, i) => `${label} ${String(i + 1).padStart(2, "0")} ${academy.id}`,
  );
  const ids: string[] = [];
  for (const name of names) ids.push(await addStudent(academy, name, [classId]));
  await addRoll(academy, classId, 10, Object.fromEntries(ids.map((id) => [id, "absent"])));
  return { classId, names, ids };
}

test.describe("Ainda não vieram: a equipe", () => {
  test.skip(({ isMobile }) => isMobile, "O celular tem o próprio teste, no fim do arquivo.");
  test.setTimeout(120_000);

  test("mostra quem levou falta e nunca veio, da falta mais antiga para a mais nova, até a primeira presença", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academy = await createNeverCameAcademy(id);
    const { owner } = academy;
    const night = await addClass(academy, "Adulto Noite");
    const kids = await addClass(academy, "Kids Tarde");
    const closed = await addClass(academy, "Turma Encerrada");
    const add = (first: string, classIds = [night], status?: "experimental") =>
      addStudent(academy, `${first} ${id}`, classIds, status);

    // Entram: 7 dias da primeira falta já bastam. A Zoe faltou duas vezes: vale a primeira.
    const zoe = await add("Zoe", [night, kids]);
    const caio = await add("Caio");
    const nina = await add("Nina");
    // Não entram, cada um por um motivo.
    const davi = await add("Davi"); // faltou só há 6 dias
    const eva = await add("Eva"); // já veio
    const fabio = await add("Fábio"); // só falta justificada
    const gil = await add("Gil", [night], "experimental");
    const hugo = await add("Hugo"); // afastado
    const iara = await add("Iara"); // arquivada
    const joao = await add("João"); // saiu da turma
    const karen = await add("Karen", [closed]); // a turma foi arquivada
    const lia = await add("Lia"); // a falta é de aula cancelada

    // A falta mais antiga da Zoe entra no banco depois da outra: quem decide é a data da aula.
    await addRoll(academy, night, 9, { [zoe]: "absent" });
    await addRoll(academy, kids, 20, { [zoe]: "absent" });
    await addRoll(academy, night, 10, {
      ...Object.fromEntries([eva, gil, hugo, iara, joao].map((student) => [student, "absent"])),
      [fabio]: "excused",
    });
    await addRoll(academy, closed, 10, { [karen]: "absent" });
    const annulled = await addRoll(academy, night, 8, { [lia]: "absent", [nina]: "present" });
    await addRoll(academy, night, 7, { [caio]: "absent", [nina]: "absent" });
    await addRoll(academy, night, 6, { [davi]: "absent" });
    await addRoll(academy, night, 3, { [eva]: "present" });

    const done = async (call: PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await call;
      expect(error, error?.message).toBeNull();
    };
    await done(
      owner.rpc("change_student_status", {
        p_student_id: hugo,
        p_to: "on_leave",
        p_reason: "Teste",
      }),
    );
    await done(owner.rpc("set_student_archived", { p_student_id: iara, p_archived: true }));
    await done(owner.rpc("set_class_archived", { p_class_id: closed, p_archived: true }));
    // Só pelo banco: a matrícula encerrada ontem e a aula cancelada que tinha marcação (o app recusa cancelar).
    psql(
      `update public.class_enrollments set ends_on = '${daysAgo(1)}'
       where academy_id = '${academy.academyId}' and student_id = '${joao}'`,
    );
    psql(
      `update public.class_sessions set status = 'cancelled', cancel_reason = 'Teste'
       where academy_id = '${academy.academyId}' and id = '${annulled}'`,
    );

    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(actionsUrl(academy.slug));
    // O começo do texto são as iniciais do avatar. Sem telefone, a linha diz por que não há "Abrir WhatsApp".
    const noPhone = "Sem telefone no cadastro\\. Fale pessoalmente ou complete o cadastro\\.";
    await expect(rows(page)).toHaveText([
      new RegExp(
        `Zoe ${id}Adulto Noite, Kids TardePrimeira falta em ${br(daysAgo(20))}, há 20 dias${noPhone}$`,
      ),
      new RegExp(`Caio ${id}Adulto NoitePrimeira falta em ${br(daysAgo(7))}, há 7 dias${noPhone}$`),
      new RegExp(`Nina ${id}Adulto NoitePrimeira falta em ${br(daysAgo(7))}, há 7 dias${noPhone}$`),
    ]);
    await expect(section(page)).toContainText(
      "Alunos ativos que já levaram falta e ainda não tiveram nenhuma presença. Quem parou de vez, mude o status na ficha; quem vai voltar fica aqui até o primeiro treino.",
    );

    // Não é aviso: a contagem dos avisos fica em zero, e a tela não diz que está tudo em dia.
    const main = page.getByRole("main");
    await expect(main).toContainText("Nenhum aviso agora. 3 alunos ainda não vieram.");
    await expect(main).not.toContainText(/nada pedindo ação|tudo em dia/i);
    await expect(section(page).getByRole("button")).toHaveCount(0);
    await expect(pill(page)).toHaveText("Ainda não vieram3");
    await expect(
      page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link").first(),
    ).toHaveText("Todos0");

    // A pílula mostra só a lista; o nome leva à ficha.
    await pill(page).click();
    await expect(page).toHaveURL(neverCameUrl(academy.slug));
    await expect(pill(page)).toHaveAttribute("aria-current", "page");
    await expect(rows(page)).toHaveCount(3);
    await rows(page)
      .getByRole("link", { name: `Zoe ${id}` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/students/${zoe}$`));
    await expect(page.getByRole("heading", { level: 1, name: `Zoe ${id}` })).toBeVisible();

    // Quem parou de vez: o status muda na ficha, como o texto manda, e ele sai da lista já ao voltar.
    const status = page.getByLabel("Novo status");
    await waitForHydration(status);
    await status.selectOption("inactive");
    await page.getByRole("button", { name: "Mudar status" }).click();
    await expect(page.getByText("Status atualizado.")).toBeVisible();
    await page.goBack();
    await expect(rows(page)).toHaveCount(2);
    await expect(section(page)).not.toContainText("Zoe");

    // A primeira presença também tira. Sem ninguém, a tela volta a dizer que está em dia.
    await addRoll(academy, night, 1, { [caio]: "present", [nina]: "present" });
    await page.reload();
    await expect(main.getByText("Ninguém em “Ainda não vieram”.")).toBeVisible();
    await main.getByRole("link", { name: "Ver todos os avisos" }).click();
    await expect(main.getByText("Tudo em dia por aqui")).toBeVisible();
    await expect(main).toContainText("Nada pedindo ação agora.");
    await expect(pill(page)).toHaveCount(0);
  });

  test("mais de dez: os dez primeiros e o link para todos", async ({ page }) => {
    const academy = await createNeverCameAcademy(uniqueSuffix());
    const { names } = await seedNeverCame(academy, 12);
    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(actionsUrl(academy.slug));
    await expect(pill(page)).toHaveText("Ainda não vieram12");
    await expect(rows(page)).toHaveCount(10);
    await expect(rows(page).last()).toContainText(names[9]!);
    await expect(section(page)).toContainText("E mais 2 alunos.");
    await section(page).getByRole("link", { name: "Ver todos os que ainda não vieram" }).click();
    await expect(page).toHaveURL(neverCameUrl(academy.slug));
    await expect(rows(page)).toHaveCount(12);
    await expect(section(page)).not.toContainText("E mais");
  });

  test("professor e financeiro não recebem nada, e cada academia só vê os seus", async ({
    page,
  }) => {
    const [here, there] = [
      await createNeverCameAcademy(uniqueSuffix()),
      await createNeverCameAcademy(uniqueSuffix()),
    ];
    const [ivo] = (await seedNeverCame(here, 1, "Ivo")).names as [string];
    const [zeca] = (await seedNeverCame(there, 1, "Zeca")).names as [string];
    const instructor = await addMember(here, "instructor");
    const financial = await addMember(here, "financial");

    // O papel que não vê não recebe nem a contagem, com ou sem o endereço da lista: nada no que o servidor manda.
    for (const email of [instructor, financial]) {
      await loginAs(page, email, PASSWORD);
      for (const url of [actionsUrl(here.slug), neverCameUrl(here.slug)]) {
        const html = await (await page.goto(url))!.text();
        expect(html).toContain("Filtrar avisos");
        expect(html).not.toMatch(/ainda não v(eio|ieram)|Primeira falta/i);
        expect(html).not.toContain(ivo);
        await expect(
          page.getByRole("navigation", { name: "Filtrar avisos" }).getByRole("link").first(),
        ).toHaveAttribute("aria-current", "page");
      }
    }

    // A mesma pessoa nas duas academias: a RLS deixa ler as duas, e cada lista é só da academia da página.
    await addMember(there, "admin", here.ownerEmail);
    await loginAs(page, here.ownerEmail, PASSWORD);
    for (const [academy, mine, other] of [
      [here, ivo, zeca],
      [there, zeca, ivo],
    ] as const) {
      await page.goto(neverCameUrl(academy.slug));
      await expect(rows(page)).toHaveCount(1);
      await expect(section(page)).toContainText(mine);
      await expect(section(page)).not.toContainText(other);
    }
  });

  test("academia suspensa: a lista continua, sem mandar mudar o que não muda", async ({ page }) => {
    const academy = await createNeverCameAcademy(uniqueSuffix());
    const { names } = await seedNeverCame(academy, 1);
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(actionsUrl(academy.slug));
    await expect(section(page)).toContainText(INSTRUCTION);
    try {
      await suspendAcademy(academy.academyId);
      await page.goto(actionsUrl(academy.slug));
      await expect(rows(page)).toHaveCount(1);
      await expect(rows(page).getByRole("link", { name: names[0]! })).toBeVisible();
      await expect(section(page)).toContainText("ainda não tiveram nenhuma presença.");
      await expect(section(page)).not.toContainText(INSTRUCTION);
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
  });
});

test.describe("Ainda não vieram: no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "No computador, os testes da equipe já cobrem.");

  test("a lista cheia cabe em 375 e em 320 px, com nome e turma compridos", async ({ page }) => {
    test.setTimeout(120_000);
    const academy = await createNeverCameAcademy(uniqueSuffix());
    const { names } = await seedNeverCame(academy, 11);
    const long = await addClass(academy, `Competição ${"M".repeat(60)}`);
    const longName = `Maximiliana ${"W".repeat(60)} da Conceição`;
    const student = await addStudent(academy, longName, [long]);
    await addRoll(academy, long, 25, { [student]: "absent" });
    await loginAs(page, academy.ownerEmail, PASSWORD);

    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      for (const url of [actionsUrl(academy.slug), neverCameUrl(academy.slug)]) {
        await page.goto(url);
        // A falta mais antiga vem primeiro; nome e turma quebram a linha: nada sai da tela nem é cortado.
        await expect(rows(page).first()).toContainText(longName);
        await expectNoHorizontalScroll(page);
        const cut = await section(page)
          .getByRole("list")
          .evaluate((list) => list.scrollWidth - list.clientWidth);
        expect(cut, `cortado em ${width} px`).toBeLessThanOrEqual(0);
        for (const link of [
          rows(page).first().getByRole("link"),
          rows(page).getByRole("link", { name: names[0]! }),
        ]) {
          await expectWithinScreenWidth(page, link);
          await expectTapTarget(link);
        }
      }
      await page.goto(actionsUrl(academy.slug));
      const all = section(page).getByRole("link", { name: "Ver todos os que ainda não vieram" });
      await expectWithinScreenWidth(page, all);
      await expectTapTarget(all);
      // A pílula escolhida fica à vista na faixa, sem ninguém rolar.
      await page.goto(neverCameUrl(academy.slug));
      await waitForHydration(pill(page));
      await expectTapTarget(pill(page));
      await expect
        .poll(async () => {
          const box = await pill(page).boundingBox();
          return box ? box.x >= 0 && box.x + box.width <= width + 0.5 : false;
        })
        .toBe(true);
    }
  });
});

test("a conversa certa para o novo e para quem veio da planilha, e a hora em que cada uma foi aberta", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const id = uniqueSuffix();
  const academy = await createNeverCameAcademy(id);
  const night = await addClass(academy, "Adulto Noite");
  const fresh = await addStudent(academy, `Nilo Novo ${id}`, [night]);
  const old = await addStudent(academy, `Olga Antiga ${id}`, [night]);
  const [sheet] = (await importStudents({ ...academy, classes: { kids: night, adults: night } }, [
    { full_name: `Paulo Planilha ${id}`, birth_date: "1995-05-20", phone: "21977776666" },
  ])) as [string];
  // Só pelo banco: a matrícula antiga, e a turma do importado desde antes da falta.
  psql(`
    update public.students set phone = '21988887777' where id in ('${fresh}', '${old}');
    update public.students set enrolled_on = '2022-03-01' where id = '${old}';
    update public.students set enrolled_on = '${daysAgo(20)}' where id = '${sheet}'`);
  const { error } = await academy.owner.rpc("enroll_student", {
    p_class_id: night,
    p_student_id: sheet,
    p_starts_on: daysAgo(20),
  });
  expect(error, error?.message).toBeNull();
  await addRoll(academy, night, 10, { [fresh]: "absent", [old]: "absent", [sheet]: "absent" });

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(neverCameUrl(academy.slug));
  await expect(rows(page)).toHaveCount(3);
  const row = (name: string) => rows(page).filter({ hasText: name });
  const chat = (name: string) => row(name).getByRole("link", { name: /^Abrir WhatsApp/ });
  const text = async (name: string) =>
    decodeURIComponent((await chat(name).getAttribute("href")) ?? "");
  expect(await text("Nilo Novo")).toContain("Quer combinar o primeiro treino?");
  for (const name of ["Olga Antiga", "Paulo Planilha"]) {
    expect(await text(name)).toContain("Sentimos a sua falta nos treinos. Está tudo bem?");
    expect(await text(name)).not.toContain("primeiro treino");
  }

  await page.context().route("https://wa.me/**", (route) => route.fulfill({ body: "ok" }));
  await waitForHydration(chat("Olga Antiga"));
  const [popup] = await Promise.all([page.waitForEvent("popup"), chat("Olga Antiga").click()]);
  await popup.close();
  const OPENED = /Aberto hoje às \d{2}:\d{2}/;
  await expect(row("Olga Antiga")).toContainText(OPENED);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.reload();
  await expect(row("Olga Antiga")).toContainText(OPENED);
  await expect(row("Nilo Novo")).not.toContainText(OPENED);
  await expectNoHorizontalScroll(page);
  const kept = () =>
    page.evaluate(() => Object.entries(localStorage).filter(([key]) => /whatsapp/.test(key)));
  const [saved] = await kept();
  expect(Object.keys(JSON.parse(saved![1]) as object)).toEqual([old]);

  // "Sair" apaga.
  const menu = page.getByRole("button", { name: "Abrir menu" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Sair" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/login/);
  expect(await kept()).toEqual([]);
});
