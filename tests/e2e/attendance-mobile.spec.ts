import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  addMinutesHHMM,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  openFreshExtraSession,
  rollCount,
  signIn,
  slotCards,
  timeInAcademyIn,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";

/** Mensagem de falha sem conexão (roll-state.ts). */
const NETWORK_MESSAGE = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

/**
 * Segura no ar as gravações da chamada (a Server Action é um POST na própria página da chamada)
 * até o teste decidir: `release("abort")` derruba a conexão; `release("continue")` deixa passar.
 */
async function holdSaves(page: Page, rollUrl: string) {
  let release: (mode: "continue" | "abort") => void = () => {};
  const decided = new Promise<"continue" | "abort">((resolve) => {
    release = resolve;
  });
  await page.route(rollUrl, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return (await decided) === "abort" ? route.abort("internetdisconnected") : route.continue();
  });
  return { release: (mode: "continue" | "abort") => release(mode) };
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

  test("professor abre a chamada de hoje, marca todos, ajusta uma falta, inclui avulso e fecha, sem recarregar a página", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);

    // 1. Tela Chamada: abre uma aula extra do Treino livre, hoje, num horário livre.
    await page.goto(`${DEMO_BASE}/attendance`);
    await expectNoHorizontalScroll(page);
    const { time, rollUrl } = await openFreshExtraSession(page, CLASS_NAME);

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
    await expect(page.getByText("Quem ficou sem marcação vai ficar com falta.")).toBeVisible();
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
    // corrige por 48 horas).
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
    // Fechada, mas o professor ainda corrige por 48 horas: o link diz isso.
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
    const { time, rollUrl } = await openFreshExtraSession(page, CLASS_NAME);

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
    await expect.poll(() => dialogs).toEqual(["1 marcação ainda não foi salva. Sair mesmo assim?"]);
    expect(page.url()).toBe(rollUrl);

    // A gravação falha: a linha diz QUAL marcação não foi salva; o motivo aparece uma vez, acima.
    saves.release("abort");
    await expect(rows.first().getByText("Não salvo: Falta.")).toBeVisible();
    await expect(page.getByText("1 marcação não foi salva.")).toBeVisible();
    await expect(page.getByText(NETWORK_MESSAGE)).toHaveCount(1);
    await expect(absent).toHaveAttribute("aria-pressed", "false");

    // Dentro da academia (menu), também pergunta enquanto a falha está na tela.
    await page
      .getByRole("navigation", { name: "Seções da academia" })
      .getByRole("link", { name: "Início", exact: true })
      .click();
    await expect.poll(() => dialogs.length).toBe(2);
    expect(page.url()).toBe(rollUrl);

    // "Tentar de novo" pelo teclado, com a rede de volta: salva, e o foco vai para a Falta (o
    // botão usado sai da tela; roll-R7).
    await page.unroute(rollUrl);
    const retry = rows.first().getByRole("button", { name: "Tentar de novo" });
    await retry.focus();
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
    await page.getByRole("main").getByRole("link", { name: "Chamada", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    expect(dialogs).toHaveLength(2);
    const saving = page
      .getByRole("status")
      .filter({ hasText: `Salvando 1 marcação da chamada de ${CLASS_NAME}` });
    await expect(saving).toBeVisible();
    second.release("continue");
    await expect(saving).toHaveCount(0);
    // A tela Chamada já mostra as duas marcações (ela atualiza depois que a fila esvazia).
    await expect(slotCards(page, CLASS_NAME, `${time}–`)).toContainText(
      `Aberta: 2 de ${total} marcados`,
    );
    await page.unroute(rollUrl);
  });

  test("voltar pelo navegador com a gravação no ar: a falha vira aviso em toda a academia, e a chamada a mostra de volta", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time, rollUrl } = await openFreshExtraSession(page, CLASS_NAME);

    const { rows, row, name, registration } = await firstRollRow(page);
    const total = await rows.count();
    const absent = row.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);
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
    await expect(page.getByRole("heading", { level: 1, name: "Chamada" })).toBeVisible();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: `Salvando 1 marcação da chamada de ${CLASS_NAME}` }),
    ).toBeVisible();

    // A gravação falha fora da chamada: o aviso diz o aluno, a matrícula e a marcação.
    saves.release("abort");
    const notice = unsavedNotice(page, CLASS_NAME);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(`${time}–`);
    await expect(notice).toContainText(
      `Falta de ${name}, matrícula ${registration}, não foi salva.`,
    );
    await expectNoHorizontalScroll(page);

    // O aviso fica em toda página da academia.
    await page
      .getByRole("navigation", { name: "Seções da academia" })
      .getByRole("link", { name: "Início", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}$`));
    await expect(notice).toContainText(
      `Falta de ${name}, matrícula ${registration}, não foi salva.`,
    );

    // "Voltar para a chamada" (44 px): a linha mostra a falha como se ela tivesse acontecido na
    // tela, e o aviso daquela chamada sai.
    await page.unroute(rollUrl);
    const back = notice.getByRole("link", { name: /^Voltar para a chamada/ });
    await expectTapTarget(back);
    await back.click();
    await expect(page).toHaveURL(rollUrl);
    await expect(row.getByText("Não salvo: Falta.")).toBeVisible();
    await expect(page.getByText("1 marcação não foi salva.")).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "false");
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);

    // "Tentar de novo" salva; sair agora não deixa aviso nem pergunta nada.
    await row.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(row.getByText("Salvo", { exact: true })).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("main").getByRole("link", { name: "Chamada", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    await expect(slotCards(page, CLASS_NAME, `${time}–`)).toContainText(
      `Aberta: 1 de ${total} marcados`,
    );
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);
    await expect(page.getByText(/não foi salva\./)).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  test("a gravação antiga que falha depois de voltar para a chamada aparece na linha", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSession(page, CLASS_NAME);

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
    await expect(row.getByText("Não salvo: Justificada.")).toBeVisible();
    await expect(excused).toHaveAttribute("aria-pressed", "false");
    await expect(unsavedNotice(page, CLASS_NAME)).toHaveCount(0);

    await page.unroute(rollUrl);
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
    const { time } = await openFreshExtraSession(page, CLASS_NAME, { after: after! });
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
    await openFreshExtraSession(page, "Adulto — Fundamentos");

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
    await openFreshExtraSession(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    expect(total, "o Treino livre do seed tem vários alunos").toBeGreaterThan(1);
    const markAll = page.getByRole("button", { name: "Marcar todos presentes" });
    await waitForHydration(markAll);

    await context.setOffline(true);
    await markAll.click();
    // Um aviso acima da lista, com o motivo uma vez só; cada linha diz o que não foi salvo.
    await expect(page.getByText(`${total} marcações não foram salvas.`)).toBeVisible();
    await expect(page.getByText(NETWORK_MESSAGE)).toHaveCount(1);
    await expect(rows.filter({ hasText: "Não salvo: Presente." })).toHaveCount(total);
    await expect(rollCount(page, "Presentes")).toHaveText("0");
    // Ninguém mais para marcar: no lugar do botão, quantas marcações faltam salvar (roll-R5).
    await expect(
      page.getByText(`Faltam só as ${total} marcações que não foram salvas.`),
    ).toBeVisible();

    // "Tentar todas" pelo teclado: o aviso some, e o foco vai para o primeiro aluno, não para o
    // começo da página (roll-R7).
    await context.setOffline(false);
    const retryAll = page.getByRole("button", { name: "Tentar todas" });
    await retryAll.focus();
    await page.keyboard.press("Enter");
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(rows.first().getByRole("button", { name: "Presente", exact: true })).toBeFocused();
    await expect(page.getByText(/marcações? não fo(i|ram) salvas?\./)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tentar todas" })).toHaveCount(0);
    // A nova tentativa terminou de gravar antes de a conexão cair de novo (sem isso, a resposta
    // ainda chegando seria cortada no meio, e a fila esperaria por ela).
    await expect(page.getByText("Salvando…")).toHaveCount(0);

    // Trocar para Justificada sem conexão: a linha diz que a Justificada não foi salva, mostra o
    // que o banco tem (Presente) e marca a escolha perdida com borda tracejada.
    const first = rows.first();
    const excused = first.getByRole("button", { name: "Justificada", exact: true });
    await context.setOffline(true);
    await excused.click();
    await expect(first.getByText("Não salvo: Justificada.")).toBeVisible();
    await expect(first.getByRole("button", { name: "Presente", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(excused).toHaveAttribute("aria-pressed", "false");
    await expect(excused).toHaveClass(/border-dashed/);
    await context.setOffline(false);
    await first.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(excused).toHaveAttribute("aria-pressed", "true");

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
    await openFreshExtraSession(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    expect(total, "o Treino livre do seed tem vários alunos").toBeGreaterThan(1);
    const first = rows.first();
    const absent = first.getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);

    // A falta não sai (sem conexão): a linha fica com "Não salvo: Falta." e sem marcação.
    await context.setOffline(true);
    await absent.click();
    await expect(first.getByText("Não salvo: Falta.")).toBeVisible();
    await context.setOffline(false);

    // A pessoa já decidiu essa linha: o botão é "restantes" e marca só os outros (roll-R5).
    await page.getByRole("button", { name: "Marcar restantes como presentes" }).click();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total - 1));
    await expect(first.getByText("Não salvo: Falta.")).toBeVisible();
    await expect(first.getByRole("button", { name: "Presente", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByText("Falta só a marcação que não foi salva.")).toBeVisible();

    // "Tentar de novo" grava a falta que a pessoa escolheu.
    await first.getByRole("button", { name: "Tentar de novo" }).click();
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await expect(rollCount(page, "Faltas")).toHaveText("1");
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible();
  });

  test("sem conexão, cancelar, trocar o professor e fechar mostram o erro no formulário, e a chamada continua na tela", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    await openFreshExtraSession(page, CLASS_NAME);

    const nav = page.getByRole("navigation", { name: "Seções da academia" });
    const roll = page.getByRole("region", { name: "Alunos da turma" });
    const crashed = page.getByRole("heading", { name: "Algo deu errado" });
    const cancel = page.getByRole("button", { name: "Cancelar aula" });
    await waitForHydration(cancel);

    // Cancelar sem conexão: o erro aparece, o motivo continua no campo, e a página não cai
    // (antes: a tela inteira virava "Algo deu errado"; roll-R3).
    await cancel.click();
    const reason = page.getByLabel("Motivo do cancelamento");
    await reason.fill("Chuva forte (E2E)");
    await context.setOffline(true);
    await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
    await expect(page.getByText(NETWORK_MESSAGE)).toBeVisible();
    await expect(reason).toHaveValue("Chuva forte (E2E)");
    await expect(crashed).toHaveCount(0);
    await expect(nav).toBeVisible();
    await expect(roll).toBeVisible();
    await page.getByRole("button", { name: "Voltar", exact: true }).click();

    // Trocar o professor sem conexão: o erro aparece no formulário, com o professor escolhido.
    await page.getByRole("button", { name: "Trocar professor" }).click();
    const instructorSelect = page.getByLabel("Professor da aula");
    await instructorSelect.selectOption({ label: "Sem professor" });
    await page.getByRole("button", { name: "Salvar professor" }).click();
    await expect(
      page.locator("form").filter({ has: instructorSelect }).getByText(NETWORK_MESSAGE),
    ).toBeVisible();
    await expect(page.getByLabel("Professor da aula")).toHaveValue("");
    await expect(crashed).toHaveCount(0);
    await expect(roll).toBeVisible();

    // Fechar sem conexão: o erro aparece, e a chamada continua aberta.
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByText(NETWORK_MESSAGE)).toHaveCount(3);
    await expect(crashed).toHaveCount(0);
    await expect(nav).toBeVisible();
    await expect(page.getByText("Aberta", { exact: true })).toBeVisible();

    // De volta à rede, fechar dá certo.
    await context.setOffline(false);
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
  });

  test("Sair recarrega a página: não espera a gravação no ar, pergunta antes, e quem entra depois na mesma aba não vê nada", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { rollUrl } = await openFreshExtraSession(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.nth(1)).toBeVisible();
    const absent = rows.first().getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);

    // Uma falha na primeira linha e, na segunda, uma gravação que fica no ar (nunca responde).
    const failing = await holdSaves(page, rollUrl);
    failing.release("abort");
    await absent.click();
    await expect(rows.first().getByText("Não salvo: Falta.")).toBeVisible();
    await page.unroute(rollUrl);
    await holdSaves(page, rollUrl);
    await rows.nth(1).getByRole("button", { name: "Justificada", exact: true }).click();
    await expect(rows.nth(1).getByText("Salvando…")).toBeVisible();

    // "Sair": o navegador pergunta (beforeunload: marcação a caminho e com falha); aceitando, a
    // página recarrega em /login logo, sem esperar a gravação parada (security-SEC-S3-R1/R2).
    await page.evaluate(() => {
      (window as Window & { __beforeSignOut?: boolean }).__beforeSignOut = true;
    });
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.type());
      void dialog.accept();
    });
    const clickedAt = Date.now();
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(Date.now() - clickedAt).toBeLessThan(10_000);
    expect(dialogs).toContain("beforeunload");
    expect(
      await page.evaluate(() => (window as Window & { __beforeSignOut?: boolean }).__beforeSignOut),
    ).toBeUndefined();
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
    await expect(page.getByText(/não foi salva\./)).toHaveCount(0);

    // Na chamada, nada da sessão anterior: nem a falha, nem a gravação que ficou no ar.
    await page.goto(rollUrl);
    await expect(rows.first()).toBeVisible();
    await expect(page.getByText("Não salvo: Falta.")).toHaveCount(0);
    await expect(page.getByText("Salvando…")).toHaveCount(0);
    await expect(rows.first().getByRole("button", { name: "Falta", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("aula cancelada: motivo inteiro no card e na chamada, sem contagens", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const reason = `Feriado municipal: tatame fechado para reforma do piso (E2E ${uniqueSuffix()})`;
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time } = await openFreshExtraSession(page, CLASS_NAME);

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
