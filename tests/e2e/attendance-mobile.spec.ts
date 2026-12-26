import { expect, type Locator, type Page, test } from "./fixtures";

import {
  addMinutesHHMM,
  card,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectTimeRangesOnOneLineAt,
  expectWithinScreenWidth,
  finishTestSessions,
  freeStartTimeToday,
  openFreshExtraSession,
  rollCount,
  sessionIdOf,
  signIn,
  slotCards,
  supabaseAs,
  timeInAcademyIn,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
  weekdayOfIso,
  openAppMenu,
} from "./helpers";
import { otherSession } from "./portal-helpers";

/** O motivo de uma falha sem conexão: a marcação sai sozinha depois (roll-state.ts). */
const WAITING_MESSAGE =
  "Sem resposta do servidor. Deixe esta tela aberta: o envio recomeça sozinho quando o sinal voltar.";
/** A mesma falha num formulário (forms.ts): o envio pode ter sido gravado. */
const UNANSWERED_MESSAGE =
  "Não recebemos a resposta do servidor. Confira a conexão e veja se já foi salvo antes de tentar de novo.";

/**
 * Pergunta antes de um link para fora da academia, com 1 marcação ainda sem confirmação (a caminho,
 * ou sem resposta do servidor: pode ter sido salva; roll-state.ts, roll-ROLL3-07).
 */
const LEAVE_ACADEMY_QUESTION =
  "1 marcação está sem confirmação. O aviso sobre ela só aparece nas páginas da academia. Sair mesmo assim?";

/** Qualquer aviso de marcação não salva ou sem confirmação (linha do aviso do layout). */
const UNSAVED_MARK_TEXT = /não foi salva\.|está sem confirmação\./;

/** Título da página de erro (src/components/errors/error-text.ts). */
const PAGE_ERROR_TITLE = "Não foi possível carregar esta página";

/** O elemento com o foco do teclado. */
const focused = (page: Page) => page.locator(":focus");

/**
 * Caminho próprio das marcações da chamada (POST JSON em <chamada>/marks, fora da fila de Server
 * Actions do Next; src/components/classes/roll-send.ts).
 */
const marksOf = (rollUrl: string) => `${rollUrl}/marks`;
/** O mesmo caminho nas rotas do teste: a leitura da tela pode levar o id da aba (?tab=). */
const marksRoute = (rollUrl: string) => new RegExp(`${marksOf(rollUrl)}(\\?|$)`);

/**
 * A tela não consegue ler o banco: a marcação que falhou fica parada na linha, em vez de sair sozinha
 * (roll-offline.spec.ts prova o envio sozinho). `restore`: a leitura volta.
 */
async function blockReads(page: Page, rollUrl: string) {
  const route = marksRoute(rollUrl);
  await page.route(route, (r) =>
    r.request().method() === "GET" ? r.abort("internetdisconnected") : r.fallback(),
  );
  return { restore: () => page.unroute(route) };
}

/**
 * Segura no ar as gravações da chamada (o POST no caminho próprio das marcações) até o teste
 * decidir: `release("abort")` derruba a conexão da chamada, também a leitura, até `restore`;
 * `release("continue")` deixa passar.
 */
async function holdSaves(page: Page, rollUrl: string) {
  let release: (mode: "continue" | "abort") => void = () => {};
  let dropped = false;
  const decided = new Promise<"continue" | "abort">((resolve) => {
    release = resolve;
  });
  const marks = marksRoute(rollUrl);
  await page.route(marks, async (route) => {
    if (route.request().method() !== "POST") {
      return dropped ? route.abort("internetdisconnected") : route.continue();
    }
    const mode = await decided;
    // A página pode ter recarregado com a requisição segurada (o navegador a cancelou).
    await (mode === "abort" ? route.abort("internetdisconnected") : route.continue()).catch(
      () => {},
    );
  });
  return {
    release: (mode: "continue" | "abort") => {
      dropped = mode === "abort";
      release(mode);
    },
    restore: () => page.unroute(marks),
  };
}

/**
 * A primeira linha da lista principal, pelo id do nome (o seed tem nomes repetidos): a linha
 * continua a mesma depois de sair da chamada e voltar. Devolve também o nome e a matrícula.
 */
async function firstRollRow(page: Page) {
  const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
  await expect(rows.first()).toBeVisible();
  const nameId = await rows.first().locator('p[id^="roll-name-"]').getAttribute("id");
  expect(nameId).toMatch(/^roll-name-[0-9a-f-]{36}$/);
  const row = rows.filter({ has: page.locator(`[id="${nameId}"]`) });
  const name = (await row.locator(`[id="${nameId}"]`).innerText()).trim();
  const registration = (await row.getByText(/^Matrícula \d{4}$/).innerText()).slice(-4);
  return { rows, row, name, registration };
}

/** Aviso do layout da academia sobre a chamada de uma turma (role=alert, como o do Next, filtrado). */
function unsavedNotice(page: Page, className: string) {
  return page.getByRole("alert").filter({ hasText: `Chamada de ${className}` });
}

/** Em quantas linhas o texto aparece. */
const linesOf = (text: Locator) =>
  text.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  });

/**
 * O controle aparece inteiro na tela SEM rolar (a página está no topo): "Chamada em dez segundos"
 * começa sem precisar procurar o botão nem o primeiro aluno.
 */
async function expectAboveTheFold(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(box, "o controle não tem caixa na tela").not.toBeNull();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(height);
}

// Chamada no celular (projeto "mobile": Pixel 7, em 375 px), contra a Academia Demo do seed.
// Re-executável sem reset: cada execução abre uma aula extra NOVA do "Treino livre" hoje, num
// horário em que a turma ainda não tem aula, então a chamada sempre começa vazia e aberta.

const CLASS_NAME = "Treino livre";

test.describe("Sprint 03 — chamada no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "A chamada no celular roda no projeto mobile (Pixel 7).");

  // Aulas abertas por cada teste: no fim, são canceladas (sem marcação) ou fechadas, e não se
  // acumulam no dia nem em "Chamadas em aberto" nas próximas execuções sem reset.
  const opened: string[] = [];
  test.afterEach(async () => {
    await finishTestSessions(opened);
  });
  async function openFreshExtraSessionForTest(
    page: Page,
    className: string,
    opts: { after?: string } = {},
  ) {
    const result = await openFreshExtraSession(page, className, opts);
    opened.push(sessionIdOf(result.rollUrl));
    return result;
  }

  test("professor abre a chamada de hoje, marca todos, ajusta uma falta, inclui avulso e fecha, sem recarregar a página", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);

    // 1. Tela Chamada: abre uma aula extra do Treino livre, hoje, num horário livre.
    await page.goto(`${DEMO_BASE}/attendance`);
    await expectNoHorizontalScroll(page);
    const { time, rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    await expect(page.getByRole("heading", { level: 1, name: CLASS_NAME })).toBeVisible();
    await expect(page.getByText(new RegExp(`^Hoje, .+, ${time}–\\d{2}:\\d{2}$`))).toBeVisible();
    await expect(page.getByText("Aula extra", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Você pode registrar e corrigir esta chamada até /)).toBeVisible();

    const mainRows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(mainRows.first()).toBeVisible();
    const total = await mainRows.count();

    // Primeira tela, sem rolar: "Marcar todos presentes" e os botões do primeiro aluno, em 375 × 812
    // e na área visível do Safari num iPhone de 390 px (390 × 664).
    const markAllButton = page.getByRole("button", { name: "Marcar todos presentes" });
    const firstAbsent = mainRows.first().getByRole("button", { name: "Falta", exact: true });
    for (const size of [
      { width: 375, height: 812 },
      { width: 390, height: 664 },
    ]) {
      await page.setViewportSize(size);
      await expectAboveTheFold(page, markAllButton);
      await expectAboveTheFold(page, firstAbsent);
    }
    await page.setViewportSize({ width: 375, height: 812 });

    // Nomes repetidos são comuns: cada linha mostra a matrícula, e ela entra na descrição dos botões.
    const firstRegistration = mainRows.first().getByText(/^Matrícula \d{4}$/);
    await expect(firstRegistration).toBeVisible();
    await expect(firstAbsent).toHaveAccessibleDescription(
      new RegExp(`Matrícula ${(await firstRegistration.innerText()).slice(-4)}$`),
    );
    expect(total, "o Treino livre do seed tem vários alunos").toBeGreaterThan(1);
    await expect(rollCount(page, "Presentes")).toHaveText("0");
    await expect(rollCount(page, "Sem marcação")).toHaveText(String(total));

    // Na tela de 375 px: nada passa da largura e os botões da linha são grandes (≥ 44 px).
    await expectNoHorizontalScroll(page);
    const firstRow = mainRows.first();
    for (const name of ["Presente", "Falta", "Justificada"]) {
      const button = firstRow.getByRole("button", { name, exact: true });
      await expectWithinScreenWidth(page, button);
      await expectTapTarget(button);
      await expect(button).toHaveAttribute("aria-pressed", "false");
    }

    // Daqui em diante, nenhum carregamento de página: cada toque grava sem recarregar.
    const documentLoads: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "document") documentLoads.push(request.url());
    });
    await page.evaluate(() => {
      (window as Window & { __sameRollPage?: boolean }).__sameRollPage = true;
    });

    // 2. "Marcar todos presentes": um toque marca a lista inteira. A lista não pula: o lugar do
    // botão fica com um aviso da mesma altura, e "Salvando…"/"Salvo" têm espaço reservado.
    const markAll = page.getByRole("button", { name: "Marcar todos presentes" });
    await expectWithinScreenWidth(page, markAll);
    await expectTapTarget(markAll);
    await waitForHydration(markAll);
    const before = await firstRow.boundingBox();
    // Pelo teclado: o botão sai da tela, e o foco vai para o aviso que entra no lugar dele, não
    // para o começo da página (roll-R7).
    await markAll.focus();
    await page.keyboard.press("Enter");
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(rollCount(page, "Sem marcação")).toHaveCount(1);
    await expect(rollCount(page, "Sem marcação")).toHaveText("0");
    await expect(markAll).toHaveCount(0);
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible();
    await expect(page.getByText("Todos da lista têm marcação.")).toBeFocused();
    await expect(firstRow.getByText("Salvo", { exact: true })).toBeVisible();
    const whileSaved = await firstRow.boundingBox();
    expect(whileSaved?.y).toBe(before?.y);
    expect(whileSaved?.height).toBe(before?.height);
    await expect(firstRow.getByRole("button", { name: "Presente", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText("Salvando…")).toHaveCount(0);

    // 3. Ajuste: um aluno vira falta. As contagens mudam na hora, sem recarregar. (O id do nome
    // identifica a linha depois da recarga: o seed tem nomes repetidos.)
    const nameId = await firstRow.locator('p[id^="roll-name-"]').getAttribute("id");
    expect(nameId).toMatch(/^roll-name-[0-9a-f-]{36}$/);
    await firstRow.getByRole("button", { name: "Falta", exact: true }).click();
    await expect(firstRow.getByRole("button", { name: "Falta", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(firstRow.getByRole("button", { name: "Presente", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(rollCount(page, "Presentes")).toHaveText(String(total - 1));
    await expect(rollCount(page, "Faltas")).toHaveText("1");
    await expect(firstRow.getByText("Salvo", { exact: true })).toBeVisible();

    // 4. Avulso: a matrícula 0002 (adulto sem matrícula no Treino livre) entra como presente.
    await page.getByRole("button", { name: "Incluir avulso" }).click();
    await page.getByLabel("Buscar aluno para incluir como avulso").fill("0002");
    await page.getByRole("button", { name: /Matrícula 0002/ }).click();
    const dropIns = page.getByRole("region", { name: "Avulsos" }).getByRole("listitem");
    await expect(dropIns).toHaveCount(1);
    await expect(dropIns.first()).toContainText("Avulso");
    await expect(dropIns.first()).toContainText("Matrícula 0002");
    // Avulso só pode estar presente: o selo diz isso, sem um botão que nunca muda nada.
    await expect(dropIns.first().getByText("Presente", { exact: true })).toBeVisible();
    await expect(
      dropIns.first().getByRole("button", { name: "Presente", exact: true }),
    ).toHaveCount(0);
    await expect(dropIns.first().getByRole("button", { name: "Remover avulso" })).toBeVisible();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await page.getByRole("button", { name: "Fechar busca de avulso" }).click();
    await expect(page.getByText("Salvando…")).toHaveCount(0);

    // 5. Fechar a chamada, com o passo de confirmação.
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await expect(page.getByText("Quem ficou sem marcação vai ficar com falta.")).toHaveCount(0);
    await expect(page.getByText("Todos os alunos da lista já têm marcação.")).toBeVisible();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Fechar chamada" })).toHaveCount(0);
    await expect(page.getByText("Fechada", { exact: true })).toBeVisible();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(rollCount(page, "Faltas")).toHaveText("1");
    await expect(rollCount(page, "Justificadas")).toHaveText("0");
    await expect(rollCount(page, "Sem marcação")).toHaveText("0");

    // Tudo na mesma página: sem navegação nem recarga desde o primeiro toque.
    expect(page.url()).toBe(rollUrl);
    expect(documentLoads).toEqual([]);
    expect(
      await page.evaluate(() => (window as Window & { __sameRollPage?: boolean }).__sameRollPage),
    ).toBe(true);

    // 6. O banco guardou a chamada: recarregar mostra as mesmas marcações (o professor ainda
    // corrige por 72 horas).
    await page.reload();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(rollCount(page, "Faltas")).toHaveText("1");
    await expect(
      page.getByText(/^Chamada fechada\. Você ainda pode corrigir as marcações até /),
    ).toBeVisible();
    const adjusted = page
      .getByRole("region", { name: "Alunos da turma" })
      .getByRole("listitem")
      .filter({ has: page.locator(`[id="${nameId}"]`) });
    await expect(adjusted.getByRole("button", { name: "Falta", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // 7. Na tela Chamada, a aula aparece fechada, com as presenças.
    await page.goto(`${DEMO_BASE}/attendance`);
    const slot = slotCards(page, CLASS_NAME, `${time}–`);
    await expect(slot).toContainText(`Fechada: ${total} presentes`);
    // Fechada, mas o professor ainda corrige por 72 horas: o link diz isso.
    await expect(slot.getByRole("link", { name: /^Ver ou corrigir/ })).toBeVisible();
    await expect(slot).toContainText(`${total} alunos na chamada`);
    await expectNoHorizontalScroll(page);
  });

  test("sair da chamada por um link: na academia só pergunta com falha; para fora dela, também com gravação a caminho", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time, rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    expect(total, "o Treino livre do seed tem vários alunos").toBeGreaterThan(1);
    const absent = rows.first().getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
    const saves = await holdSaves(page, rollUrl);
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });

    await absent.click();
    await expect(rows.first().getByText("Salvando…")).toBeVisible();

    // Para fora da academia (logotipo, que leva a /app): lá não há o aviso da academia, então a
    // gravação no ar faz a chamada perguntar; "Cancelar" fica na chamada.
    await page.getByRole("link", { name: "BeltFlow, página inicial" }).click();
    await expect.poll(() => dialogs).toEqual([LEAVE_ACADEMY_QUESTION]);
    expect(page.url()).toBe(rollUrl);

    // A gravação falha sem resposta: a linha diz QUAL marcação ficou sem confirmação (ela pode ter
    // chegado ao banco); o motivo aparece uma vez, acima.
    saves.release("abort");
    await expect(rows.first().getByText("Sem confirmação: Falta.")).toBeVisible();
    // Sem resposta, a Falta pode estar no banco: o aviso não diz que ela não foi salva (ROLL3-07).
    await expect(page.getByText("1 marcação está sem confirmação.")).toBeVisible();
    await expect(page.getByText(WAITING_MESSAGE)).toHaveCount(1);
    await expect(absent).toHaveAttribute("aria-pressed", "false");

    // Dentro da academia (menu), também pergunta enquanto a falha está na tela.
    await (await openAppMenu(page)).getByRole("link", { name: "Visão geral", exact: true }).click();
    await expect.poll(() => dialogs.length).toBe(2);
    expect(page.url()).toBe(rollUrl);

    // "Tentar de novo" pelo teclado, com a rede de volta: salva, e o foco vai para a Falta (o
    // botão usado sai da tela; roll-R7).
    await saves.restore();
    // O menu, ao sair, devolve o foco ao botão dele: antes disso, o Enter o abriria de novo.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const retry = rows.first().getByRole("button", { name: "Tentar de novo" });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(rows.first().getByText("Salvo", { exact: true })).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await expect(absent).toBeFocused();

    // Gravação a caminho e um link da academia ("← Chamada"): sai sem perguntar (roll-R6). A fila
    // continua fora da chamada, e o aviso do layout mostra que ainda está salvando.
    const second = await holdSaves(page, rollUrl);
    const excused = rows.nth(1).getByRole("button", { name: "Justificada", exact: true });
    await excused.click();
    await expect(rows.nth(1).getByText("Salvando…")).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    expect(dialogs).toHaveLength(2);
    const saving = page
      .getByRole("status")
      .filter({ hasText: `1 marcação da chamada de ${CLASS_NAME}` })
      .filter({ hasText: "ainda está sendo salva." });
    await expect(saving).toBeVisible();
    second.release("continue");
    await expect(saving).toHaveCount(0);
    // A tela Chamada já mostra as duas marcações (ela atualiza depois que a fila esvazia).
    await expect(slotCards(page, CLASS_NAME, `${time}–`)).toContainText(
      `Aberta: 2 de ${total} marcados`,
    );
    await second.restore();
  });

  test("voltar pelo navegador com a gravação no ar: a falha vira aviso em toda a academia, e a chamada a mostra de volta", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time, rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const { rows, row, name, registration } = await firstRollRow(page);
    const total = await rows.count();
    const absent = row.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
    // O horário do cabeçalho da chamada não quebra no travessão em nenhuma largura de celular.
    expect(
      await expectTimeRangesOnOneLineAt(page, page.getByRole("main").locator("header").first()),
    ).toBe(1);
    const saves = await holdSaves(page, rollUrl);
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });

    await absent.click();
    await expect(row.getByText("Salvando…")).toBeVisible();

    // Voltar do navegador (também o gesto de voltar do Android): não passa por link nenhum. A
    // chamada sai da tela, e a gravação continua no ar.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await expect(page.getByRole("heading", { level: 1, name: "Frequência" })).toBeVisible();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: `1 marcação da chamada de ${CLASS_NAME}` })
        .filter({ hasText: "ainda está sendo salva." }),
    ).toBeVisible();

    // A gravação falha fora da chamada: o aviso diz o aluno, a matrícula e a marcação.
    saves.release("abort");
    const notice = unsavedNotice(page, CLASS_NAME);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(`${time}–`);
    await expect(notice).toContainText(
      `Falta de ${name}, matrícula ${registration}, está sem confirmação.`,
    );
    await expectNoHorizontalScroll(page);
    // O horário do aviso não quebra no travessão em nenhuma largura de celular (antes: quebrava
    // entre 332 e 368 px; pages-PAGES03).
    expect(await expectTimeRangesOnOneLineAt(page, notice)).toBe(1);

    // O aviso fica em toda página da academia.
    await (await openAppMenu(page)).getByRole("link", { name: "Visão geral", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}$`));
    await expect(notice).toContainText(
      `Falta de ${name}, matrícula ${registration}, está sem confirmação.`,
    );

    // "Voltar para a chamada" (44 px), ainda sem falar com o servidor: a linha mostra a falha como se
    // ela tivesse acontecido na tela, e o aviso daquela chamada sai.
    const back = notice.getByRole("link", { name: /^Voltar para a chamada/ });
    await expectTapTarget(back);
    await back.click();
    await expect(page).toHaveURL(rollUrl);
    await expect(row.getByText("Sem confirmação: Falta.")).toBeVisible();
    await expect(page.getByText("1 marcação está sem confirmação.")).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "false");
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);

    // "Tentar de novo" salva; sair agora não deixa aviso nem pergunta nada.
    await saves.restore();
    await row.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await expect(slotCards(page, CLASS_NAME, `${time}–`)).toContainText(
      `Aberta: 1 de ${total} marcados`,
    );
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);
    await expect(page.getByText(UNSAVED_MARK_TEXT)).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  test("a gravação antiga que falha depois de voltar para a chamada aparece na linha", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const { row } = await firstRollRow(page);
    const excused = row.getByRole("button", { name: "Justificada", exact: true });
    await waitForHydration(excused);
    const saves = await holdSaves(page, rollUrl);

    await excused.click();
    await expect(row.getByText("Salvando…")).toBeVisible();
    // Sai e volta pelo navegador com a gravação ainda no ar: a linha continua a caminho.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await page.goForward();
    await expect(page).toHaveURL(rollUrl);
    await expect(row.getByText("Salvando…")).toBeVisible();
    await expect(excused).toHaveAttribute("aria-pressed", "true");

    // A resposta da requisição antiga chega com a chamada de volta na tela: falha na linha.
    saves.release("abort");
    await expect(row.getByText("Sem confirmação: Justificada.")).toBeVisible();
    await expect(excused).toHaveAttribute("aria-pressed", "false");
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);

    await saves.restore();
    await row.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(excused).toHaveAttribute("aria-pressed", "true");
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
  });

  test("aula de hoje que ainda não começou: um aviso do horário, sem bloquear nada", async ({
    page,
  }) => {
    // Começa daqui a pelo menos 30 minutos, para o aviso não sumir no meio do teste.
    const after = timeInAcademyIn(30);
    test.skip(
      after === null || after > "22:30",
      "Tarde demais hoje para uma aula extra que ainda não começou.",
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time } = await openFreshExtraSessionForTest(page, CLASS_NAME, { after: after! });
    const end = addMinutesHHMM(time, 60);

    const hint = page.getByText(`Esta aula começa às ${time}.`, { exact: true });
    await expect(hint).toBeVisible();
    // Celular primeiro: com o aviso, "Marcar todos presentes" e o primeiro aluno continuam na
    // primeira tela, sem rolar.
    const { row } = await firstRollRow(page);
    const markAll = page.getByRole("button", { name: "Marcar todos presentes" });
    const absent = row.getByRole("button", { name: "Falta", exact: true });
    for (const size of [
      { width: 375, height: 812 },
      { width: 390, height: 664 },
    ]) {
      await page.setViewportSize(size);
      await expectAboveTheFold(page, markAll);
      await expectAboveTheFold(page, absent);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await expectNoHorizontalScroll(page);

    // Só aviso: marcar e fechar continuam permitidos antes do início.
    await waitForHydration(absent);
    await absent.click();
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await expect(
      page.getByText(`Esta aula ainda não terminou: vai até ${end}.`, { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    // Fechada, a chamada não é mais uma aula "por começar".
    await expect(hint).toHaveCount(0);
  });

  test("afastados ficam num grupo à parte, com o nome usado no resto do app", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    // A turma Adulto do seed tem alunos afastados matriculados.
    await openFreshExtraSessionForTest(page, "Adulto — Fundamentos");

    const group = page.locator("details").filter({ hasText: /^Afastados \(\d+\)/ });
    await expect(group).toHaveCount(1);
    const summary = group.locator("summary");
    await waitForHydration(page.getByRole("button", { name: "Fechar chamada" }));
    await summary.click();
    await expect(
      group.getByText("Aluno afastado não leva falta ao fechar a chamada."),
    ).toBeVisible();
    await expect(group.getByRole("listitem").first()).toBeVisible();
    await expect(page.getByText(/licença/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await expect(page.getByText(/Quem está afastado não leva falta\./)).toBeVisible();
    await page.getByRole("button", { name: "Voltar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Fechar chamada" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("sem conexão, Marcar todos presentes falha com um aviso só, e Tentar todas salva tudo", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    expect(total, "o Treino livre do seed tem vários alunos").toBeGreaterThan(1);
    const markAll = page.getByRole("button", { name: "Marcar todos presentes" });
    await waitForHydration(markAll);

    await context.setOffline(true);
    await markAll.click();
    // Um aviso acima da lista, com o motivo uma vez só; cada linha diz o que não foi salvo.
    await expect(page.getByText(`${total} marcações estão sem confirmação.`)).toBeVisible();
    await expect(page.getByText(WAITING_MESSAGE)).toHaveCount(1);
    await expect(rows.filter({ hasText: "Sem confirmação: Presente." })).toHaveCount(total);
    await expect(rollCount(page, "Presentes")).toHaveText("0");
    // Ninguém mais para marcar: no lugar do botão, quantas marcações faltam salvar (roll-R5).
    await expect(
      page.getByText(`Restam ${total} marcações para salvar.`, { exact: true }),
    ).toBeVisible();

    // "Tentar todas" pelo teclado lê o banco antes. Sem resposta, diz isso ao lado, e o foco fica.
    const reads = await blockReads(page, rollUrl);
    await context.setOffline(false);
    const retryAll = page.getByRole("button", { name: "Tentar todas" });
    await retryAll.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Ainda sem resposta do servidor.")).toBeVisible();
    await expect(retryAll).toBeFocused();
    await expect(rows.filter({ hasText: "Sem confirmação: Presente." })).toHaveCount(total);

    // Com a resposta: o aviso some, e o foco vai para o primeiro aluno, não para o começo da página
    // (roll-R7).
    await reads.restore();
    await page.keyboard.press("Enter");
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(rows.first().getByRole("button", { name: "Presente", exact: true })).toBeFocused();
    await expect(
      page.getByText(/marcaç(ão|ões) (não fo(i|ram) salvas?|estão? sem confirmação)\./),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tentar todas" })).toHaveCount(0);
    // A nova tentativa terminou de gravar antes de a conexão cair de novo (sem isso, a resposta
    // ainda chegando seria cortada no meio, e a fila esperaria por ela).
    await expect(page.getByText("Salvando…")).toHaveCount(0);
    // Os avisos saíram agora, e as linhas subiram: um toque nesse instante ainda seria o que vinha a caminho
    // da linha de antes, e a chamada não o conta (ROLL_JUMP_MS).
    await page.waitForTimeout(1_100);

    // Trocar para Justificada sem conexão: a linha diz que a Justificada não foi salva, mostra o
    // que o banco tem (Presente) e marca a escolha perdida com borda tracejada.
    const first = rows.first();
    const excused = first.getByRole("button", { name: "Justificada", exact: true });
    const blocked = await blockReads(page, rollUrl);
    await context.setOffline(true);
    await excused.click();
    await expect(first.getByText("Sem confirmação: Justificada.")).toBeVisible();
    await expect(first.getByRole("button", { name: "Presente", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(excused).toHaveAttribute("aria-pressed", "false");
    await expect(excused).toHaveClass(/border-dashed/);
    await context.setOffline(false);
    // "Tentar de novo" também lê o banco antes: sem a leitura, nada sai, e a linha diz por quê.
    await first.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(first.getByText("Ainda sem resposta do servidor.")).toBeVisible();
    await expect(excused).toHaveAttribute("aria-pressed", "false");
    await blocked.restore();
    await first.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(excused).toHaveAttribute("aria-pressed", "true");
    // O aria-pressed é a escolha na tela (otimista); só o "Salvo" diz que o banco confirmou. Sem
    // esperar por ele, o recarregar abortava a gravação ainda no ar (corrida do teste).
    await expect(first.getByText("Salvo", { exact: true })).toBeVisible();

    // O banco guardou: recarregar mostra o mesmo.
    await page.reload();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total - 1));
    await expect(rollCount(page, "Justificadas")).toHaveText("1");
  });

  test("Marcar restantes como presentes não passa por cima de uma falta que não foi salva", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    expect(total, "o Treino livre do seed tem vários alunos").toBeGreaterThan(1);
    const first = rows.first();
    const absent = first.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
    const reads = await blockReads(page, rollUrl);

    // A falta não sai (sem conexão): a linha fica com "Sem confirmação: Falta." e sem marcação.
    await context.setOffline(true);
    await absent.click();
    await expect(first.getByText("Sem confirmação: Falta.")).toBeVisible();
    await context.setOffline(false);
    await reads.restore();

    // A pessoa já decidiu essa linha: o botão é "restantes" e marca só os outros (roll-R5).
    await page.getByRole("button", { name: "Marcar restantes como presentes" }).click();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total - 1));
    await expect(first.getByRole("button", { name: "Presente", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // A falta que a pessoa escolheu sai em seguida, com a lista parada.
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await expect(rollCount(page, "Faltas")).toHaveText("1");
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible();
  });

  test("sem conexão, cancelar, trocar o professor e fechar mostram o erro no próprio formulário, com o foco nele, e a chamada continua na tela", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    await openFreshExtraSessionForTest(page, CLASS_NAME);

    // A moldura do app continua (no celular, o menu fica atrás do botão "Abrir menu").
    const nav = page.getByRole("button", { name: "Abrir menu" });
    const roll = page.getByRole("region", { name: "Alunos da turma" });
    const crashed = page.getByRole("heading", { name: PAGE_ERROR_TITLE });
    const networkError = page.getByText(UNANSWERED_MESSAGE);
    const cancel = page.getByRole("button", { name: "Cancelar aula" });
    await waitForHydration(cancel);

    // Cancelar sem conexão: o erro aparece DENTRO do formulário (antes: no rodapé, acima de
    // "Fechar chamada"), com o foco nele (antes: no começo da página), o motivo continua no
    // campo, e a página não cai (antes do roll-R3: a tela inteira virava "Algo deu errado").
    await cancel.click();
    const reason = page.getByLabel("Motivo do cancelamento");
    const cancelForm = page.locator("form").filter({ has: reason });
    await reason.fill("Chuva forte (E2E)");
    await context.setOffline(true);
    await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await expect(
      cancelForm.getByRole("alert").filter({ hasText: UNANSWERED_MESSAGE }),
    ).toBeVisible();
    await expect(networkError).toHaveCount(1);
    await expect(focused(page)).toContainText(UNANSWERED_MESSAGE);
    await expect(reason).toHaveValue("Chuva forte (E2E)");
    await expect(crashed).toHaveCount(0);
    await expect(nav).toBeVisible();
    await expect(roll).toBeVisible();
    // "Voltar" dispensa o erro: ele não fica na tela, nem volta ao abrir o formulário de novo.
    await cancelForm.getByRole("button", { name: "Voltar", exact: true }).click();
    await expect(networkError).toHaveCount(0);
    await cancel.click();
    await expect(networkError).toHaveCount(0);
    await expect(reason).toHaveValue("");
    await page.getByRole("button", { name: "Voltar", exact: true }).click();

    // Trocar o professor sem conexão: o erro aparece no formulário, com o professor escolhido e
    // o foco na mensagem; "Voltar" também o dispensa.
    await page.getByRole("button", { name: "Trocar professor" }).click();
    const instructorSelect = page.getByLabel("Professor da aula");
    const instructorForm = page.locator("form").filter({ has: instructorSelect });
    await instructorSelect.selectOption({ label: "Sem professor" });
    await page.getByRole("button", { name: "Salvar professor" }).click();
    await expect(instructorForm.getByText(UNANSWERED_MESSAGE)).toBeVisible();
    await expect(networkError).toHaveCount(1);
    await expect(focused(page)).toContainText(UNANSWERED_MESSAGE);
    await expect(page.getByLabel("Professor da aula")).toHaveValue("");
    await expect(crashed).toHaveCount(0);
    await expect(roll).toBeVisible();
    await instructorForm.getByRole("button", { name: "Voltar", exact: true }).click();
    await expect(networkError).toHaveCount(0);

    // Fechar sem conexão: um erro só, no formulário de fechar, com o foco nele, e a chamada
    // continua aberta (antes: três mensagens iguais, a do cancelamento abandonado entre elas).
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirmClose = page.getByRole("button", { name: "Confirmar e fechar" });
    const closeForm = page.locator("form").filter({ has: confirmClose });
    await confirmClose.click();
    await expect(closeForm.getByText(UNANSWERED_MESSAGE)).toBeVisible();
    await expect(networkError).toHaveCount(1);
    await expect(focused(page)).toContainText(UNANSWERED_MESSAGE);
    await expect(crashed).toHaveCount(0);
    await expect(nav).toBeVisible();
    await expect(page.getByText("Aberta", { exact: true })).toBeVisible();

    // De volta à rede, fechar dá certo, e nenhum erro antigo fica ao lado do resultado.
    await context.setOffline(false);
    await confirmClose.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    await expect(networkError).toHaveCount(0);
  });

  test("falha nos Afastados: o grupo abre e diz quantas não foram salvas, e Tentar todas leva o foco até lá mesmo com o grupo recolhido", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    // A turma Adulto do seed tem dois alunos afastados matriculados.
    const { rollUrl } = await openFreshExtraSessionForTest(page, "Adulto — Fundamentos");
    const group = page.locator("details").filter({ hasText: /^Afastados \(\d+\)/ });
    const summary = group.locator("summary");
    await waitForHydration(page.getByRole("button", { name: "Fechar chamada" }));
    await summary.click();
    const onLeave = group.getByRole("listitem");
    await expect(onLeave.nth(1)).toBeVisible();
    const firstAbsent = onLeave.first().getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(firstAbsent);

    // As duas faltas ficam sem confirmação.
    const reads = await blockReads(page, rollUrl);
    await context.setOffline(true);
    await firstAbsent.click();
    await onLeave.nth(1).getByRole("button", { name: "Falta", exact: true }).click();
    await expect(page.getByText("2 marcações estão sem confirmação.")).toBeVisible();
    // O título do grupo diz quantas, mesmo recolhido (antes: só "Afastados (2)"), sem afirmar que
    // não foram salvas (podem estar no banco; ROLL3-07).
    await expect(summary).toContainText("2 marcações a conferir");
    await summary.click();
    await expect(group).not.toHaveAttribute("open", "");
    await expect(summary).toContainText("2 marcações a conferir");

    // "Tentar todas" pelo teclado, com o grupo recolhido: o grupo abre e o foco vai para o
    // primeiro afastado (antes: o foco caía no começo da página).
    await context.setOffline(false);
    await reads.restore();
    const retryAll = page.getByRole("button", { name: "Tentar todas" });
    await retryAll.focus();
    await page.keyboard.press("Enter");
    await expect(group).toHaveAttribute("open", "");
    await expect(firstAbsent).toBeFocused();
    await expect(firstAbsent).toHaveAttribute("aria-pressed", "true");
    await expect(summary).not.toContainText("a conferir");

    // De volta à chamada com uma falha nos Afastados: o grupo abre sozinho.
    await blockReads(page, rollUrl);
    await context.setOffline(true);
    await onLeave.nth(1).getByRole("button", { name: "Justificada", exact: true }).click();
    await expect(summary).toContainText("1 marcação a conferir");
    await context.setOffline(false);
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    expect(dialogs).toEqual([
      "1 marcação está sem confirmação. Ela vai ficar num aviso no topo das páginas da academia. Sair da chamada?",
    ]);
    await unsavedNotice(page, "Adulto — Fundamentos")
      .getByRole("link", { name: /^Voltar para a chamada/ })
      .click();
    await expect(page).toHaveURL(rollUrl);
    await expect(group).toHaveAttribute("open", "");
    await expect(summary).toContainText("1 marcação a conferir");
  });

  test("falha no aviso e um link para fora da academia: pergunta antes; e recarregar fora dela também pergunta", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);
    const { row, name, registration } = await firstRollRow(page);
    const absent = row.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
    const saves = await holdSaves(page, rollUrl);
    saves.release("abort");
    await absent.click();
    await expect(row.getByText("Sem confirmação: Falta.")).toBeVisible();

    // Voltar pelo navegador: a falha vai para o aviso da tela Chamada.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    const notice = unsavedNotice(page, CLASS_NAME);
    await expect(notice).toContainText(
      `Falta de ${name}, matrícula ${registration}, está sem confirmação.`,
    );

    let answer: "accept" | "dismiss" = "dismiss";
    const dialogs: { type: string; message: string }[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push({ type: dialog.type(), message: dialog.message() });
      void (answer === "accept" ? dialog.accept() : dialog.dismiss());
    });

    // O nome do usuário leva à conta, fora da academia: lá o aviso não aparece, e o link pergunta
    // (antes: saía sem perguntar, e a falha sumia da vista).
    const account = page.locator('header a[href="/account"]');
    await account.click();
    await expect
      .poll(() => dialogs)
      .toEqual([{ type: "confirm", message: LEAVE_ACADEMY_QUESTION }]);
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));

    // Sai mesmo assim; na conta, recarregar pergunta antes (a falha só existe na memória da aba).
    answer = "accept";
    await account.click();
    await expect(page).toHaveURL(/\/account$/);
    answer = "dismiss";
    void page.evaluate(() => window.location.reload()).catch(() => {});
    await expect.poll(() => dialogs.map((d) => d.type)).toContain("beforeunload");
    await expect(page).toHaveURL(/\/account$/);

    // De volta à academia, a falha continua no aviso.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await expect(unsavedNotice(page, CLASS_NAME)).toContainText(
      `Falta de ${name}, matrícula ${registration}, está sem confirmação.`,
    );
  });

  test("com a tela seguinte ainda carregando, Voltar para a chamada no aviso não pergunta nada", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    // O link Frequência, no alto da chamada, guarda a tela de carregando. Quem volta antes disso, em décimos de
    // segundo, continua vendo a chamada até a outra chegar: não é o que este teste prova.
    const loadingScreen = page.waitForEvent("requestfinished", (request) => {
      const headers = request.headers();
      return (
        new URL(request.url()).pathname === `${DEMO_BASE}/attendance` &&
        headers["next-router-prefetch"] === "1" &&
        !headers["next-router-segment-prefetch"] &&
        /\/attendance\/[0-9a-f-]{36}$/.test(headers["next-url"] ?? "")
      );
    });
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);
    const { row } = await firstRollRow(page);
    const absent = row.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
    const saves = await holdSaves(page, rollUrl);
    saves.release("abort");
    await absent.click();
    await expect(row.getByText("Sem confirmação: Falta.")).toBeVisible();

    // A tela Chamada demora a chegar (rede lenta): a chamada sai da tela e o aviso aparece, com a
    // página seguinte ainda carregando.
    const attendance = new URL(`${DEMO_BASE}/attendance`, page.url()).href;
    let release: () => void = () => {};
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.href.startsWith(attendance) && !url.pathname.includes("/attendance/"),
      async (route) => {
        if (!route.request().headers()["next-router-prefetch"]) await slow;
        await route.continue().catch(() => {});
      },
    );
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await loadingScreen;
    await page.goBack({ waitUntil: "commit" });
    const notice = unsavedNotice(page, CLASS_NAME);
    await expect(notice).toBeVisible();
    // Ainda carregando: a chamada está escondida (não desmontada), e a tela Chamada não chegou.
    const rollHeading = page.locator("h1", { hasText: CLASS_NAME });
    await expect(rollHeading).toHaveCount(1);
    await expect(rollHeading).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: "Frequência" })).toHaveCount(0);

    // Antes: "1 marcação ainda não foi salva. Sair mesmo assim?", e "Cancelar" deixava a pessoa
    // parada na tela que carregava.
    await notice.getByRole("link", { name: /^Voltar para a chamada/ }).click();
    await expect(page).toHaveURL(rollUrl);
    await expect(row.getByText("Sem confirmação: Falta.")).toBeVisible();
    expect(dialogs).toEqual([]);
    release();
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("sessão que acabou no meio da chamada: a marcação diz o motivo, Entrar de novo leva ao login e de volta, e a marcação é salva (ux-UX3-05)", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);
    const { row } = await firstRollRow(page);
    const absent = row.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });

    // A sessão cai (expirou, ou "Sair" em outro aparelho): os cookies somem desta aba.
    await context.clearCookies();
    await absent.click();
    // Antes: "Não foi possível falar com o servidor", em dúvida, e "Tentar de novo" falhava igual;
    // depois, "Sua sessão expirou. Entre novamente." sem nenhum caminho para entrar.
    await expect(row.getByText("Não salvo: Falta.")).toBeVisible();
    await expect(
      page.getByText(
        "Sua sessão terminou. Toque em Entrar de novo: a marcação fica guardada nesta aba até você voltar.",
      ),
    ).toBeVisible();
    await expect(page.getByText(WAITING_MESSAGE)).toHaveCount(0);

    // "Entrar de novo": navegação suave até o login, sem a pergunta de saída; a memória da aba fica.
    const documents: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "document") documents.push(request.url());
    });
    await page.getByRole("link", { name: "Entrar de novo" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Facademia-demo%2Fattendance%2F/);
    expect(dialogs).toEqual([]);
    await page.getByLabel("E-mail").fill(DEMO.instructor);
    await page.getByLabel("Senha").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(rollUrl);
    expect(documents, "a aba não recarregou (a memória da chamada ficou)").toEqual([]);

    // De volta à chamada: a falha continua, agora dizendo que já dá para tentar de novo.
    await expect(row.getByText("Não salvo: Falta.")).toBeVisible();
    await expect(page.getByText("Você entrou de novo. Toque em Tentar de novo.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Entrar de novo" })).toHaveCount(0);
    await row.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "true");

    // Sem sessão, fechar a chamada leva ao login (a ação exige a própria sessão; SEC2-02).
    await context.clearCookies();
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Facademia-demo/);
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
  });

  test("sem conexão, abrir uma aula mostra o erro no próprio formulário, com o que foi digitado, e a tela Chamada continua", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // Uma turma só deste teste, com um horário hoje (arquivada no fim): o "Abrir chamada" da grade
    // aparece em qualquer dia da semana e em qualquer execução (antes: no fim de semana, ou com os
    // horários do dia já abertos, a conferência era pulada em silêncio; ux-E2E-02).
    const owner = await supabaseAs(DEMO.owner);
    const { data: academy } = await owner
      .from("academies")
      .select("id")
      .eq("slug", "academia-demo")
      .single();
    const slotClass = `Grade E2E ${uniqueSuffix()}`;
    const { data: slotClassId, error: saveError } = await owner.rpc("save_class", {
      p_academy_id: academy!.id,
      p_class_id: null as unknown as string,
      p_name: slotClass,
      p_audience: "all",
      p_min_age: null as unknown as number,
      p_max_age: null as unknown as number,
      p_default_instructor_id: null as unknown as string,
      p_capacity: null as unknown as number,
      p_schedules: [
        { weekday: weekdayOfIso(todayInAcademy()), starts_at: "23:30", duration_minutes: 30 },
      ],
    });
    expect(saveError).toBeNull();
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const time = await freeStartTimeToday(page, CLASS_NAME);
    const extra = card(page, "Aula extra");
    const classSelect = extra.getByLabel("Turma");
    await waitForHydration(classSelect);
    await classSelect.selectOption({ label: CLASS_NAME });
    await extra.getByLabel("Horário").fill(time);
    await extra.getByLabel("Duração (minutos)").fill("45");

    await context.setOffline(true);
    await extra.getByRole("button", { name: "Abrir aula extra" }).click();
    // Antes: a tela inteira virava "Algo deu errado", e o formulário voltava vazio.
    await expect(extra.getByRole("alert").filter({ hasText: UNANSWERED_MESSAGE })).toBeVisible();
    await expect(focused(page)).toContainText(UNANSWERED_MESSAGE);
    await expect(page.getByRole("heading", { name: PAGE_ERROR_TITLE })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Frequência" })).toBeVisible();
    await expect(classSelect.locator("option:checked")).toHaveText(CLASS_NAME);
    await expect(extra.getByLabel("Horário")).toHaveValue(time);
    await expect(extra.getByLabel("Duração (minutos)")).toHaveValue("45");

    // "Abrir chamada" do horário da grade de hoje: o erro fica logo abaixo do botão.
    try {
      const slotForm = slotCards(page, slotClass).locator("form");
      const openSlot = slotForm.getByRole("button", { name: /^Abrir chamada/ });
      await expect(openSlot).toHaveCount(1);
      await openSlot.click();
      await expect(slotForm.getByText(UNANSWERED_MESSAGE)).toBeVisible();
      await expect(page.getByRole("heading", { name: PAGE_ERROR_TITLE })).toHaveCount(0);
    } finally {
      await context.setOffline(false);
      const archived = await owner.rpc("set_class_archived", {
        p_class_id: slotClassId!,
        p_archived: true,
      });
      expect(archived.error).toBeNull();
    }
  });

  test("observação sem conexão: o erro fica no formulário, com o texto digitado, e a página não cai (ux-UX3-07, ux-E2E-03)", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/students?q=0001`);
    const studentLink = page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: "Matrícula 0001" })
      .getByRole("link")
      .first();
    await studentLink.click();
    await page.waitForURL(/\/students\/[0-9a-f-]{36}$/);
    const note = page.getByLabel("Nova observação");
    await waitForHydration(note);
    const typed = `Observação sem conexão (E2E ${uniqueSuffix()})`;
    await note.fill(typed);

    await context.setOffline(true);
    await page.getByRole("button", { name: "Registrar observação" }).click();
    // Antes: a página virava "Algo deu errado. Não foi possível concluir…", e "Tentar de novo"
    // voltava com o campo vazio (a observação digitada se perdia).
    const noteForm = page.locator("form").filter({ has: page.getByLabel("Nova observação") });
    await expect(noteForm.getByRole("alert").filter({ hasText: UNANSWERED_MESSAGE })).toBeVisible();
    await expect(page.getByLabel("Nova observação")).toHaveValue(typed);
    await expect(page.getByRole("heading", { name: PAGE_ERROR_TITLE })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Abrir menu" })).toBeVisible();
    // Sem registrar de verdade: a observação de teste não fica na ficha do aluno do seed.
    await context.setOffline(false);
  });

  test("Sair recarrega a página: não espera a gravação no ar, pergunta antes, e quem entra depois na mesma aba não vê nada", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.nth(1)).toBeVisible();
    const absent = rows.first().getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);

    // Uma falha na primeira linha e, na segunda, uma gravação que fica no ar (nunca responde).
    const failing = await holdSaves(page, rollUrl);
    failing.release("abort");
    await absent.click();
    await expect(rows.first().getByText("Sem confirmação: Falta.")).toBeVisible();
    await failing.restore();
    await holdSaves(page, rollUrl);
    await rows.nth(1).getByRole("button", { name: "Justificada", exact: true }).click();
    await expect(rows.nth(1).getByText("Salvando…")).toBeVisible();

    // "Sair" pergunta uma vez só (marcação a caminho e com falha). Recusando, nada se perde;
    // aceitando, a página recarrega em /login logo, sem esperar a gravação parada
    // (security-SEC-S3-R1/R2).
    await page.evaluate(() => {
      (window as Window & { __beforeSignOut?: boolean }).__beforeSignOut = true;
    });
    const queues = () =>
      page.evaluate(
        () => Object.keys(sessionStorage).filter((k) => k.startsWith("beltflow.roll-queue")).length,
      );
    const dialogs: string[] = [];
    let leave = false;
    page.on("dialog", (dialog) => {
      dialogs.push(`${dialog.type()}: ${dialog.message()}`);
      void (leave ? dialog.accept() : dialog.dismiss());
    });
    const question =
      "confirm: 2 marcações estão sem confirmação. Se você sair, elas não serão enviadas de novo. Sair mesmo assim?";
    // No celular, o "Sair" fica no rodapé do menu.
    await openAppMenu(page);
    await page.getByRole("button", { name: "Sair" }).click();
    await expect.poll(() => dialogs).toEqual([question]);
    await expect(page).toHaveURL(rollUrl);
    expect(await queues()).toBe(1);

    leave = true;
    const clickedAt = Date.now();
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(Date.now() - clickedAt).toBeLessThan(10_000);
    expect(dialogs).toEqual([question, question]);
    expect(await queues()).toBe(0);
    expect(
      await page.evaluate(() => (window as Window & { __beforeSignOut?: boolean }).__beforeSignOut),
    ).toBeUndefined();
    // Nenhum cookie de sessão fica no navegador, nem vazio (antes: "sb-…=; Path=/" como cookie de
    // sessão, sem HttpOnly, até fechar o navegador; security-SEC3-AUTH-02).
    expect((await page.context().cookies()).filter((c) => c.name.startsWith("sb-"))).toEqual([]);
    // A sessão acabou de fato: a academia manda para o login.
    const afterSignOut = await page.request.get(DEMO_BASE, { maxRedirects: 0 });
    expect(afterSignOut.status()).toBe(307);
    expect(afterSignOut.headers().location).toMatch(/\/login\?next=/);

    // Outra pessoa da equipe entra na mesma aba, pela página de login em que o "Sair" parou.
    await page.getByLabel("E-mail").fill(DEMO.owner);
    await page.getByLabel("Senha").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);
    await expect(page.getByText(UNSAVED_MARK_TEXT)).toHaveCount(0);

    // Na chamada, nada da sessão anterior: nem a falha, nem a gravação que ficou no ar.
    await page.goto(rollUrl);
    await expect(rows.first()).toBeVisible();
    await expect(page.getByText(/^(Não salvo|Sem confirmação):/)).toHaveCount(0);
    await expect(page.getByText("Salvando…")).toHaveCount(0);
    await expect(rows.first().getByRole("button", { name: "Falta", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("gravação presa além do tempo-limite: a chamada para de esperar, as marcações seguintes são salvas, a linha presa diz o que acontece, e a gravação antiga que chega depois não passa por cima da nova (O1, O2; ux-E2E-01, ux-UX3-01)", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 390, height: 664 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);
    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.nth(1)).toBeVisible();
    const total = await rows.count();
    const first = rows.first();
    const absent = first.getByRole("button", { name: "Falta", exact: true });
    const present = first.getByRole("button", { name: "Presente", exact: true });
    await waitForHydration(absent);

    // Só a primeira marcação fica presa no ar (a conexão dela caiu em silêncio); as outras passam.
    type Body = { userId: string; entries: { seq: number; status: string | null }[] };
    const bodies: Body[] = [];
    await page.route(marksOf(rollUrl), async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      bodies.push(route.request().postDataJSON() as Body);
      if (bodies.length > 1) await route.continue();
    });

    await absent.click();
    await expect(first.getByText("Salvando…")).toBeVisible();
    // A seguinte espera a presa: sai uma requisição por vez.
    const second = rows.nth(1);
    await second.getByRole("button", { name: "Presente", exact: true }).click();
    await expect(second.getByText("Salvando…")).toBeVisible();
    expect(bodies).toHaveLength(1);

    // Passa do tempo-limite. Antes: a presa continuava no ar por minutos, e fechar a chamada, incluir
    // avulso e ler o banco esperavam por ela. Agora ela é cortada. A seguinte esperou demais para sair às
    // cegas, e as duas esperam a tela ler o banco, que ainda não responde.
    const reads = await blockReads(page, rollUrl);
    const cut = page.waitForEvent("requestfailed", (request) => request.url() === marksOf(rollUrl));
    await page.clock.fastForward(20_500);
    await cut;
    await expect(first.getByText("Conferir", { exact: true })).toBeVisible();
    // O aviso abre com a lista parada.
    await page.clock.fastForward(3_100);
    await expect(first.getByText("Sem confirmação: Falta.")).toBeVisible();
    await expect(second.getByText("Sem confirmação: Presente.")).toBeVisible();
    await expect(
      page.getByText(`2 marcações estão sem confirmação. ${WAITING_MESSAGE}`),
    ).toBeVisible();
    await expect(first.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Incluir avulso" })).toBeEnabled();

    // A leitura volta: as que ela marca agora saem já, e as duas paradas, quando a lista parar.
    await page.waitForTimeout(1_100);
    await reads.restore();
    await page.getByRole("button", { name: "Marcar restantes como presentes" }).click();
    // Sem o sinal verde enquanto a presa não tem confirmação (ux-UX3-04).
    await expect(page.getByText("Restam 2 marcações para salvar.", { exact: true })).toBeVisible();
    await expect(page.getByText("Todos da lista têm marcação.")).toHaveCount(0);
    await expect(rollCount(page, "Presentes")).toHaveText(String(total - 2));
    const owner = await supabaseAs(DEMO.owner);
    const marksInDb = async () =>
      (await owner.from("attendance").select("status").eq("session_id", sessionIdOf(rollUrl)))
        .data ?? [];
    await expect.poll(async () => (await marksInDb()).length).toBeGreaterThanOrEqual(total - 2);

    await page.clock.fastForward(46_000);
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await marksInDb()).length).toBe(total);
    await expect(page.getByText("Salvando…")).toHaveCount(0);
    await page.clock.fastForward(3_100);
    await expect(page.getByText(/^(Não salvo|Sem confirmação):/)).toHaveCount(0);
    await page.waitForTimeout(1_100);

    // A pessoa muda de ideia na linha presa: Presente sai na hora, com seq maior, e é salvo.
    await present.click();
    await expect(first.getByText("Salvo", { exact: true })).toBeVisible();
    await expect(present).toHaveAttribute("aria-pressed", "true");
    expect(bodies.at(-1)!.entries[0]!.seq).toBeGreaterThan(bodies[0]!.entries[0]!.seq);
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible();

    // A Falta presa finalmente chega ao servidor (o corte não a tira do caminho): o banco a ignora
    // (seq menor), e nem o banco nem a tela voltam para ela. Antes: ela vencia o Presente em silêncio.
    const late = await page.request.post(marksOf(rollUrl), {
      headers: { origin: new URL(rollUrl).origin },
      data: bodies[0],
    });
    expect(await late.json()).toMatchObject({ ok: true, saved: 0 });
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(1_000);
    await expect(present).toHaveAttribute("aria-pressed", "true");
    await expect(absent).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText(/^(Não salvo|Sem confirmação):/)).toHaveCount(0);
    await expect(rollCount(page, "Faltas")).toHaveText("0");
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    const final = await marksInDb();
    expect(final).toHaveLength(total);
    expect(final.every((m) => m.status === "present")).toBe(true);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("recarregar a página com marcações a caminho: elas voltam às linhas e são salvas, sem duplicar (O3)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);
    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.nth(1)).toBeVisible();
    const absent = rows.first().getByRole("button", { name: "Falta", exact: true });
    const excused = rows.nth(1).getByRole("button", { name: "Justificada", exact: true });
    await waitForHydration(absent);

    // As gravações ficam no ar (conexão parada); a pessoa recarrega a página.
    const saves = await holdSaves(page, rollUrl);
    const sent: { studentId: string; status: string | null; seq: number; tabId: string }[][] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url() === marksOf(rollUrl)) {
        sent.push((request.postDataJSON() as { entries: (typeof sent)[number] }).entries);
      }
    });
    await absent.click();
    await excused.click();
    await expect(rows.first().getByText("Salvando…")).toBeVisible();
    await expect(rows.nth(1).getByText("Salvando…")).toBeVisible();
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.type());
      void dialog.accept();
    });
    // Recarregar pela própria página (como F5): o navegador pergunta antes (beforeunload: ainda há
    // marcação a caminho), e a pessoa confirma.
    const reloaded = page.waitForEvent("load");
    // A página que fecha às vezes ainda manda a que esperava na fila, por fora da rede do teste: aqui, não.
    void page
      .evaluate(() => {
        window.fetch = () => new Promise(() => {});
        window.location.reload();
      })
      .catch(() => {});
    await reloaded;
    expect(dialogs).toContain("beforeunload");

    // Depois de recarregar: as duas marcações voltam às linhas, a caminho, e saem de novo sozinhas.
    await expect(rows.first().getByText("Salvando…")).toBeVisible();
    await expect(rows.nth(1).getByText("Salvando…")).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await expect(excused).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => sent.length).toBeGreaterThanOrEqual(2);
    // O reenvio leva o mesmo id de aba e o mesmo seq de cada marcação (se a primeira tivesse
    // chegado ao banco, a de agora não mudaria nada). A Justificada ainda esperava na fila da
    // página antiga (nem tinha saído), e sai agora com o seq que já tinha, maior que o da Falta.
    const [original] = sent[0]!;
    const resent = sent[sent.length - 1]!;
    expect(resent).toHaveLength(2);
    const again = resent.find((m) => m.studentId === original!.studentId);
    expect(again).toMatchObject({ status: "absent", seq: original!.seq, tabId: original!.tabId });
    const queued = resent.find((m) => m.studentId !== original!.studentId);
    expect(queued).toMatchObject({ status: "excused", tabId: original!.tabId });
    expect(queued!.seq).toBeGreaterThan(original!.seq);
    saves.release("continue");
    await expect(rows.first().getByText("Salvo", { exact: true })).toBeVisible();
    await expect(rows.nth(1).getByText("Salvo", { exact: true })).toBeVisible();
    const owner = await supabaseAs(DEMO.owner);
    const { data: marks } = await owner
      .from("attendance")
      .select("status")
      .eq("session_id", sessionIdOf(rollUrl));
    expect(marks?.map((m) => m.status).sort()).toEqual(["absent", "excused"]);

    // Tudo salvo: recarregar de novo não pergunta nem manda nada.
    const after = sent.length;
    dialogs.length = 0;
    const reloadedAgain = page.waitForEvent("load");
    void page.evaluate(() => window.location.reload()).catch(() => {});
    await reloadedAgain;
    await expect(rows.first()).toBeVisible();
    await waitForHydration(absent);
    await page.waitForTimeout(500);
    expect(dialogs).toEqual([]);
    expect(sent.length).toBe(after);
    await expect(page.getByText("Salvando…")).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("Sair sem rede no aparelho: avisa e fica na página, em vez da tela de erro do navegador (security-SEC3-AUTH-08)", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    // No celular, o "Sair" fica no rodapé do menu.
    await openAppMenu(page);
    const signOut = page.getByRole("button", { name: "Sair" });
    await waitForHydration(signOut);
    await context.setOffline(true);
    await signOut.click();
    // Antes: chrome-error://chromewebdata/, e a sessão ficava no aparelho com a pessoa achando que
    // tinha saído.
    await expect(
      page.getByRole("alert").filter({
        hasText: "Sem conexão: não foi possível sair. Conecte-se e toque em Sair de novo.",
      }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await context.setOffline(false);
    await signOut.click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("dois aparelhos na mesma chamada: a marcação que o outro mudou aparece ao voltar para a aba e, com a tela aberta, sozinha; a que está a caminho não some (professor-2)", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.clock.install();
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSessionForTest(page, CLASS_NAME);
    const { row, name, registration } = await firstRollRow(page);
    const mark = (label: string) => row.getByRole("button", { name: label, exact: true });
    await waitForHydration(mark("Presente"));
    await mark("Presente").click();
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();

    const context = await otherSession(browser, testInfo);
    try {
      const other = await context.newPage();
      await signIn(other, DEMO.owner, DEMO_PASSWORD);
      await other.goto(rollUrl);
      const otherRow = other
        .getByRole("region", { name: "Alunos da turma" })
        .getByRole("listitem")
        .filter({ hasText: name })
        .filter({ hasText: `Matrícula ${registration}` });
      const otherMark = (label: string) =>
        otherRow.getByRole("button", { name: label, exact: true });
      await waitForHydration(otherMark("Falta"));
      await expect(otherMark("Presente")).toHaveAttribute("aria-pressed", "true");
      await otherMark("Falta").click();
      await expect(otherRow.getByText("Salvo", { exact: true })).toBeVisible();

      // Volta para a aba: a tela mostra o que o banco tem.
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(mark("Falta")).toHaveAttribute("aria-pressed", "true");
      await expect(mark("Presente")).toHaveAttribute("aria-pressed", "false");

      // Agora o toque em Presente grava de verdade, e o outro aparelho, com a tela aberta, o vê.
      await mark("Presente").click();
      await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
      await otherMark("Justificada").click();
      await expect(otherRow.getByText("Salvo", { exact: true })).toBeVisible();
      await page.clock.fastForward(46_000);
      await expect(mark("Justificada")).toHaveAttribute("aria-pressed", "true");

      // Com a marcação a caminho, a conferência não acontece, e a escolha continua na tela.
      const saves = await holdSaves(page, rollUrl);
      await mark("Falta").click();
      await expect(row.getByText("Salvando…")).toBeVisible();
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(mark("Falta")).toHaveAttribute("aria-pressed", "true");
      saves.release("continue");
      await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
      await expect(mark("Falta")).toHaveAttribute("aria-pressed", "true");
    } finally {
      await context.close();
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("em 320 px, Justificada aparece inteira numa linha só, também marcada (abuso-6)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    await openFreshExtraSessionForTest(page, CLASS_NAME);
    const { row } = await firstRollRow(page);
    const button = row.getByRole("button", { name: "Justificada", exact: true });
    await waitForHydration(button);
    const label = button.getByText("Justificada", { exact: true });
    expect(await linesOf(label)).toBe(1);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect(await linesOf(label)).toBe(1);
    await expectTapTarget(button);
    await expectNoHorizontalScroll(page);
    // Salva antes do fim: senão, ela chega depois de a limpeza ler as marcações e segura o cancelamento.
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
  });

  test("no tablet deitado e no notebook, o nome do aluno cabe na linha, sem passar por baixo dos botões", async ({
    page,
  }) => {
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    await openFreshExtraSessionForTest(page, CLASS_NAME);
    const { row, name } = await firstRollRow(page);
    // A lista divide a tela com o menu e os dados da aula. Antes: uma letra por linha a 1024 px, e
    // quatro linhas a 1280 px.
    for (const width of [1024, 1180, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const text = (await row.getByText(name, { exact: true }).boundingBox())!;
      const button = (await row.getByRole("button", { name: "Presente" }).boundingBox())!;
      expect(text.width, `largura do nome a ${width} px`).toBeGreaterThan(150);
      const beside = text.x + text.width <= button.x;
      const above = text.y + text.height <= button.y;
      expect(beside || above, `nome e botões separados a ${width} px`).toBe(true);
      expect(await linesOf(row.getByText("Justificada")), `Justificada a ${width} px`).toBe(1);
    }
    await expectNoHorizontalScroll(page);
  });

  test("aula cancelada: motivo inteiro no card e na chamada, sem contagens", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const reason = `Feriado municipal: tatame fechado para reforma do piso (E2E ${uniqueSuffix()})`;
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time } = await openFreshExtraSessionForTest(page, CLASS_NAME);

    const cancel = page.getByRole("button", { name: "Cancelar aula" });
    await waitForHydration(cancel);
    await cancel.click();
    await page.getByLabel("Motivo do cancelamento").fill(reason);
    await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await expect(
      page.getByText(
        `Aula cancelada: ${reason}. A chamada fica só para consulta e não conta na frequência.`,
      ),
    ).toBeVisible();
    await expect(page.getByText("Sem marcação", { exact: true })).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    // No card da tela Chamada, o motivo quebra linha em vez de ser cortado com reticências.
    await page.goto(`${DEMO_BASE}/attendance`);
    const slot = slotCards(page, CLASS_NAME, `${time}–`);
    const badge = slot.getByText(`Cancelada: ${reason}`);
    await expect(badge).toBeVisible();
    const clipped = await badge.evaluate(
      (element) =>
        element.scrollWidth > element.clientWidth + 1 ||
        getComputedStyle(element).textOverflow === "ellipsis",
    );
    expect(clipped).toBe(false);
    await expectNoHorizontalScroll(page);
  });
});
