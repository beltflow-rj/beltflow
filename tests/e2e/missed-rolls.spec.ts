import { expect, type Locator, type Page, test } from "./fixtures";

import { formatDateBR } from "./certificates-helpers";
import {
  card,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectTimeRangesOnOneLineAt,
  expectWithinScreenWidth,
  PASSWORD,
  slotCards,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  addMember,
  attendanceUrl,
  createRollAcademy,
  daysAgo,
  gridClass,
  moveClass,
  openedLongAgo,
  openRoll,
  recordExtra,
  sessionsOn,
  startedLongAgo,
  takeRoll,
} from "./missed-rolls-helpers";
import { reactivateIfSuspended, suspendAcademy } from "./pilot-helpers";
import { loginAs } from "./portal-helpers";

// Sprint 15, parte A — as aulas da grade em que ninguém abriu a chamada: na Frequência, com "Abrir chamada" e "Não
// houve aula", e na Visão geral, com quantas são. Academias descartáveis; dados sintéticos.

const COPY = "Para fazer agora, copie do controle que vocês usam";
const missed = (page: Page) => page.getByRole("region", { name: "Aulas sem chamada" });
const rows = (page: Page, text: string | RegExp = /./) =>
  missed(page).getByRole("listitem").filter({ hasText: text });
/** A linha da aula de tantos dias atrás. */
const rowOn = (page: Page, ago: number) =>
  rows(page).filter({ has: page.locator(`[name="sessionDate"][value="${daysAgo(ago)}"]`) });
const openButton = (row: Locator) => row.getByRole("button", { name: /^Abrir chamada/ });
const skipButton = (row: Locator) => row.getByRole("button", { name: /^Não houve aula/ });
const agenda = (page: Page) => card(page, "Agenda de hoje");

/** Abre o motivo na linha da aula, escreve e confirma. */
async function skip(row: Locator, reason: string) {
  await waitForHydration(skipButton(row));
  await skipButton(row).click();
  await row.getByLabel("Motivo").fill(reason);
  await row.getByRole("button", { name: "Confirmar que não houve" }).click();
}

test.setTimeout(150_000);

test("a conta começa na primeira chamada da academia; abrir a aula tira ela da lista e da Visão geral", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00", 3: "07:00" }, "Rita (fictícia)");
  const home = `/app/${academy.slug}`;
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const nothingMissed = async () => {
    await page.goto(attendanceUrl(academy.slug));
    await expect(page.getByRole("heading", { level: 1, name: "Frequência" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /^Hoje, / })).toBeVisible();
    await expect(missed(page)).toHaveCount(0);
    await page.goto(home);
    await expect(agenda(page)).toBeVisible();
    await expect(agenda(page)).not.toContainText("sem chamada");
  };

  // Primeiro dia: a grade já existe, e ninguém abriu nenhuma chamada.
  await nothingMissed();
  // Registrar hoje uma aula antiga também é o primeiro dia: não traz a semana.
  const first = await recordExtra(academy, kids, 20);
  await nothingMissed();

  // A mesma chamada, se tivesse sido aberta há um mês: as duas da semana aparecem, a mais recente antes.
  openedLongAgo(academy, first);
  await page.goto(home);
  await expect(agenda(page)).toContainText("2 aulas dos últimos 7 dias ficaram sem chamada.");
  const link = agenda(page).getByRole("link", { name: "Ver quais foram" });
  await expectTapTarget(link);
  await link.click();
  await expect(page).toHaveURL(/\/attendance#aulas-sem-chamada$/);
  await expect(missed(page).getByRole("heading")).toBeInViewport();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText(/Ontem, .+, 07:00–08:00/);
  await expect(rows(page).first()).toContainText("Professor: Rita (fictícia)");
  await expect(missed(page)).toContainText(COPY);

  await waitForHydration(openButton(rows(page).first()));
  await openButton(rows(page).first()).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Infantil" })).toBeVisible();
  await expect(page.getByText(/^Ontem, .+, 07:00–08:00$/)).toBeVisible();

  // Aberta, ela passa para "Chamadas em aberto".
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).not.toContainText("Ontem");
  await expect(page.getByRole("region", { name: "Chamadas em aberto" })).toContainText("Ontem, ");
  await page.goto(home);
  await expect(agenda(page)).toContainText("1 aula dos últimos 7 dias ficou sem chamada.");
});

test("Não houve aula pede o motivo, tira a aula da lista, e Reabrir aula desfaz", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00" });
  await startedLongAgo(academy, kids);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  const row = rows(page, "Infantil");
  await waitForHydration(skipButton(row));
  await skipButton(row).click();
  const reason = row.getByLabel("Motivo");
  await expect(reason).toBeFocused();

  // Sem motivo, não vai; o foco volta para o campo, com o que foi digitado.
  await reason.fill("ab");
  await row.getByRole("button", { name: "Confirmar que não houve" }).click();
  await expect(
    row.getByText("Informe o motivo do cancelamento (de 3 a 300 caracteres)."),
  ).toBeVisible();
  await expect(reason).toBeFocused();
  await expect(reason).toHaveValue("ab");
  await row.getByRole("button", { name: "Voltar" }).click();
  await expect(skipButton(row)).toBeFocused();
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([]);

  // Era a única: a seção some, e a resposta fica, com o foco.
  await skip(row, "Feriado municipal");
  const result = page.getByText(
    `Registrado: não houve aula de Infantil em ${formatDateBR(daysAgo(1))}, às 07:00.`,
  );
  await expect(result).toBeVisible();
  await expect(page.locator(":focus")).toContainText("Reabrir aula");
  await expect(missed(page)).toHaveCount(0);
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([
    { status: "cancelled", cancel_reason: "Feriado municipal" },
  ]);

  // O caminho que a resposta ensina: o dia, Ver chamada, Reabrir aula.
  await page.getByRole("link", { name: "Ontem", exact: true }).click();
  const slot = slotCards(page, "Infantil");
  await expect(slot).toContainText("Cancelada: Feriado municipal");
  await slot.getByRole("link", { name: /^Ver chamada/ }).click();
  const reopen = page.getByRole("button", { name: "Reabrir aula" });
  await waitForHydration(reopen);
  await reopen.click();
  await page.getByRole("button", { name: "Confirmar e reabrir" }).click();
  await expect(page.getByText("Aula reaberta. Já dá para fazer a chamada.")).toBeVisible();
  await page.goto(attendanceUrl(academy.slug));
  await expect(page.getByRole("region", { name: "Chamadas em aberto" })).toContainText("Infantil");
  await expect(missed(page)).toHaveCount(0);
});

test("com a tela velha: a aula que alguém abriu não é cancelada, e a já cancelada só sai da lista", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00" });
  const adults = await gridClass(academy, "Adulto", { 1: "19:00" });
  await startedLongAgo(academy, kids);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(2);

  await openRoll(academy.owner, kids, 1);
  await skip(rows(page, "Infantil"), "Feriado");
  const refusal = "Alguém já abriu a chamada desta aula. Recarregue a página para ver.";
  await expect(rows(page, "Infantil").getByText(refusal)).toBeVisible();
  await expect(rows(page, "Infantil").getByLabel("Motivo")).toHaveValue("Feriado");
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([
    { status: "open", cancel_reason: null },
  ]);

  const other = await openRoll(academy.owner, adults, 1);
  const cancelled = await academy.owner.rpc("cancel_session", {
    p_session_id: other,
    p_reason: "Chuva forte",
  });
  expect(cancelled.error, cancelled.error?.message).toBeNull();
  await skip(rows(page, "Adulto"), "Feriado");
  await expect(page.getByText(/^Registrado: não houve aula de Adulto em /)).toBeVisible();
  // O motivo de quem cancelou antes fica.
  expect(await sessionsOn(academy.owner, adults, 1)).toEqual([
    { status: "cancelled", cancel_reason: "Chuva forte" },
  ]);
});

test("a turma que mudou de hora e voltou: a chamada feita não vira aula sem chamada; com uma por fazer, não está em dia", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const adults = await gridClass(academy, "Adulto", { 1: "19:00", 2: "19:00" });
  await startedLongAgo(academy, adults);
  await recordExtra(academy, adults, 0);
  // Uns dias às 19:30, com a chamada feita só ontem; depois, de volta às 19:00.
  await takeRoll(academy.owner, await moveClass(academy, adults, "19:30"), 1);
  await moveClass(academy, adults, "19:00");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText("1 aula dos últimos 7 dias ficou sem chamada.");
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(1);
  await expect(rowOn(page, 2)).toContainText("19:00–20:00");

  // A chamada de hoje está fechada, e a lista logo abaixo tem uma por fazer.
  const highlight = page.getByRole("region", { name: "Chamada de hoje fechada", exact: true });
  await expect(highlight).toContainText("1 aula de outro dia ficou sem chamada.");
  await highlight.getByRole("link", { name: "Ver qual foi" }).click();
  await expect(page).toHaveURL(/#aulas-sem-chamada$/);
  await skip(rows(page), "Feriado");
  await expect(page.getByRole("region", { name: "Chamada em dia", exact: true })).toBeVisible();
  await expect(missed(page)).toHaveCount(0);
});

test("o professor perde os botões depois de 48 horas, o financeiro não vê, e a academia suspensa só lê", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00", 4: "07:00" });
  await startedLongAgo(academy, kids);
  const instructor = await addMember(academy, "instructor");
  const financial = await addMember(academy, "financial");
  const home = `/app/${academy.slug}`;

  await loginAs(page, instructor, PASSWORD);
  await page.goto(home);
  await expect(agenda(page)).toBeVisible();
  await expect(agenda(page)).not.toContainText("sem chamada");
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(2);
  const old = rows(page).nth(1);
  await expect(old).toContainText("Prazo do professor encerrado.");
  await expect(old.getByRole("button")).toHaveCount(0);
  await expect(openButton(rows(page).first())).toBeVisible();
  await skip(rows(page).first(), "Professor em viagem");
  await expect(page.getByText(/^Registrado: não houve aula de Infantil em /)).toBeVisible();
  // Sobrou só a que ele não abre mais: o texto não manda copiar do controle.
  await expect(rows(page)).toHaveCount(1);
  await expect(missed(page)).not.toContainText(COPY);

  await loginAs(page, financial, PASSWORD);
  for (const path of [home, attendanceUrl(academy.slug)]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    // Nem escondido: o que o papel não vê não chega ao navegador.
    expect(await (await page.request.get(path)).text(), path).not.toMatch(
      /ficou sem chamada|ficaram sem chamada|Aulas sem chamada|aulas-sem-chamada/,
    );
  }

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(home);
  await expect(agenda(page)).toContainText("1 aula dos últimos 7 dias ficou sem chamada.");
  try {
    await suspendAcademy(academy.academyId);
    await page.goto(home);
    await expect(agenda(page)).toBeVisible();
    await expect(agenda(page)).not.toContainText("sem chamada");
    await page.goto(attendanceUrl(academy.slug));
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).getByRole("button")).toHaveCount(0);
    await expect(missed(page)).not.toContainText(COPY);
  } finally {
    await reactivateIfSuspended(academy.academyId);
  }
});

test("lista comprida cabe no celular; quem trabalha em duas academias vê em cada uma só as aulas dela", async ({
  page,
}) => {
  const id = uniqueSuffix();
  const academy = await createRollAcademy(id);
  const other = await createRollAcademy(`${id}b`);
  // O dono da primeira dá aula na segunda: o banco deixa essa conta ler as duas, e quem separa é o app.
  await addMember(other, "instructor", academy.ownerEmail);
  const kids = await gridClass(
    academy,
    `Infantil e juvenil de competição, com ${"quimono".repeat(5)}`,
    { 0: "07:00", 1: "07:00", 2: "07:00", 3: "07:00", 4: "07:00", 5: "07:00", 6: "07:00" },
    "Maximiliano Wanderley Albuquerque de Vasconcelos (fictício)",
  );
  await gridClass(academy, "Adulto", { 1: "19:00", 2: "19:00" });
  const theirs = await gridClass(other, "Turma da outra academia", { 1: "10:00" });
  await startedLongAgo(other, theirs);
  await recordExtra(other, theirs, 0);

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(other.slug));
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Turma da outra academia");
  // A outra já abriu chamadas, e esta ainda não: aqui a conta não começou.
  await page.goto(attendanceUrl(academy.slug));
  await expect(page.getByRole("heading", { level: 2, name: /^Hoje, / })).toBeVisible();
  await expect(missed(page)).toHaveCount(0);

  await startedLongAgo(academy, kids);
  await page.goto(attendanceUrl(academy.slug));
  const list = missed(page);
  const more = list.locator("summary");
  await expect(more).toHaveText("Mais 3 aulas");
  await expect(rows(page).filter({ visible: true })).toHaveCount(6);
  expect(await page.content()).not.toContain("Turma da outra academia");
  await expectTapTarget(more);
  await more.click();
  await expect(rows(page).filter({ visible: true })).toHaveCount(9);

  // Os números da outra academia, trocados à mão na tela desta: o servidor não os acha.
  const row = rows(page).first();
  await waitForHydration(skipButton(row));
  await skipButton(row).click();
  await row.locator("form").evaluate(
    (form, ids) => {
      for (const [name, value] of Object.entries(ids)) {
        (form.querySelector(`[name="${name}"]`) as HTMLInputElement).value = value;
      }
    },
    { classId: theirs.id, scheduleId: theirs.schedules[1]! },
  );
  await row.getByLabel("Motivo").fill("Feriado");
  await row.getByRole("button", { name: "Confirmar que não houve" }).click();
  await expect(row.getByText("Registro não encontrado.")).toBeVisible();
  expect(await sessionsOn(other.owner, theirs, 1)).toEqual([]);

  // Do celular mais estreito ao computador, com o motivo aberto numa linha.
  const before = page.viewportSize()!;
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await expectNoHorizontalScroll(page);
    for (const control of [
      openButton(rows(page).nth(1)),
      skipButton(rows(page).nth(1)),
      row.getByLabel("Motivo"),
      row.getByRole("button", { name: "Confirmar que não houve" }),
      row.getByRole("button", { name: "Voltar" }),
      more,
    ]) {
      await expectWithinScreenWidth(page, control);
      await expectTapTarget(control);
    }
  }
  await page.setViewportSize(before);
  expect(await expectTimeRangesOnOneLineAt(page, list)).toBe(9);

  // Resolver uma aula não mexe nas outras: o motivo já escrito na primeira das recolhidas continua lá.
  await skipButton(rowOn(page, 5)).click();
  await rowOn(page, 5).getByLabel("Motivo").fill("Viagem para o campeonato");
  await skip(rowOn(page, 3), "Feriado");
  await expect(rows(page)).toHaveCount(8);
  await expect(more).toHaveText("Mais 3 aulas");
  await expect(rowOn(page, 5).getByLabel("Motivo")).toHaveValue("Viagem para o campeonato");

  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText("8 aulas dos últimos 7 dias ficaram sem chamada.");
  await page.setViewportSize({ width: 320, height: 812 });
  await expectNoHorizontalScroll(page);
  await expectWithinScreenWidth(page, agenda(page).getByRole("link", { name: "Ver quais foram" }));
  // O botão da aula de hoje não passa da coluna do cartão: caber na tela não basta.
  const rightEdge = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return box.x + box.width;
  };
  expect(await rightEdge(openButton(agenda(page)))).toBeLessThanOrEqual(
    (await rightEdge(agenda(page).getByRole("list"))) + 0.5,
  );
});
