import { expect, type Locator, type Page, test } from "./fixtures";

import { formatDateBR } from "./certificates-helpers";
import {
  card,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectTimeRangesOnOneLineAt,
  expectWithinScreenWidth,
  openAppMenu,
  PASSWORD,
  slotCards,
  timeInAcademyIn,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import {
  addMember,
  attendanceUrl,
  closeRoll,
  createRollAcademy,
  daysAgo,
  gridClass,
  holdActions,
  movedAt,
  moveClass,
  openedLongAgo,
  openedOn,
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
/** O cartão de destaque da Frequência, pelo título. */
const highlight = (page: Page, title: string) =>
  page.getByRole("region", { name: title, exact: true });
/** O cartão de destaque de qualquer das duas telas. */
const highlightCard = (page: Page) => page.locator('[data-slot="highlight-card"]');

/** Os dias da faixa cujo texto passa da caixa do link, ou o link, da faixa. */
const cutDays = (page: Page) =>
  page.getByRole("navigation", { name: "Escolher o dia" }).evaluate((nav) => {
    const strip = nav.querySelector("ol")!.getBoundingClientRect();
    return [...nav.querySelectorAll("ol a")].flatMap((link) => {
      const box = link.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(link.querySelector("span")!);
      const { left, right } = text.getBoundingClientRect();
      const fits =
        left >= box.left &&
        right <= box.right &&
        box.left >= strip.left &&
        box.right <= strip.right + 0.5;
      return fits ? [] : [link.textContent];
    });
  });

/** Volta ao campo e continua escrevendo do fim do que já está nele. */
async function writeOn(field: Locator, text: string) {
  await field.click();
  await field.evaluate((el: HTMLTextAreaElement) =>
    el.setSelectionRange(el.value.length, el.value.length),
  );
  await field.page().keyboard.type(text);
}

/** Onde a página está rolada, já com o próximo desenho feito. */
const scrolledTo = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.scrollY))),
      ),
  );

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
  const kids = await gridClass(
    academy,
    "Infantil",
    { 1: "07:00", 3: "07:00" },
    { instructorName: "Rita (fictícia)" },
  );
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
  await expect(agenda(page)).toContainText("2 aulas de outros dias ficaram sem chamada.");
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
  await expect(agenda(page)).toContainText("1 aula de outro dia ficou sem chamada.");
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

test("com sinal fraco, a resposta de uma aula não tira do campo quem já escreve o motivo de outra", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00" });
  const adults = await gridClass(academy, "Adulto", { 1: "19:00" });
  await gridClass(academy, "Feminina", { 1: "10:00" });
  await startedLongAgo(academy, kids);
  // Com o teclado aberto, o celular fica com perto de metade da tela: uma linha não divide a tela com a outra.
  await page.setViewportSize({ width: 375, height: 400 });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  const first = rows(page, "Infantil");
  const second = rows(page, "Adulto");
  const typing = second.getByLabel("Motivo");
  const answer = await holdActions(page);

  // A recusa do motivo curto de uma chega no meio do motivo da outra.
  await skip(first, "ok");
  await skipButton(second).click();
  await expect(typing).toBeFocused();
  await page.keyboard.type("Professor doente");
  await expect(first.getByLabel("Motivo")).not.toBeInViewport();
  const top = await scrolledTo(page);
  await answer();
  await expect(first.getByText(/^Informe o motivo do cancelamento/)).toBeVisible();
  // Nem a tela sai do lugar.
  expect(await scrolledTo(page)).toBe(top);
  await page.keyboard.type(", sem substituto");
  await expect(first.getByLabel("Motivo")).toHaveValue("ok");
  await expect(typing).toHaveValue("Professor doente, sem substituto");

  // Corrigido o primeiro, a linha dele sai da lista: também não interrompe.
  await first.getByLabel("Motivo").fill("Feriado municipal");
  await first.getByRole("button", { name: "Confirmar que não houve" }).click();
  await writeOn(typing, " para");
  await answer();
  await expect(page.getByText(/^Registrado: não houve aula de Infantil em /)).toBeVisible();
  await page.keyboard.type(" dar aula");

  // Nem a falta de resposta de "Abrir chamada" de uma terceira.
  await openButton(rows(page, "Feminina")).click();
  await writeOn(typing, " na");
  await answer(false);
  await expect(rows(page, "Feminina").getByRole("alert")).toBeVisible();
  await page.keyboard.type(" cidade");
  const reason = "Professor doente, sem substituto para dar aula na cidade";
  await expect(typing).toHaveValue(reason);

  // Quem só esperou a resposta continua recebendo o foco nela: o botão saiu com a linha.
  await second.getByRole("button", { name: "Confirmar que não houve" }).click();
  await answer();
  await expect(page.locator(":focus")).toContainText("Registrado: não houve aula de Adulto em ");
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([
    { status: "cancelled", cancel_reason: "Feriado municipal" },
  ]);
  expect(await sessionsOn(academy.owner, adults, 1)).toEqual([
    { status: "cancelled", cancel_reason: reason },
  ]);
});

test("duas aulas resolvidas em seguida, com a internet lenta: a segunda é registrada mesmo com a pessoa já em outra tela", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00" });
  const adults = await gridClass(academy, "Adulto", { 2: "19:00" });
  await startedLongAgo(academy, kids);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  /** De que tela saiu cada envio. Nenhum tem resposta antes de `answer`. */
  const from: string[] = [];
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (!request.headers()["next-action"]) return route.continue();
    from.push(new URL(request.url()).pathname);
    await answered;
    await route.continue().catch(() => {});
  });

  await skip(rows(page, "Infantil"), "Feriado municipal");
  // O Next manda um envio por vez: este espera o de cima.
  await skip(rows(page, "Adulto"), "Chuva forte");
  expect(from).toEqual([attendanceUrl(academy.slug)]);
  await (await openAppMenu(page)).getByRole("link", { name: "Alunos", exact: true }).click();
  await expect
    .poll(() => from)
    .toEqual([attendanceUrl(academy.slug), `/app/${academy.slug}/students`]);
  answer();
  await expect(page.getByRole("heading", { level: 1, name: "Alunos" })).toBeVisible();
  // Antes: o Next entregava o segundo a um caminho da chamada que não sabe responder. Nada era gravado, e nenhuma tela
  // dizia.
  await expect
    .poll(() => sessionsOn(academy.owner, adults, 2))
    .toEqual([{ status: "cancelled", cancel_reason: "Chuva forte" }]);
  expect(await sessionsOn(academy.owner, kids, 1)).toEqual([
    { status: "cancelled", cancel_reason: "Feriado municipal" },
  ]);
});

test("a aula esquecida continua na lista quando a turma muda de hora, e se resolve na hora em que era", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "17:30", 2: "17:30" }, { minutes: 75 });
  await startedLongAgo(academy, kids);
  await moveClass(academy, kids, "18:00");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText("2 aulas de outros dias ficaram sem chamada.");
  // Na tela de ontem, a hora em que ela foi, com o aviso de que o horário saiu da grade; a nova ainda não existia.
  await page.goto(`${attendanceUrl(academy.slug)}?date=${daysAgo(1)}`);
  await expect(highlight(page, "1 aula do dia sem chamada")).toContainText(
    "A aula de Infantil das 17:30 ficou sem chamada, mas o horário saiu da grade. Confira na lista se houve aula.",
  );
  await expect(slotCards(page, "Infantil")).toHaveCount(1);
  await expect(slotCards(page, "Infantil", "17:30–18:45")).toContainText(
    "Este horário já saiu da grade. Só abra se houve aula.",
  );
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(2);
  for (const ago of [1, 2]) await expect(rowOn(page, ago)).toContainText("17:30–18:45");

  await skip(rowOn(page, 2), "Chuva forte");
  await expect(
    page.getByText(`em ${formatDateBR(daysAgo(2))}, às 17:30. Para desfazer`),
  ).toBeVisible();
  expect(await openedOn(academy.owner, kids, 2)).toEqual([
    { at: "17:30", minutes: 75, extra: true, status: "cancelled", reason: "Chuva forte" },
  ]);
  await expect(rows(page)).toHaveCount(1);

  // Pela tela do dia, abre como pela lista.
  await page.goto(`${attendanceUrl(academy.slug)}?date=${daysAgo(1)}`);
  await waitForHydration(openButton(slotCards(page, "Infantil")));
  await openButton(slotCards(page, "Infantil")).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByText(/^Ontem, .+, 17:30–18:45$/)).toBeVisible();
  expect(await openedOn(academy.owner, kids, 1)).toEqual([
    { at: "17:30", minutes: 75, extra: true, status: "open", reason: null },
  ]);
  await page.goto(attendanceUrl(academy.slug));
  await expect(page.getByRole("region", { name: "Chamadas em aberto" })).toContainText("Infantil");
  await expect(missed(page)).toHaveCount(0);
});

test("na hora do treino, o destaque abre a chamada da aula de agora", async ({ page }) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const now = await gridClass(academy, "Infantil", { 0: timeInAcademyIn(-5)! });
  await startedLongAgo(academy, now);
  const instructor = await addMember(academy, "instructor");
  await loginAs(page, instructor, PASSWORD);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(attendanceUrl(academy.slug));
  const today = highlight(page, "1 aula hoje");
  await expect(today).toContainText(/Infantil está acontecendo agora, até as \d{2}:\d{2}\./);
  // O botão aparece na primeira tela do celular; o do cartão da aula fica mais embaixo.
  await expect(openButton(today)).toBeInViewport({ ratio: 0.5 });
  await expect(openButton(slotCards(page, "Infantil"))).not.toBeInViewport();
  await expectTapTarget(openButton(today));
  await waitForHydration(openButton(today));
  await openButton(today).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Infantil" })).toBeVisible();
  await expect(page.getByText(/^Hoje, /)).toBeVisible();
});

test("a aula de hoje que passou sem chamada abre pelo destaque; com duas, ele só diz quantas são", async ({
  page,
}) => {
  const start = timeInAcademyIn(-20)!;
  test.skip(start === "00:00", "Logo depois da meia-noite, nenhuma aula de hoje acabou ainda.");
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 0: start }, { minutes: 15 });
  await startedLongAgo(academy, kids);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  const one = highlight(page, "1 aula de hoje sem chamada");
  await expect(one).toContainText(
    `A aula de Infantil das ${start} ficou sem chamada. Abra a chamada para registrar quem treinou.`,
  );
  await expect(openButton(one)).toBeVisible();

  await gridClass(academy, "Adulto", { 0: start }, { minutes: 15 });
  await page.reload();
  const two = highlight(page, "2 aulas de hoje sem chamada");
  await expect(two).toContainText("Abra as chamadas para registrar quem treinou.");
  await expect(two.getByRole("button")).toHaveCount(0);
  await expect(openButton(slotCards(page, "Adulto"))).toBeVisible();
});

test("a turma que mudou de hora e voltou: a chamada já feita avisa que pode ser a mesma aula; com uma por fazer, não está em dia", async ({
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
  await page.goto(`${attendanceUrl(academy.slug)}?date=${daysAgo(1)}`);
  await expect(highlight(page, "1 aula do dia sem chamada")).toContainText(
    "A aula de Adulto das 19:00 ficou sem chamada, mas a turma já tem a das 19:30. Confira na lista se não é a mesma aula.",
  );
  await expect(slotCards(page, "Adulto", "19:00–20:00")).toContainText(
    "A turma já tem a chamada das 19:30 deste dia. Se for a mesma aula, não abra outra.",
  );
  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText("2 aulas de outros dias ficaram sem chamada.");
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(2);
  const [yesterday, before] = [rowOn(page, 1), rowOn(page, 2)];
  await expect(yesterday).toContainText(
    "A turma já tem a chamada das 19:30 deste dia. Se for a mesma aula, toque em Não houve aula.",
  );
  await expect(before).toContainText("19:00–20:00");
  await expect(before).not.toContainText("já tem a chamada");

  // A chamada de hoje está fechada, e a lista logo abaixo tem duas por fazer.
  const today = highlight(page, "Chamada de hoje fechada");
  await expect(today).toContainText("2 aulas de outros dias ficaram sem chamada.");
  // Pelo teclado, o link leva junto quem lê a tela: o próximo Tab já cai no primeiro botão da lista.
  await today.getByRole("link", { name: "Ver quais foram" }).press("Enter");
  await expect(page).toHaveURL(/#aulas-sem-chamada$/);
  await page.keyboard.press("Tab");
  await expect(openButton(yesterday)).toBeFocused();

  // O motivo de quem é a mesma aula já vem escrito; o que se digita entra no lugar dele.
  const why = "A aula deste dia foi às 19:30.";
  await skipButton(yesterday).click();
  await expect(yesterday.getByLabel("Motivo")).toHaveValue(why);
  await yesterday.getByRole("button", { name: "Confirmar que não houve" }).click();
  await expect(rows(page)).toHaveCount(1);
  expect(await sessionsOn(academy.owner, adults, 1)).toContainEqual({
    status: "cancelled",
    cancel_reason: why,
  });
  await skip(before, "Feriado");
  await expect(highlight(page, "Chamada em dia")).toBeVisible();
  await expect(missed(page)).toHaveCount(0);
});

test("a turma mudou de hora na noite da aula: o dia conta uma aula só, e nenhuma depois da chamada", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "17:30" });
  await startedLongAgo(academy, kids);
  await moveClass(academy, kids, "18:00");
  movedAt(academy, kids, 1, "18:45");
  const day = `${attendanceUrl(academy.slug)}?date=${daysAgo(1)}`;
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Na tela do dia está a hora nova; na lista, a da aula. Cada uma pede a mesma, uma vez só.
  await page.goto(day);
  await expect(highlight(page, "1 aula do dia sem chamada")).toBeVisible();
  await expect(slotCards(page, "Infantil")).toHaveCount(1);
  await expect(slotCards(page, "Infantil", "18:00–19:00")).toContainText(
    "Mudou de hora: era às 17:30.",
  );
  await expect(openButton(slotCards(page, "Infantil"))).toBeVisible();
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("17:30–18:30");
  await waitForHydration(openButton(rows(page)));
  await openButton(rows(page)).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await closeRoll(academy.owner, page.url().split("/").at(-1)!);

  await page.goto(day);
  await expect(highlight(page, "Chamada em dia")).toContainText(
    "A chamada da aula do dia está fechada.",
  );
  await expect(slotCards(page, "Infantil", "18:00–19:00")).toContainText(
    "É a mesma aula das 17:30, que já tem chamada.",
  );
  await expect(openButton(page.getByRole("main"))).toHaveCount(0);
  await page.goto(attendanceUrl(academy.slug));
  await expect(page.getByRole("heading", { level: 2, name: /^Hoje, / })).toBeVisible();
  await expect(missed(page)).toHaveCount(0);
});

test("a hora da turma corrigida depois da chamada: nenhuma tela manda abrir outra, nem hoje, nem ontem", async ({
  page,
}) => {
  const [wrong, right] = [timeInAcademyIn(-50)!, timeInAcademyIn(-35)!];
  test.skip(wrong === "00:00", "Logo depois da meia-noite, nenhuma aula de hoje acabou ainda.");
  const academy = await createRollAcademy(uniqueSuffix());
  const adults = await gridClass(academy, "Adulto", { 0: wrong }, { minutes: 30 });
  await takeRoll(academy.owner, adults, 0);
  const financial = await addMember(academy, "financial");
  const main = page.getByRole("main");
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Editar turma, com as duas horas já passadas.
  await page.goto(`/app/${academy.slug}/classes/${adults.id}/edit`);
  const start = page
    .getByRole("group", { name: "Horário 1", exact: true })
    .getByLabel("Início", { exact: true });
  await waitForHydration(start);
  await start.fill(right);
  await page.getByRole("button", { name: "Salvar turma" }).click();
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/);

  const same = `É a mesma aula das ${wrong}, que já tem chamada.`;
  const oneClassToday = async () => {
    await page.goto(attendanceUrl(academy.slug));
    await expect(slotCards(page, "Adulto", `${right}–`)).toContainText(same);
    await expect(main).not.toContainText(/Não aberta|sem chamada/);
    await expect(openButton(main)).toHaveCount(0);
    await page.goto(`/app/${academy.slug}`);
    await expect(agenda(page)).toContainText("1 aula hoje.");
    await expect(agenda(page)).toContainText(same);
    await expect(openButton(main)).toHaveCount(0);
  };
  await oneClassToday();
  await expect(main).toContainText("A aula de hoje já passou. Confira como ficou a chamada.");
  await page.goto(attendanceUrl(academy.slug));
  await expect(highlight(page, "Chamada em dia")).toBeVisible();

  // Ontem, o mesmo com outra turma, e uma terceira esquecida de verdade: só ela se abre.
  const kids = await gridClass(academy, "Infantil", { 1: "17:30" });
  await takeRoll(academy.owner, kids, 1);
  await moveClass(academy, kids, "18:00");
  movedAt(academy, kids, 1, "21:00");
  await gridClass(academy, "Avançado", { 1: "19:00" });
  await page.goto(`${attendanceUrl(academy.slug)}?date=${daysAgo(1)}`);
  await expect(highlight(page, "1 aula do dia sem chamada")).toContainText(
    "1 de 2 chamadas fechadas.",
  );
  await expect(openButton(main)).toHaveCount(1);
  await expect(openButton(slotCards(page, "Avançado"))).toBeVisible();
  await expect(slotCards(page, "Infantil", "18:00–19:00")).toContainText(
    "É a mesma aula das 17:30, que já tem chamada.",
  );

  // O financeiro lê o mesmo.
  await loginAs(page, financial, PASSWORD);
  await oneClassToday();
});

test("a hora corrigida logo depois do treino, com a nova ainda correndo: nenhuma tela manda abrir a chamada de novo", async ({
  page,
}) => {
  const [wrong, right] = [timeInAcademyIn(-70)!, timeInAcademyIn(-30)!];
  test.skip(wrong === "00:00", "Logo depois da meia-noite, nenhuma aula de hoje acabou ainda.");
  const academy = await createRollAcademy(uniqueSuffix());
  const adults = await gridClass(academy, "Adulto", { 0: wrong });
  await takeRoll(academy.owner, adults, 0);
  await moveClass(academy, adults, right);
  const same = `É a mesma aula das ${wrong}, que já tem chamada.`;
  const main = page.getByRole("main");
  await loginAs(page, academy.ownerEmail, PASSWORD);

  // Antes, até a hora nova acabar: "Adulto está acontecendo agora", com o botão Abrir chamada.
  await page.goto(attendanceUrl(academy.slug));
  await expect(slotCards(page, "Adulto", `${right}–`)).toContainText(same);
  await expect(highlight(page, "Chamada em dia")).toBeVisible();
  await expect(openButton(main)).toHaveCount(0);
  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText("1 aula hoje.");
  await expect(agenda(page)).toContainText(same);
  await expect(main).not.toContainText("acontecendo agora");
  await expect(openButton(main)).toHaveCount(0);
});

test("na dúvida, com a aula da grade ainda correndo: os destaques mandam conferir, e a aula avisa antes do botão", async ({
  page,
}) => {
  const [given, usual] = [timeInAcademyIn(-65)!, timeInAcademyIn(-35)!];
  test.skip(given === "00:00", "Logo depois da meia-noite, nenhuma aula de hoje acabou ainda.");
  const academy = await createRollAcademy(uniqueSuffix());
  const main = page.getByRole("main");
  await loginAs(page, await addMember(academy, "instructor"), PASSWORD);

  // O professor deu a aula meia hora antes da grade e registrou como Aula extra.
  const adults = await gridClass(academy, "Adulto", { 0: usual });
  await recordExtra(academy, adults, 0, { at: given, minutes: 60 });
  const running = new RegExp(
    `Adulto está acontecendo agora, até as \\d{2}:\\d{2}, mas a turma já tem a chamada das ${given}\\. Confira se não é a mesma aula antes de abrir\\.`,
  );
  const warning = `A turma já tem a chamada das ${given} deste dia. Se for a mesma aula, não abra outra.`;
  await page.goto(attendanceUrl(academy.slug));
  await expect(highlight(page, "2 aulas hoje")).toContainText(running);
  await expect(openButton(highlightCard(page))).toHaveCount(0);
  await expect(slotCards(page, "Adulto", `${usual}–`)).toContainText(warning);
  await expect(openButton(main)).toHaveCount(1);
  await page.goto(`/app/${academy.slug}`);
  await expect(highlightCard(page)).toContainText(running);
  await expect(highlightCard(page).getByRole("link", { name: "Ver a frequência" })).toBeVisible();
  await expect(agenda(page)).toContainText(warning);
  await expect(openButton(main)).toHaveCount(1);
  await expectNoHorizontalScroll(page);

  // O Infantil treinou em outra hora só hoje, e a grade já voltou para a de sempre.
  const kids = await gridClass(academy, "Infantil", { 0: usual });
  await takeRoll(academy.owner, await moveClass(academy, kids, given), 0);
  await moveClass(academy, kids, usual);
  await page.goto(attendanceUrl(academy.slug));
  await expect(highlight(page, "4 aulas hoje")).toContainText(
    "2 aulas estão acontecendo agora. Em 2 delas, a turma já tem chamada neste dia. Confira se não é a mesma aula antes de abrir.",
  );
  await expect(openButton(highlightCard(page))).toHaveCount(0);
  await expect(slotCards(page, "Infantil", `${usual}–`)).toContainText(warning);
});

test("a turma passou para mais tarde e treinou nas duas horas: a aula diz a saída e leva à Aula extra", async ({
  page,
}) => {
  const [morning, moved, later] = [-90, -20, -10].map((ago) => timeInAcademyIn(ago)!) as [
    string,
    string,
    string,
  ];
  test.skip(morning === "00:00", "Logo depois da meia-noite, nenhuma aula de hoje acabou ainda.");
  const academy = await createRollAcademy(uniqueSuffix());
  const adults = await gridClass(academy, "Adulto", { 0: morning });
  await takeRoll(academy.owner, adults, 0);
  await moveClass(academy, adults, later);
  movedAt(academy, adults, 0, moved);
  const same = `É a mesma aula das ${morning}, que já tem chamada.`;
  const wayOut = `${same} Se for outro treino, abra uma aula extra.`;
  const way = { name: "abra uma aula extra", exact: true };

  // Quem não faz a chamada não lê a saída.
  await loginAs(page, await addMember(academy, "financial"), PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  await expect(slotCards(page, "Adulto", `${later}–`)).toContainText(same);
  await expect(page.getByRole("main")).not.toContainText("outro treino");

  await loginAs(page, await addMember(academy, "instructor"), PASSWORD);
  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText(wayOut);
  await expectTapTarget(agenda(page).getByRole("link", way));
  await agenda(page).getByRole("link", way).click();
  await expect(page).toHaveURL(/\/attendance#aula-extra$/);
  await expect(page.getByRole("button", { name: "Abrir aula extra" })).toBeInViewport();

  await page.goto(attendanceUrl(academy.slug));
  const slot = slotCards(page, "Adulto", `${later}–`);
  await expect(slot).toContainText(wayOut);
  await expect(openButton(page.getByRole("main"))).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  // Pelo teclado, o próximo Tab já cai no primeiro campo do formulário.
  await waitForHydration(page.getByRole("button", { name: "Abrir aula extra" }));
  await slot.getByRole("link", way).press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Turma")).toBeFocused();
  await page.getByLabel("Turma").selectOption({ label: "Adulto" });
  await page.getByLabel("Horário", { exact: true }).fill(later);
  await page.getByRole("button", { name: "Abrir aula extra" }).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByText(new RegExp(`^Hoje, .+, ${later}–`))).toBeVisible();

  // A extra toma o lugar da aula que dizia ser a mesma.
  await page.goto(attendanceUrl(academy.slug));
  await expect(slotCards(page, "Adulto")).toHaveCount(2);
  await expect(slot).toContainText("Aula extra");
  await expect(slot.getByRole("link", { name: /^Continuar chamada/ })).toBeVisible();
});

test("o aulão registrado como extra na hora em que a turma não treinava mais não tira o botão da aula que mudou", async ({
  page,
}) => {
  const [moved, usual, later] = [-100, -80, -15].map((ago) => timeInAcademyIn(ago)!) as [
    string,
    string,
    string,
  ];
  test.skip(moved === "00:00", "Logo depois da meia-noite, nenhuma aula de hoje acabou ainda.");
  const academy = await createRollAcademy(uniqueSuffix());
  const adults = await gridClass(academy, "Adulto", { 0: usual });
  await moveClass(academy, adults, later);
  movedAt(academy, adults, 0, moved);
  await recordExtra(academy, adults, 0, { at: usual, minutes: 60 });
  await loginAs(page, await addMember(academy, "instructor"), PASSWORD);

  await page.goto(attendanceUrl(academy.slug));
  await expect(highlight(page, "2 aulas hoje")).toContainText(
    `mas a turma já tem a chamada das ${usual}. Confira se não é a mesma aula antes de abrir.`,
  );
  const slot = slotCards(page, "Adulto", `${later}–`);
  await expect(slot).toContainText(
    `A turma já tem a chamada das ${usual} deste dia. Se for a mesma aula, não abra outra.`,
  );
  await waitForHydration(openButton(slot));
  await openButton(slot).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByText(new RegExp(`^Hoje, .+, ${later}–`))).toBeVisible();
});

test("a turma cadastrada na noite do treino entra na lista; a aula dada como extra avisa que pode ser a da grade", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const adults = await gridClass(academy, "Adulto", { 1: "05:15" });
  await startedLongAgo(academy, adults);
  // O professor deu a aula às 05:00 e registrou como Aula extra. O Infantil entrou na grade às 21:00 de ontem.
  await recordExtra(academy, adults, 1);
  movedAt(academy, await gridClass(academy, "Infantil", { 1: "17:30" }), 1, "21:00");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}`);
  await expect(agenda(page)).toContainText("2 aulas de outros dias ficaram sem chamada.");
  await page.goto(attendanceUrl(academy.slug));
  await expect(rows(page, "Infantil")).toContainText("17:30–18:30");
  await expect(rows(page, "Infantil")).not.toContainText("já tem a chamada");
  await expect(rows(page, "Adulto")).toContainText(
    "A turma já tem a chamada das 05:00 deste dia. Se for a mesma aula, toque em Não houve aula.",
  );

  await page.goto(`${attendanceUrl(academy.slug)}?date=${daysAgo(1)}`);
  await expect(highlight(page, "2 aulas do dia sem chamada")).toContainText(
    "Em 1 delas, a turma já tem chamada neste dia. Confira na lista se não é a mesma aula.",
  );
  await expect(openButton(slotCards(page, "Infantil"))).toBeVisible();
  await expect(slotCards(page, "Adulto", "05:15–06:15")).toContainText(
    "A turma já tem a chamada das 05:00 deste dia. Se for a mesma aula, não abra outra.",
  );
});

test("a turma muda de hora com a lista aberta: Abrir chamada atualiza a tela, e o segundo toque abre", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "17:30" });
  await startedLongAgo(academy, kids);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  const open = openButton(rows(page));
  await waitForHydration(open);
  await moveClass(academy, kids, "18:00");
  await open.click();
  await expect(rows(page).getByRole("alert")).toHaveText(
    "A grade da turma Infantil mudou, e a tela já foi atualizada. Se ainda faltar a chamada, toque de novo em Abrir chamada.",
  );
  await expect(rows(page)).toContainText("17:30–18:30");
  await open.click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  expect(await openedOn(academy.owner, kids, 1)).toEqual([
    { at: "17:30", minutes: 60, extra: true, status: "open", reason: null },
  ]);
});

test("com a Visão geral aberta, a turma de hoje muda de hora: o toque na agenda responde, e o segundo abre", async ({
  page,
}) => {
  const [before, after] = [timeInAcademyIn(-10)!, timeInAcademyIn(-5)!];
  test.skip(before === after, "Logo depois da meia-noite, as duas horas são a mesma.");
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 0: before });
  await loginAs(page, await addMember(academy, "instructor"), PASSWORD);
  await page.goto(`/app/${academy.slug}`);
  const open = openButton(agenda(page));
  await waitForHydration(open);
  await moveClass(academy, kids, after);
  await open.click();
  await expect(agenda(page)).toContainText(`${after}–`);
  // A aula que recebeu o toque saiu da lista: a resposta fica nela, com o foco.
  await expect(page.locator(":focus")).toHaveText(
    "A grade da turma Infantil mudou, e a tela já foi atualizada. Se ainda faltar a chamada, toque de novo em Abrir chamada.",
  );
  await open.click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByText(new RegExp(`^Hoje, .+, ${after}–`))).toBeVisible();
});

test("com a tela velha, Abrir chamada no destaque: a aula sai dele, e a resposta fica no lugar, com o foco", async ({
  page,
}) => {
  const [before, after] = [timeInAcademyIn(-10)!, timeInAcademyIn(-5)!];
  test.skip(before === after, "Logo depois da meia-noite, as duas horas são a mesma.");
  const academy = await createRollAcademy(uniqueSuffix());
  await loginAs(page, await addMember(academy, "instructor"), PASSWORD);
  const open = openButton(highlightCard(page));
  const answered = async (name: string) => {
    await expect(page.locator(":focus")).toHaveText(
      `A grade da turma ${name} mudou, e a tela já foi atualizada. Se ainda faltar a chamada, toque de novo em Abrir chamada.`,
    );
    await expect(page.getByRole("main").getByText(`A grade da turma ${name} mudou`)).toHaveCount(1);
  };

  // Nas duas telas: outra pessoa fez a chamada e corrigiu a hora.
  for (const [name, url, text] of [
    ["Adulto", attendanceUrl(academy.slug), "Chamada em dia"],
    ["Infantil", `/app/${academy.slug}`, "Confira como fic"],
  ] as const) {
    const grid = await gridClass(academy, name, { 0: before });
    await page.goto(url);
    await waitForHydration(open);
    await takeRoll(academy.owner, grid, 0);
    await moveClass(academy, grid, after);
    await open.click();
    await expect(highlightCard(page)).toContainText(text);
    await expect(open).toHaveCount(0);
    await answered(name);
    await expectNoHorizontalScroll(page);
    expect(await sessionsOn(academy.owner, grid, 0)).toHaveLength(1);
  }

  // A turma foi para mais tarde: o destaque passa a falar da próxima, sem botão.
  const later = timeInAcademyIn(40);
  if (!later) return;
  const grid = await gridClass(academy, "Avançado", { 0: before });
  await page.goto(attendanceUrl(academy.slug));
  await waitForHydration(open);
  await moveClass(academy, grid, later);
  await open.click();
  await expect(highlightCard(page)).toContainText(`Próxima: Avançado às ${later}.`);
  await answered("Avançado");
  expect(await sessionsOn(academy.owner, grid, 0)).toHaveLength(0);
});

test("fechada a chamada esquecida de ontem, Frequência conta as de outros dias e leva a elas; fora do prazo, diz a quem pedir", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00", 2: "07:00", 4: "07:00" });
  await startedLongAgo(academy, kids);
  const instructor = await addMember(academy, "instructor");
  const financial = await addMember(academy, "financial");
  const dayUrl = (ago: number) => `${attendanceUrl(academy.slug)}?date=${daysAgo(ago)}`;
  const main = page.getByRole("main");

  await loginAs(page, instructor, PASSWORD);
  await page.goto(attendanceUrl(academy.slug));
  await waitForHydration(openButton(rowOn(page, 1)));
  await openButton(rowOn(page, 1)).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  await waitForHydration(page.getByRole("button", { name: "Fechar chamada" }));
  await page.getByRole("button", { name: "Fechar chamada" }).click();
  await page.getByRole("button", { name: "Confirmar e fechar" }).click();
  await expect(page.getByText(/^Chamada fechada\./).first()).toBeVisible();
  await main.getByRole("link", { name: "Frequência", exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get("date") === daysAgo(1));
  const closed = highlight(page, "Chamada do dia fechada");
  await expect(closed).toContainText("2 aulas de outros dias ficaram sem chamada.");
  await expect(main).not.toContainText("Chamada em dia");
  // A lista mora na tela de hoje: o link leva até ela.
  await expect(missed(page)).toHaveCount(0);
  await closed.getByRole("link", { name: "Ver quais foram" }).click();
  await expect(page).toHaveURL(/\/attendance#aulas-sem-chamada$/);
  await expect(missed(page).getByRole("heading")).toBeInViewport();
  await expect(rows(page)).toHaveCount(2);

  // Quatro dias atrás: o professor não abre mais, e a tela diz a quem pedir, no destaque e na aula.
  await page.goto(dayUrl(4));
  const ask = "Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir.";
  await expect(highlight(page, "1 aula do dia sem chamada")).toContainText(ask);
  await expect(slotCards(page, "Infantil")).toContainText(ask);
  await expect(main).not.toContainText("Abra a chamada");
  await expect(card(page, "Aula extra")).toContainText(
    "Hoje ou até 48 horas depois do fim da aula.",
  );
  // Aberta por outra pessoa, ele também não marca nem fecha.
  await openRoll(academy.owner, kids, 4);
  await page.reload();
  const late = highlight(page, "Chamada aberta");
  await expect(late).toContainText(
    "Prazo do professor encerrado. Peça ao dono ou a um administrador para fechar.",
  );
  await expect(late).not.toContainText("marque quem treinou");

  // O financeiro não vê a lista: lê que o dia está fechado, e nada sobre as que faltam.
  await loginAs(page, financial, PASSWORD);
  await page.goto(dayUrl(1));
  await expect(highlight(page, "Chamada do dia fechada")).toBeVisible();
  await expect(main).not.toContainText(/Chamada em dia|sem chamada/);

  // Em dia, só quando não falta mais nenhuma.
  for (const ago of [2, 4]) await takeRoll(academy.owner, kids, ago);
  await loginAs(page, instructor, PASSWORD);
  await page.goto(dayUrl(1));
  await expect(highlight(page, "Chamada em dia")).toBeVisible();
});

test("o professor perde os botões depois de 48 horas, o financeiro não vê, e a academia suspensa só lê", async ({
  page,
}) => {
  const academy = await createRollAcademy(uniqueSuffix());
  const kids = await gridClass(academy, "Infantil", { 1: "07:00", 4: "07:00" });
  await startedLongAgo(academy, kids);
  await openRoll(academy.owner, await gridClass(academy, "Adulto", { 2: "19:00" }), 2);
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
  await expect(agenda(page)).toContainText("1 aula de outro dia ficou sem chamada.");
  try {
    await suspendAcademy(academy.academyId);
    await page.goto(home);
    await expect(agenda(page)).toBeVisible();
    await expect(agenda(page)).not.toContainText("sem chamada");
    await page.goto(attendanceUrl(academy.slug));
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).getByRole("button")).toHaveCount(0);
    await expect(missed(page)).not.toContainText(COPY);
    await page.goto(`${attendanceUrl(academy.slug)}?date=${daysAgo(2)}`);
    const left = highlight(page, "Chamada aberta");
    await expect(left).toContainText("A chamada de Adulto das 19:00 ainda não foi fechada.");
    await expect(left.getByRole("link")).toHaveCount(0);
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
    { instructorName: "Maximiliano Wanderley Albuquerque de Vasconcelos (fictício)" },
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
  // "Ontem" aparece inteiro na faixa dos dias, também com a letra no dobro do tamanho.
  await page.setViewportSize({ width: 320, height: 812 });
  for (const size of ["", "200%"]) {
    await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
    expect(await cutDays(page), `letra ${size || "normal"}`).toEqual([]);
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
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
  await expect(agenda(page)).toContainText("8 aulas de outros dias ficaram sem chamada.");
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
