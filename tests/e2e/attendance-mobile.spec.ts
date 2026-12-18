import { expect, type Locator, type Page, test } from "@playwright/test";

import {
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
  uniqueSuffix,
  waitForHydration,
} from "./helpers";

/** Mensagem de falha sem conexão (roll-state.ts). */
const NETWORK_MESSAGE = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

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
    await markAll.click();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(rollCount(page, "Sem marcação")).toHaveCount(1);
    await expect(rollCount(page, "Sem marcação")).toHaveText("0");
    await expect(markAll).toHaveCount(0);
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible();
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

  test("sair da chamada com marcação não salva pergunta antes, e a falha não some em silêncio", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, DEMO.instructor, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/attendance`);
    const { time, rollUrl } = await openFreshExtraSession(page, CLASS_NAME);

    const rows = page.getByRole("region", { name: "Alunos da turma" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    const absent = rows.first().getByRole("button", { name: "Falta", exact: true });
    await waitForHydration(absent);

    // Segura a gravação no ar (a Server Action é um POST na própria página da chamada).
    let release: (mode: "continue" | "abort") => void = () => {};
    const decided = new Promise<"continue" | "abort">((resolve) => {
      release = resolve;
    });
    await page.route(rollUrl, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      return (await decided) === "abort" ? route.abort("internetdisconnected") : route.continue();
    });
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });

    await absent.click();
    await expect(rows.first().getByText("Salvando…")).toBeVisible();

    // Link do topo com a gravação no ar: pergunta antes; "Cancelar" fica na chamada.
    const back = page.getByRole("main").getByRole("link", { name: "Chamada", exact: true });
    await back.click();
    await expect.poll(() => dialogs).toEqual(["1 marcação ainda não foi salva. Sair mesmo assim?"]);
    expect(page.url()).toBe(rollUrl);

    // A gravação falha: a linha diz QUAL marcação não foi salva; o motivo aparece uma vez, acima.
    release("abort");
    await expect(rows.first().getByText("Não salvo: Falta.")).toBeVisible();
    await expect(page.getByText("1 marcação não foi salva.")).toBeVisible();
    await expect(page.getByText(NETWORK_MESSAGE)).toHaveCount(1);
    await expect(absent).toHaveAttribute("aria-pressed", "false");

    // O menu também pergunta, enquanto a falha está na tela.
    await page
      .getByRole("navigation", { name: "Seções da academia" })
      .getByRole("link", { name: "Início", exact: true })
      .click();
    await expect.poll(() => dialogs.length).toBe(2);
    expect(page.url()).toBe(rollUrl);

    // "Tentar de novo" com a rede de volta: salva, e sair não pergunta mais. A tela Chamada já
    // chega com a marcação nova (a página atualiza depois que a fila esvazia).
    await page.unroute(rollUrl);
    await rows.first().getByRole("button", { name: "Tentar de novo" }).click();
    await expect(rows.first().getByText("Salvo", { exact: true })).toBeVisible();
    await expect(absent).toHaveAttribute("aria-pressed", "true");
    await back.click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/attendance$`));
    expect(dialogs).toHaveLength(2);
    await expect(slotCards(page, CLASS_NAME, `${time}–`)).toContainText(
      `Aberta: 1 de ${total} marcados`,
    );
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

    await context.setOffline(false);
    await page.getByRole("button", { name: "Tentar todas" }).click();
    await expect(rollCount(page, "Presentes")).toHaveText(String(total));
    await expect(page.getByText(/marcações? não fo(i|ram) salvas?\./)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tentar todas" })).toHaveCount(0);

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
