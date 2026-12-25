import { type BrowserContext, expect, type Page, test } from "./fixtures";
import { confirmedAccount, reactivateIfSuspended } from "./billing-helpers";
import {
  addMinutesHHMM,
  expectNoHorizontalScroll,
  expectTapTarget,
  PASSWORD,
  signIn,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { suspendAcademy } from "./pilot-helpers";
import { otherSession } from "./portal-helpers";
import {
  archiveStudent,
  createRollAcademy,
  enrollStudent,
  markButton,
  markElsewhere,
  openRollToday,
  recordedMarks,
  ROLL_NAMES,
  type RollAcademy,
  type RollName,
  rollNetwork,
  rollRow,
  setStudentStatus,
} from "./roll-helpers";

// Sprint 16, parte A — a chamada com o sinal ruim (docs/sprints/sprint-16/CONTRACT.md): o que ficou
// sem resposta sai sozinho quando a tela volta a ler o banco, e nunca passa por cima do que outra
// pessoa marcou depois. Uma academia descartável por rodada, e uma aula nova por teste.

/** O aviso acima da lista e a linha, enquanto a tela espera o sinal. */
const WAITING =
  "Sem resposta do servidor. Deixe esta tela aberta: o envio recomeça sozinho quando o sinal voltar.";
/** A pergunta na linha do aluno que outra pessoa mudou, com o que está no sistema. */
const changedTo = (label: string) =>
  `Este aluno mudou no sistema enquanto você estava sem sinal. Se a sua marcação é a certa, toque em Tentar de novo. Para ficar com a do sistema, toque em ${label}.`;
const CLOSED =
  "A chamada foi fechada antes, e quem estava sem marcação levou falta. Para trocar, tente de novo.";
/** A tela confere o banco a cada 45 segundos (ROLL_REFRESH_MS). */
const NEXT_READ_MS = 46_000;
/** Um pouco mais que o tempo em que um toque ainda é o de antes de as linhas andarem (ROLL_JUMP_MS). */
const JUMP_MS = 1_100;
/** Quanto a página está rolada. */
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
/** A lista inteira cabe na tela: sem rolagem, o Chromium não disfarça as linhas que andam. */
const TALL = { width: 375, height: 1_800 };
/** O que a tela diz do toque que não contou, porque as linhas andaram com o dedo a caminho. */
const TAP_AGAIN = "A lista andou na hora do toque. Toque de novo.";
/** "Confirmar e fechar" com marcação parada e sem resposta (roll-state.ts: CLOSE_HELD). */
const STILL_OPEN =
  "Sem resposta do servidor: a chamada continua aberta. Confirme de novo quando o sinal voltar.";
/** O erro de um formulário sem resposta (forms.ts). */
const UNANSWERED =
  "Não recebemos a resposta do servidor. Confira a conexão e veja se já foi salvo antes de tentar de novo.";
/** A turma inteira com a mesma marcação. */
const everyone = (status: string) => Object.fromEntries(ROLL_NAMES.map((name) => [name, status]));

test.describe("chamada com o sinal ruim", () => {
  let academy: RollAcademy;
  let opened = 0;
  test.beforeAll(async () => {
    academy = await createRollAcademy(`sinal-${uniqueSuffix()}`);
  });

  /** Uma aula nova de hoje. */
  const newRoll = () => openRollToday(academy, addMinutesHHMM("06:00", 5 * opened++));

  /** Uma aula nova de hoje, com a chamada aberta na tela por quem não é o dono. */
  async function openRoll(page: Page) {
    const roll = await newRoll();
    const network = await rollNetwork(page, roll.path);
    await signIn(page, academy.adminEmail, PASSWORD, { next: roll.path });
    await waitForHydration(markButton(page, "Ana", "Presente"));
    // Ao abrir, a tela pede o relógio da aba por este mesmo caminho: as leituras contam a partir daqui.
    await expect.poll(() => network.reads).toBeGreaterThan(0);
    network.reads = 0;
    return { ...roll, network, recorded: () => recordedMarks(academy, roll.sessionId) };
  }

  /** Para o relógio da página: daqui em diante, ele só anda com runFor. */
  async function freeze(page: Page) {
    // Com o computador ocupado, o relógio passa da folga antes de o pedido chegar, e ele não volta.
    await expect(async () => {
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(now + 100);
    }).toPass();
  }

  /** Toca na marcação com a gravação falhando: a linha volta ao que o banco tem e diz o que ficou parado. */
  async function park(page: Page, name: RollName, label: string) {
    await markButton(page, name, label).click();
    await expect(rollRow(page, name).getByText(`Sem confirmação: ${label}.`)).toBeVisible();
  }
  /** Nada parado na tela: nem o aviso acima da lista, nem numa linha. */
  const nothingParked = (page: Page) =>
    expect(page.getByText(/Sem confirmação:|est(á|ão) sem confirmação/)).toHaveCount(0);
  const isPressed = (page: Page, name: RollName, label: string) =>
    expect(markButton(page, name, label)).toHaveAttribute("aria-pressed", "true");
  /** Onde está, na tela, o meio do botão: é ali que o dedo de quem o mirou vai tocar. */
  const aim = (page: Page, name: RollName, label: string) =>
    markButton(page, name, label).evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
    });
  /** Espera a tela ler o banco mais uma vez, e um instante para o que sairia depois da leitura. */
  async function nextRead(page: Page, network: { reads: number }) {
    const before = network.reads;
    await page.clock.fastForward(NEXT_READ_MS);
    await expect.poll(() => network.reads).toBeGreaterThan(before);
    await page.waitForTimeout(400);
  }

  /** Outra pessoa entra com a própria conta, noutra aba deste aparelho. */
  async function enterElsewhere(context: BrowserContext, email: string) {
    await context.clearCookies();
    const other = await context.newPage();
    await signIn(other, email, PASSWORD);
    await other.close();
  }
  /** Como a aula está no banco. */
  const statusOf = async (sessionId: string) =>
    (await academy.owner.from("class_sessions").select("status").eq("id", sessionId).single()).data
      ?.status;

  /** "Entrar de novo", com a conta de quem fez a chamada: a página volta para ela. */
  async function signInAgain(
    page: Page,
    path: string,
    link = page.getByRole("link", { name: "Entrar de novo" }),
  ) {
    await link.click();
    await page.getByLabel("E-mail").fill(academy.adminEmail);
    await page.getByLabel("Senha").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }

  test("sem internet, 8 alunos marcados: quando ela volta, os 8 são salvos sem ninguém tocar em nada, uma vez cada", async ({
    page,
    context,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 320, height: 640 });
    const { network, recorded } = await openRoll(page);
    await context.setOffline(true);
    for (const name of ROLL_NAMES) await park(page, name, "Presente");
    await expect(page.getByText(`8 marcações estão sem confirmação. ${WAITING}`)).toBeVisible();
    await expect(page.getByText("Restam 8 marcações para salvar.", { exact: true })).toBeVisible();
    // Quem marca os últimos não vê o aviso do alto: a frase está também junto de "Fechar chamada".
    await expect(
      page.getByText(
        "8 marcações esperam o sinal e saem sozinhas quando ele voltar. Deixe esta tela aberta.",
      ),
    ).toBeVisible();
    await expectTapTarget(page.getByRole("button", { name: "Tentar todas" }));
    await expectTapTarget(rollRow(page, "Ana").getByRole("button", { name: "Tentar de novo" }));
    await expectNoHorizontalScroll(page);
    expect(await recorded()).toEqual({});

    network.sent.length = 0;
    await context.setOffline(false);
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible({ timeout: 60_000 });
    await nothingParked(page);
    const sent = network.sent.flat().map((mark) => mark.studentId);
    expect(sent.sort()).toEqual(Object.values(academy.ids).sort());
    expect(await recorded()).toEqual(
      Object.fromEntries(ROLL_NAMES.map((name) => [name, "present"])),
    );
  });

  test("o celular se diz conectado, mas está sem internet: o envio recomeça quando a leitura volta a funcionar", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await nextRead(page, network);
    expect(network.sent).toHaveLength(1);
    await expect(page.getByText(WAITING)).toBeVisible();

    network.set("up");
    await page.clock.fastForward(NEXT_READ_MS);
    await isPressed(page, "Ana", "Presente");
    await nothingParked(page);
    // A mesma marcação, com o mesmo número de ordem: se a primeira tivesse chegado, nada mudaria.
    expect(network.sent).toHaveLength(2);
    expect(network.sent[1]).toEqual(network.sent[0]);
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });

  test("requisição presa: cortada em 20 segundos; a tela lê o banco na hora e manda a presa e a que esperava atrás dela", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, path } = await openRoll(page);
    network.set("stuck", "up");
    await markButton(page, "Ana", "Falta").click();
    await expect.poll(() => network.sent.length).toBe(1);
    network.set("up");
    // A segunda espera a primeira terminar, e a tela não lê o banco enquanto isso.
    await markButton(page, "Bia", "Presente").click();
    await expect(rollRow(page, "Bia").getByText("Salvando…")).toBeVisible();
    const cut = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/marks"));
    await page.clock.fastForward(19_000);
    await expect(rollRow(page, "Ana").getByText("Salvando…")).toBeVisible();
    expect(network.reads).toBe(0);
    await page.clock.fastForward(1_500);
    await cut;
    await expect.poll(recorded).toEqual({ Ana: "absent", Bia: "present" });
    await isPressed(page, "Ana", "Falta");
    await nothingParked(page);
    // Nenhuma saiu às cegas: cada uma depois de uma leitura, sem esperar a de 45 em 45 segundos.
    expect(network.reads).toBe(2);
    expect(network.sent.map((marks) => marks.length)).toEqual([1, 1, 1]);

    // A pessoa troca, e só então a presa chega ao servidor: o banco a ignora.
    await markButton(page, "Ana", "Presente").click();
    await expect(rollRow(page, "Ana").getByText("Salvo", { exact: true })).toBeVisible();
    const late = await page.request.post(`${path}/marks`, {
      headers: { origin: new URL(page.url()).origin },
      data: network.bodies[0],
    });
    expect(await late.json()).toMatchObject({ ok: true, saved: 0 });
    expect(await recorded()).toEqual({ Ana: "present", Bia: "present" });
  });

  test("com toques seguidos na lista, o envio sozinho espera 3 segundos de pausa", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    // Os 3 segundos contam do toque na Ana.
    await freeze(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    network.set("up");
    // O sinal volta no meio dos toques: a tela nem lê, para as linhas não subirem debaixo do dedo.
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.clock.runFor(1_500);
    await markButton(page, "Bia", "Presente").click();
    await expect.poll(recorded).toEqual({ Bia: "present" });
    await page.clock.runFor(2_900);
    await page.waitForTimeout(400);
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
    expect(network.reads).toBe(0);
    expect(network.sent).toHaveLength(2);

    await page.clock.runFor(200);
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "present" });
    expect(network.sent).toHaveLength(3);
  });

  test("dois aparelhos: a marcação que ficou sem sinal não passa por cima da que a outra pessoa fez; a tela pergunta, e um toque troca", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.clock.install();
    const { network, recorded, path } = await openRoll(page);
    // Caio já tem Presente salvo por esta tela: a correção é da própria pessoa.
    await markButton(page, "Caio", "Presente").click();
    await expect(rollRow(page, "Caio").getByText("Salvo", { exact: true })).toBeVisible();
    network.set("down");
    await park(page, "Ana", "Falta");
    await park(page, "Bia", "Falta");
    await park(page, "Caio", "Falta");

    const context = await otherSession(browser, testInfo);
    try {
      const other = await context.newPage();
      await signIn(other, academy.ownerEmail, PASSWORD, { next: path });
      await waitForHydration(markButton(other, "Ana", "Presente"));
      await markButton(other, "Ana", "Presente").click();
      await expect(rollRow(other, "Ana").getByText("Salvo", { exact: true })).toBeVisible();

      network.set("up");
      network.sent.length = 0;
      await page.clock.fastForward(NEXT_READ_MS);
      await expect(rollRow(page, "Ana")).toContainText(
        `Sem confirmação: Falta. ${changedTo("Presente")}`,
      );
      await isPressed(page, "Ana", "Presente");
      // As que ninguém mudou saíram num envio só, sem a da Ana.
      await expect.poll(recorded).toEqual({ Ana: "present", Bia: "absent", Caio: "absent" });
      expect(network.sent.map((marks) => marks.map((mark) => mark.studentId))).toEqual([
        [academy.ids.Bia, academy.ids.Caio],
      ]);
      await expect(
        page.getByText(
          "1 marcação está sem confirmação. 1 aluno mudou no sistema: confira na lista.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Tentar todas" })).toHaveCount(0);
      // Nenhuma leitura seguinte a solta.
      await nextRead(page, network);
      expect(network.sent).toHaveLength(1);
      // Ao fechar, a confirmação manda conferir a Ana, e não tocar em Tentar de novo.
      await page.getByRole("button", { name: "Fechar chamada" }).click();
      await expect(
        page
          .locator("form")
          .getByText(
            "1 marcação está sem confirmação. 1 aluno mudou no sistema: confira na lista.",
          ),
      ).toBeVisible();
      await page.getByRole("button", { name: "Voltar", exact: true }).click();

      // Ela lê a pergunta antes de responder.
      await page.waitForTimeout(JUMP_MS);
      await rollRow(page, "Ana").getByRole("button", { name: "Tentar de novo" }).click();
      await isPressed(page, "Ana", "Falta");
      await nothingParked(page);
      await expect.poll(recorded).toMatchObject({ Ana: "absent" });
      // O outro aparelho vê a troca.
      await other.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await isPressed(other, "Ana", "Falta");
    } finally {
      await context.close();
    }
  });

  test("Tentar de novo na linha lê o banco antes: se outra pessoa marcou o aluno, pergunta; tocar na marcação dela fica com ela", async ({
    page,
  }) => {
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Falta");
    // A Falta da Bia chega ao servidor, e só a resposta se perde.
    network.set("lost", "down");
    await park(page, "Bia", "Falta");
    for (const name of ["Ana", "Bia"] as const)
      await markElsewhere(academy, sessionId, name, "present");

    // O sinal volta, e a pessoa toca logo, antes de a tela ler o banco sozinha.
    network.set("up");
    network.sent.length = 0;
    for (const name of ["Ana", "Bia"] as const) {
      await rollRow(page, name).getByRole("button", { name: "Tentar de novo" }).click();
      await expect(rollRow(page, name)).toContainText(
        `Sem confirmação: Falta. ${changedTo("Presente")}`,
      );
      await isPressed(page, name, "Presente");
    }
    // Antes: a Falta da Ana apagava o Presente, e a linha da Bia dizia "Salvo" com a Falta que o banco
    // tinha ignorado.
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({ Ana: "present", Bia: "present" });

    // Lidas as perguntas, ela responde: fica com a do sistema na Bia, e troca a da Ana.
    await page.waitForTimeout(1_000);
    await markButton(page, "Bia", "Presente").click();
    await expect(rollRow(page, "Bia").getByText("Sem confirmação:")).toHaveCount(0);
    await rollRow(page, "Ana").getByRole("button", { name: "Tentar de novo" }).click();
    await isPressed(page, "Ana", "Falta");
    await nothingParked(page);
    await expect.poll(recorded).toEqual({ Ana: "absent", Bia: "present" });
  });

  test("a pessoa volta a marcar no meio da leitura: as perguntas dos alunos que mudaram esperam ela parar, para não empurrar as linhas", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, sessionId } = await openRoll(page);
    network.set("down");
    for (const name of ["Ana", "Bia"] as const) {
      await park(page, name, "Falta");
      await markElsewhere(academy, sessionId, name, "present");
    }
    await freeze(page);
    const before = await aim(page, "Davi", "Falta");
    network.set("up", "held");
    await page.clock.runFor(NEXT_READ_MS);
    await expect.poll(() => network.reads).toBe(1);
    // Um toque na lista com a leitura no ar.
    await page.clock.runFor(100);
    await rollRow(page, "Davi").getByText("Davi Sinal (fictício)").click();
    network.set("up");
    network.release("up");
    await page.waitForTimeout(500);
    // Antes: as linhas da Ana e da Bia cresciam aqui, e a Falta do Davi descia debaixo do dedo.
    expect(await aim(page, "Davi", "Falta")).toEqual(before);
    await page.clock.runFor(3_000);
    for (const name of ["Ana", "Bia"] as const)
      await expect(rollRow(page, name)).toContainText(changedTo("Presente"));
    expect((await aim(page, "Davi", "Falta")).y).toBeGreaterThan(before.y);
  });

  test("com a leitura lenta, Tentar todas não puxa a página nem troca o aluno debaixo do dedo", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 375, height: 640 });
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    network.set("up", "held");
    await page.getByRole("button", { name: "Tentar todas" }).click();
    await freeze(page);
    // Com pressa, ela toca de novo no botão que ainda lê: isso não adia nada.
    await page.getByRole("button", { name: "Tentar todas" }).click();
    // Depois, desce a lista e mira a Falta do Hugo, o último.
    await markButton(page, "Hugo", "Falta").evaluate((button) =>
      button.scrollIntoView({ block: "center" }),
    );
    await page.waitForTimeout(300);
    const before = { ...(await aim(page, "Hugo", "Falta")), scroll: await scrolled(page) };
    expect(before.scroll).toBeGreaterThan(200);

    network.release("up");
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "present" });
    await expect(rollRow(page, "Ana").getByText("Salvo", { exact: true })).toHaveCount(1);
    // Antes: o foco ia para a Ana, a página pulava para o alto, e o toque marcava outro aluno.
    expect({ ...(await aim(page, "Hugo", "Falta")), scroll: await scrolled(page) }).toEqual(before);
    await page.mouse.click(before.x, before.y);
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "present", Hugo: "absent" });
  });

  test("o envio sozinho que cai não mexe na lista, e o que é salvo só a encolhe depois de 3 segundos sem toque", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, recorded } = await openRoll(page);
    network.set("down");
    for (const name of ["Ana", "Bia", "Caio"] as const) await park(page, name, "Presente");
    await freeze(page);
    const before = await aim(page, "Davi", "Falta");
    const summary = page.getByText(`3 marcações estão sem confirmação. ${WAITING}`);
    /** A tela lê, e o que estava parado sai sozinho e fica no ar. */
    const sendAlone = async () => {
      network.set("held", "up");
      const sent = network.sent.length;
      await page.clock.runFor(NEXT_READ_MS);
      await expect.poll(() => network.sent.length).toBe(sent + 1);
      await expect(rollRow(page, "Caio").getByText("Salvando…")).toBeVisible();
    };

    await sendAlone();
    // Antes: os avisos sumiam aqui (a Falta do Davi subia) e voltavam todos quando o envio caía.
    expect(await aim(page, "Davi", "Falta")).toEqual(before);
    await expect(summary).toBeVisible();
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
    network.release("down");
    await expect(rollRow(page, "Caio").getByText("Salvando…")).toHaveCount(0);
    await expect(summary).toBeVisible();
    expect(await aim(page, "Davi", "Falta")).toEqual(before);

    // Agora ele passa, com a pessoa marcando: os avisos somem da vista, e o lugar deles fica.
    await sendAlone();
    await markButton(page, "Davi", "Falta").click();
    network.set("up");
    network.release("up");
    await expect
      .poll(recorded)
      .toEqual({ Ana: "present", Bia: "present", Caio: "present", Davi: "absent" });
    await expect(summary).toBeHidden();
    await page.clock.runFor(2_900);
    expect(await aim(page, "Davi", "Falta")).toEqual(before);
    await page.clock.runFor(200);
    await nothingParked(page);
    await expect.poll(async () => (await aim(page, "Davi", "Falta")).y).toBeLessThan(before.y);
  });

  /** Onde está cada botão Falta. */
  const spots = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('button[id^="roll-absent-"]')].map((button) => {
        const { top, bottom } = button.getBoundingClientRect();
        return { id: button.id, top, bottom };
      }),
    );
  /** Um ponto à vista que era da Falta de um aluno e agora é da de outro, que ainda não tem falta. */
  const strayed = (page: Page, before: Awaited<ReturnType<typeof spots>>) =>
    page.evaluate((all) => {
      const free = 'button[id^="roll-absent-"][aria-pressed="false"]';
      for (const button of document.querySelectorAll(free)) {
        const now = button.getBoundingClientRect();
        for (const old of all) {
          const top = Math.max(now.top, old.top);
          const bottom = Math.min(now.bottom, old.bottom);
          if (old.id === button.id || bottom - top < 6) continue;
          const point = {
            x: Math.round(now.left + now.width / 2),
            y: Math.round((top + bottom) / 2),
          };
          const hit = document.elementFromPoint(point.x, point.y);
          if (hit && button.contains(hit)) return point;
        }
      }
      return null;
    }, before);

  test("Marcar todos presentes cai segundos depois: a lista não anda debaixo do dedo; quando ela anda, o toque que já vinha não conta", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 375, height: 700 });
    const { network, recorded } = await openRoll(page);
    network.set("held", "up");
    await page.getByRole("button", { name: "Marcar todos presentes" }).click();
    await expect.poll(() => network.sent.length).toBe(1);
    await freeze(page);
    // Ela desce a lista e mira a Falta da Elis, com a gravação ainda no ar.
    await markButton(page, "Elis", "Falta").evaluate((button) =>
      button.scrollIntoView({ block: "center" }),
    );
    await page.waitForTimeout(300);
    await page.clock.runFor(6_000);
    const before = await aim(page, "Elis", "Falta");
    network.release("down");
    await expect(markButton(page, "Elis", "Presente")).toHaveAttribute("aria-pressed", "false");
    // Antes: cada linha ganhava o aviso aqui, e a Falta caía no aluno de cima.
    expect(await aim(page, "Elis", "Falta")).toEqual(before);
    await expect(rollRow(page, "Elis").getByText("Conferir", { exact: true })).toBeVisible();
    network.set("up", "down");
    await page.mouse.click(before.x, before.y);
    await expect.poll(recorded).toEqual({ Elis: "absent" });

    // Com a lista parada por 3 segundos, os avisos abrem, e as linhas andam uma vez.
    await page.clock.runFor(2_900);
    await nothingParked(page);
    const points = await spots(page);
    await page.clock.runFor(200);
    await expect(page.getByText(`7 marcações estão sem confirmação. ${WAITING}`)).toHaveCount(1);
    const stray = await strayed(page, points);
    expect(stray, "nenhuma Falta foi parar no lugar da de outro aluno").not.toBeNull();
    const moved = await spots(page);
    await page.mouse.click(stray!.x, stray!.y);
    // Ele não conta, e não some calado. O aviso flutua, longe do dedo: a lista não anda outra vez.
    await expect(page.getByText(TAP_AGAIN)).toBeVisible();
    expect(await spots(page)).toEqual(moved);
    const notice = (await page.getByText(TAP_AGAIN).boundingBox())!;
    expect(notice.y < 350, "o aviso ficou na metade da tela em que o dedo está").toBe(
      stray!.y > 350,
    );
    expect(await recorded()).toEqual({ Elis: "absent" });

    // Um instante depois, o toque é de quem viu a lista nova.
    await page.clock.runFor(JUMP_MS);
    await markButton(page, "Hugo", "Falta").click();
    await expect(page.getByText(TAP_AGAIN)).toHaveCount(0);
    await expect.poll(recorded).toEqual({ Elis: "absent", Hugo: "absent" });
    // Com a resposta ainda a caminho, o relógio adiantado a cortaria como presa.
    await expect(rollRow(page, "Hugo").getByText("Salvo", { exact: true })).toBeVisible();
    network.set("up");
    await page.clock.resume();
    await page.clock.fastForward(NEXT_READ_MS);
    await expect.poll(recorded).toEqual({ ...everyone("present"), Elis: "absent", Hugo: "absent" });
  });

  test("no alto da lista, o aviso que abre empurra Marcar restantes para debaixo do dedo que ia na Falta: ninguém é marcado", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, recorded } = await openRoll(page);
    network.set("held", "down");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await freeze(page);
    await page.clock.runFor(3_000);
    network.release("down");
    await expect(rollRow(page, "Ana").getByText("Conferir", { exact: true })).toBeVisible();
    await page.clock.runFor(2_900);
    // Ela viu que errou, e vai em Falta: a parte de cima do botão.
    const rest = page.getByRole("button", { name: "Marcar restantes como presentes" });
    const old = (await markButton(page, "Ana", "Falta").boundingBox())!;
    await page.clock.runFor(200);
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
    const now = (await rest.boundingBox())!;
    const point = { x: old.x + old.width / 2, y: (old.y + now.y + now.height) / 2 };
    expect(point.y, "Marcar restantes não chegou ao lugar da Falta").toBeGreaterThan(old.y);
    network.set("up", "down");
    // No meio do lugar da Falta não há mais botão: o toque cai no vazio, e a tela diz que ele não contou.
    await page.mouse.click(point.x, old.y + old.height / 2);
    await expect(page.getByText(TAP_AGAIN)).toBeVisible();
    // Um toque que não ia para botão nenhum, na margem da linha, é só um toque na tela.
    const row = (await rollRow(page, "Ana").boundingBox())!;
    await page.mouse.click(row.x + 4, row.y + row.height / 2);
    await expect(page.getByText(TAP_AGAIN)).toHaveCount(0);
    // O dedo desce antes de completar 1 segundo, e sobe depois.
    await page.clock.runFor(700);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.clock.runFor(400);
    await page.mouse.up();
    await expect(page.getByText(TAP_AGAIN)).toBeVisible();
    await expect(rest).toBeVisible();
    await page.clock.runFor(4_900);
    await expect(page.getByText(TAP_AGAIN)).toBeVisible();
    await page.clock.runFor(200);
    await expect(page.getByText(TAP_AGAIN)).toHaveCount(0);
    // Antes: a turma inteira virava Presente.
    expect(await recorded()).toEqual({});
    await markButton(page, "Ana", "Falta").click();
    await expect.poll(recorded).toEqual({ Ana: "absent" });
  });

  test("a página recarrega com marcações paradas, e o envio delas cai: a lista não anda debaixo do dedo", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, recorded } = await openRoll(page);
    network.set("down");
    for (const name of ["Ana", "Bia", "Caio"] as const) await park(page, name, "Presente");
    network.set("held", "up");
    network.sent.length = 0;
    page.on("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await expect.poll(() => network.sent.length).toBe(1);
    await freeze(page);
    await page.clock.runFor(4_000);
    const before = await aim(page, "Bia", "Falta");
    network.release("down");
    await expect(rollRow(page, "Bia").getByText("Salvando…")).toHaveCount(0);
    // Antes: os três avisos e o de cima da lista entravam aqui, e a Falta ia para a Ana.
    expect(await aim(page, "Bia", "Falta")).toEqual(before);
    network.set("up", "down");
    await page.mouse.click(before.x, before.y);
    await expect.poll(recorded).toEqual({ Bia: "absent" });
  });

  test("o aviso de outra chamada, em cima da lista, também espera ela parar para mudar de tamanho", async ({
    page,
  }) => {
    await page.clock.install();
    const { network } = await openRoll(page);
    const second = await newRoll();
    network.set("held");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await page.locator(`a[href$="${second.sessionId}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${second.path}$`));
    await expect(markButton(page, "Ana", "Falta")).toBeVisible();
    await expect(page.getByText("ainda está sendo salva.")).toBeVisible();
    await freeze(page);
    await page.clock.runFor(5_000);
    const before = await aim(page, "Ana", "Falta");
    network.release("down");
    await page.waitForTimeout(400);
    // Antes: o aviso crescia aqui, e a lista descia uns 100 px.
    expect(await aim(page, "Ana", "Falta")).toEqual(before);
    await page.clock.runFor(3_100);
    await expect(
      page.getByRole("alert").filter({ hasText: "está sem confirmação." }),
    ).toBeVisible();
    expect((await aim(page, "Ana", "Falta")).y).toBeGreaterThan(before.y);
  });

  /** A página abre, e o JavaScript só chega com `arrive`: a lista já está à vista, e ainda não responde. */
  async function holdScripts(page: Page) {
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      await arrived;
      await route.continue().catch(() => {});
    });
    return { arrive: () => arrive() };
  }

  test("recarregar com o JavaScript demorando: o aviso das marcações de outra chamada espera a lista à vista parar, e o toque que já vinha não conta", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network } = await openRoll(page);
    const second = await newRoll();
    network.set("down");
    await park(page, "Ana", "Presente");
    page.on("dialog", (dialog) => void dialog.accept());
    const scripts = await holdScripts(page);
    await page.goto(second.path, { waitUntil: "commit" });
    await expect(markButton(page, "Ana", "Falta")).toBeVisible();
    const before = await spots(page);
    await freeze(page);
    scripts.arrive();
    await waitForHydration(markButton(page, "Ana", "Falta"));
    // Antes: o aviso entrava aqui, em cima da lista que a pessoa já via, e ela descia 170 px.
    await page.clock.runFor(2_900);
    expect(await spots(page)).toEqual(before);
    await page.clock.runFor(200);
    await expect(
      page.getByRole("alert").filter({ hasText: "Voltar para a chamada" }),
    ).toBeVisible();
    const stray = await strayed(page, before);
    expect(stray, "nenhuma Falta foi parar no lugar da de outro aluno").not.toBeNull();
    await page.mouse.click(stray!.x, stray!.y);
    await page.waitForTimeout(300);
    expect(await recordedMarks(academy, second.sessionId)).toEqual({});
  });

  test("recarregar com a marcação de uma aluna que inativaram: o aviso dela empurra a lista, e o toque que já vinha não conta", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Gina", "Presente");
    await setStudentStatus(academy, "Gina", "inactive");
    try {
      network.set("up");
      page.on("dialog", (dialog) => void dialog.accept());
      const scripts = await holdScripts(page);
      await page.reload({ waitUntil: "commit" });
      await expect(markButton(page, "Bia", "Falta")).toBeVisible();
      const points = await spots(page);
      await freeze(page);
      scripts.arrive();
      await expect(
        page.getByText("Um aluno saiu da lista no sistema. A sua marcação (Presente) não entrou."),
      ).toBeVisible();
      const stray = await strayed(page, points);
      expect(stray, "nenhuma Falta foi parar no lugar da de outro aluno").not.toBeNull();
      await page.mouse.click(stray!.x, stray!.y);
      // Nem dispensa o aviso antes de alguém o ler.
      const read = page.getByRole("button", { name: "Entendi" });
      await read.click();
      await page.waitForTimeout(300);
      expect(await recorded()).toEqual({});
      await expect(read).toBeVisible();
      await page.clock.runFor(JUMP_MS);
      await read.click();
      await expect(read).toHaveCount(0);
      await markButton(page, "Bia", "Falta").click();
      await expect.poll(recorded).toEqual({ Bia: "absent" });
    } finally {
      await setStudentStatus(academy, "Gina", "active");
    }
  });

  test("matriculam uma aluna no meio dos toques: a marcação de outra pessoa aparece já, e a linha nova, quando a lista para", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { recorded, sessionId } = await openRoll(page);
    const id = await enrollStudent(academy, "Aline");
    try {
      await markElsewhere(academy, sessionId, "Bia", "absent");
      await freeze(page);
      const before = await aim(page, "Caio", "Falta");
      await page.clock.runFor(NEXT_READ_MS);
      await isPressed(page, "Bia", "Falta");
      // Antes: a linha da Aline entrava aqui, e a Falta do Caio caía na Bia.
      expect(await aim(page, "Caio", "Falta")).toEqual(before);
      await page.mouse.click(before.x, before.y);
      await expect.poll(recorded).toEqual({ Bia: "absent", Caio: "absent" });
      const aline = page.getByText("Aline Sinal (fictício)");
      await page.clock.runFor(2_900);
      await expect(aline).toHaveCount(0);
      const last = await aim(page, "Hugo", "Falta");
      await page.clock.runFor(200);
      await expect(aline).toBeVisible();
      expect((await aim(page, "Caio", "Falta")).y).toBeGreaterThan(before.y);
      // O dedo que ia na Falta do Hugo cairia na da Gina.
      await page.mouse.click(last.x, last.y);
      await expect(page.getByText(TAP_AGAIN)).toBeVisible();
      expect(await recorded()).toEqual({ Bia: "absent", Caio: "absent" });
    } finally {
      await archiveStudent(academy, id);
    }
  });

  test("a página se atualiza com uma aluna nova: a linha dela também espera a lista parar", async ({
    page,
  }) => {
    await page.clock.install();
    const { sessionId } = await openRoll(page);
    const id = await enrollStudent(academy, "Aline");
    try {
      const closed = await academy.owner.rpc("close_session", { p_session_id: sessionId });
      expect(closed.error).toBeNull();
      await freeze(page);
      await page.clock.runFor(NEXT_READ_MS);
      await expect(page.getByText("Fechada", { exact: true })).toBeVisible();
      const aline = page.getByText("Aline Sinal (fictício)");
      await expect(aline).toHaveCount(0);
      await page.clock.runFor(3_100);
      await expect(aline).toBeVisible();
    } finally {
      await archiveStudent(academy, id);
    }
  });

  test("Fechar chamada com uma aluna nova ainda esperando a lista parar: ela entra na hora, e a confirmação conta com ela", async ({
    page,
  }) => {
    await page.clock.install();
    const { network } = await openRoll(page);
    const id = await enrollStudent(academy, "Aline");
    try {
      await freeze(page);
      await page.clock.runFor(NEXT_READ_MS);
      await expect.poll(() => network.reads).toBe(1);
      await page.waitForTimeout(400);
      const aline = page.getByText("Aline Sinal (fictício)");
      await expect(aline).toHaveCount(0);
      await page.getByRole("button", { name: "Fechar chamada" }).click();
      // Senão, ela levaria falta sem ninguém ter visto o nome dela na lista.
      await expect(page.getByText("Sem marcação agora: 9 alunos.")).toBeVisible();
      await expect(aline).toBeVisible();
    } finally {
      await archiveStudent(academy, id);
    }
  });

  test("inativam uma aluna com a marcação dela parada: a tela diz que ela não entrou, até a pessoa dispensar", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Gina", "Presente");
    await setStudentStatus(academy, "Gina", "inactive");
    try {
      network.set("up");
      await page.clock.fastForward(NEXT_READ_MS);
      const lost = page.getByText(
        "Gina Sinal (fictício) saiu da lista no sistema. A sua marcação (Presente) não entrou.",
      );
      // Antes: a linha sumia com a marcação, e o leitor de tela ouvia só "Marcação salva.".
      await expect(lost).toBeVisible();
      await expect(rollRow(page, "Gina")).toHaveCount(0);
      expect(await recorded()).toEqual({ Ana: "present" });
      const read = page.getByRole("button", { name: "Entendi" });
      await expectTapTarget(read);
      // O aviso acabou de entrar: antes de um instante, o toque ainda seria o que vinha a caminho.
      await page.waitForTimeout(JUMP_MS);
      await read.click();
      await expect(lost).toHaveCount(0);
    } finally {
      await setStudentStatus(academy, "Gina", "active");
    }
  });

  test("a marcação que esperava atrás de uma presa nunca saiu: ela não passa por cima da que outra pessoa fez nesse tempo", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("stuck");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await markButton(page, "Bia", "Falta").click();
    await markButton(page, "Caio", "Presente").click();
    await markElsewhere(academy, sessionId, "Bia", "present");
    network.set("up");
    await page.clock.fastForward(20_500);
    // Antes: a Falta saía direto no corte da primeira, apagava o Presente, e a linha dizia "Salvo".
    await expect(rollRow(page, "Bia")).toContainText(
      `Sem confirmação: Falta. ${changedTo("Presente")}`,
    );
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "present", Caio: "present" });
    expect(network.sent.slice(1).flat()).not.toContainEqual(
      expect.objectContaining({ studentId: academy.ids.Bia }),
    );
  });

  test("nem muda sozinha a chamada que outra pessoa fechou nesse tempo", async ({ page }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("stuck");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await markButton(page, "Bia", "Presente").click();
    const closed = await academy.owner.rpc("close_session", { p_session_id: sessionId });
    expect(closed.error).toBeNull();
    network.set("up");
    await page.clock.fastForward(20_500);
    await expect(page.getByText(`2 marcações estão sem confirmação. ${CLOSED}`)).toBeVisible();
    // Antes: a Bia virava Presente na chamada fechada.
    expect(network.sent).toHaveLength(1);
    expect(await recorded()).toEqual(everyone("absent"));
  });

  test("internet lenta, com toques seguidos: as que esperaram na fila são salvas logo depois, sem aviso e sem esperar a próxima leitura", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("held", "up");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await markButton(page, "Bia", "Falta").click();
    await markButton(page, "Caio", "Presente").click();
    await page.clock.fastForward(4_000);
    await markButton(page, "Davi", "Presente").click();
    network.set("up");
    network.release("up");
    // Antes: elas esperavam até 45 segundos, com "Sem resposta do servidor" na tela.
    await expect
      .poll(recorded)
      .toEqual({ Ana: "present", Bia: "absent", Caio: "present", Davi: "present" });
    await nothingParked(page);
    expect(network.reads).toBe(1);
  });

  test("saiu da chamada com a internet lenta: as que esperavam na fila chegam de lá mesmo", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("held", "up");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await markButton(page, "Bia", "Falta").click();
    await page.clock.fastForward(4_000);
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await expect(page).toHaveURL(/\/attendance$/);
    network.set("up");
    network.release("up");
    // Antes: a da Bia ficava no celular até alguém voltar à chamada.
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "absent" });
    await nothingParked(page);
  });

  test("a pergunta abre com o dedo a caminho: o toque não responde por ela, e a marcação da outra pessoa fica", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("held", "up");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await markButton(page, "Bia", "Falta").click();
    await markElsewhere(academy, sessionId, "Bia", "present");
    await freeze(page);
    await page.clock.runFor(2_500);
    network.set("up");
    network.release("up");
    const ask = rollRow(page, "Bia").getByRole("button", { name: "Tentar de novo" });
    // A pergunta abre com a lista parada; o toque vem logo em seguida, no relógio da página.
    await expect(async () => {
      await page.clock.runFor(200);
      await expect(ask).toBeVisible({ timeout: 100 });
    }).toPass({ intervals: [20], timeout: 30_000 });
    await expect(rollRow(page, "Bia")).toContainText(changedTo("Presente"));
    await ask.click();
    await expect(page.getByText(TAP_AGAIN)).toBeVisible();
    // Antes: a Falta velha apagava o Presente aqui, e a linha dizia "Salvo".
    await page.waitForTimeout(400);
    expect(await recorded()).toEqual({ Ana: "present", Bia: "present" });
    await page.clock.runFor(JUMP_MS);
    await ask.click();
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "absent" });
  });

  test("teclado e leitor de tela não erram de linha: logo depois de um aviso abrir, o Enter vale", async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize(TALL);
    const { network, recorded } = await openRoll(page);
    network.set("held", "down");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await markButton(page, "Davi", "Falta").focus();
    await freeze(page);
    await page.clock.runFor(3_000);
    network.release("down");
    await expect(rollRow(page, "Ana").getByText("Conferir", { exact: true })).toBeVisible();
    await page.clock.runFor(3_100);
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
    network.set("up", "down");
    await page.keyboard.press("Enter");
    await expect.poll(recorded).toEqual({ Davi: "absent" });
    await expect(page.getByText(TAP_AGAIN)).toHaveCount(0);
  });

  test("Marcar todos presentes marca já, e quem outra pessoa acabou de marcar fica como está; sem resposta, nada sai às cegas", async ({
    page,
  }) => {
    await page.clock.install();
    const first = await openRoll(page);
    await markElsewhere(academy, first.sessionId, "Bia", "excused");
    await markElsewhere(academy, first.sessionId, "Caio", "absent");
    const all = page.getByRole("button", { name: "Marcar todos presentes" });
    await all.click();
    // Antes: os dois viravam Presente, e ninguém ficava sabendo.
    await expect
      .poll(first.recorded)
      .toEqual({ ...everyone("present"), Bia: "excused", Caio: "absent" });
    await isPressed(page, "Bia", "Justificada");
    await expect(page.getByText("Todos da lista têm marcação.")).toBeVisible();

    const second = await newRoll();
    const network = await rollNetwork(page, second.path);
    await page.goto(second.path);
    await waitForHydration(all);
    network.set("up", "stuck");
    await freeze(page);
    await all.click();
    await isPressed(page, "Hugo", "Presente");
    await expect(rollRow(page, "Hugo").getByText("Salvando…")).toBeVisible();
    await expect(all).toHaveCount(0);
    // Aos 10 segundos, a leitura é cortada, e as marcações esperam o sinal como as outras.
    await page.clock.runFor(10_100);
    await expect(rollRow(page, "Hugo").getByText("Salvando…")).toHaveCount(0);
    await page.clock.runFor(3_100);
    await expect(page.getByText(`8 marcações estão sem confirmação. ${WAITING}`)).toBeVisible();
    // Antes: aos 3 segundos, elas saíam sem leitura, por cima do que outra pessoa tivesse marcado.
    expect(network.sent).toEqual([]);
    network.set("up");
    await page.clock.resume();
    await page.clock.fastForward(NEXT_READ_MS);
    await expect.poll(() => recordedMarks(academy, second.sessionId)).toEqual(everyone("present"));
  });

  test("Marcar todos presentes com a leitura perdida, ou a página recarregada logo depois: quem já estava marcado fica como está, sem pergunta", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    const all = page.getByRole("button", { name: "Marcar todos presentes" });
    const asked = page.getByText("Este aluno mudou no sistema");
    const expected = { ...everyone("present"), Bia: "excused", Caio: "absent" };
    await markElsewhere(academy, sessionId, "Bia", "excused");
    await markElsewhere(academy, sessionId, "Caio", "absent");
    network.set("up", "stuck");
    await freeze(page);
    await all.click();
    await page.clock.runFor(10_100);
    await page.clock.runFor(3_100);
    await expect(page.getByText(`8 marcações estão sem confirmação. ${WAITING}`)).toBeVisible();
    network.set("up");
    await page.clock.resume();
    await page.clock.fastForward(NEXT_READ_MS);
    await expect.poll(recorded).toEqual(expected);
    // Antes: a Bia e o Caio viravam pergunta, e a frase falava em falta de sinal.
    await nothingParked(page);
    await expect(asked).toHaveCount(0);
    await isPressed(page, "Bia", "Justificada");
    await isPressed(page, "Caio", "Falta");

    const second = await newRoll();
    const again = await rollNetwork(page, second.path);
    await page.goto(second.path);
    await waitForHydration(all);
    await markElsewhere(academy, second.sessionId, "Bia", "excused");
    await markElsewhere(academy, second.sessionId, "Caio", "absent");
    again.set("up", "stuck");
    await all.click();
    await isPressed(page, "Hugo", "Presente");
    page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
    again.set("up");
    await page.reload();
    await expect.poll(() => recordedMarks(academy, second.sessionId)).toEqual(expected);
    await nothingParked(page);
    await expect(asked).toHaveCount(0);
    await isPressed(page, "Bia", "Justificada");
  });

  test("Marcar todos presentes numa chamada que outra pessoa acabou de fechar: nada muda sozinho, e um toque troca as faltas", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    const closed = await academy.owner.rpc("close_session", { p_session_id: sessionId });
    expect(closed.error).toBeNull();
    await page.getByRole("button", { name: "Marcar todos presentes" }).click();
    await expect(page.getByText(`8 marcações estão sem confirmação. ${CLOSED}`)).toBeVisible({
      timeout: 15_000,
    });
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual(everyone("absent"));
    await page.getByRole("button", { name: "Tentar todas" }).click();
    await expect.poll(recorded).toEqual(everyone("present"));
    await nothingParked(page);
  });

  test("a sessão acabou antes de Marcar todos presentes ou de Fechar chamada: a tela diz, e leva para entrar de novo", async ({
    page,
    context,
  }) => {
    const { recorded, path, sessionId } = await openRoll(page);
    await context.clearCookies();
    await page.getByRole("button", { name: "Marcar todos presentes" }).click();
    // Antes: o botão girava e voltava, sem marcar ninguém e sem dizer por quê.
    await expect(page.getByText(/^8 marcações não foram salvas\. Sua sessão/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Entrar de novo" })).toBeVisible();
    expect(await recorded()).toEqual({});
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    const closing = page.locator("form").filter({ has: confirm });
    await expect(
      closing.getByText("Para salvá-las, toque em Entrar de novo, acima da lista."),
    ).toBeVisible();
    await confirm.click();
    await expect(
      closing.getByText(
        "8 marcações não foram salvas. Sua sessão expirou: a chamada continua aberta. Toque em Entrar de novo.",
      ),
    ).toBeFocused();
    expect(await statusOf(sessionId)).toBe("open");
    await closing.getByRole("link", { name: "Entrar de novo" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/login");
    expect(new URL(page.url()).searchParams.get("next")).toBe(path);
  });

  test("Marcar todos presentes e Fechar chamada em seguida, com a internet lenta: a confirmação espera as marcações", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("up", "held");
    await page.getByRole("button", { name: "Marcar todos presentes" }).click();
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    // Antes: "Sem marcação agora: 8 alunos.", com o botão ligado, e a turma inteira levava falta.
    await expect(page.getByText("Todos os alunos da lista já têm marcação.")).toBeVisible();
    await expect(
      page.getByText("Salvando as últimas marcações. Já dá para fechar quando terminar."),
    ).toBeVisible();
    await expect(confirm).toBeDisabled();
    network.set("up");
    network.release("up");
    await confirm.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    expect(await recorded()).toEqual(everyone("present"));
  });

  test("sem sinal nenhum, Confirmar e fechar diz que a chamada continua aberta; na volta dele, salva antes de fechar", async ({
    page,
    context,
  }) => {
    const { recorded } = await openRoll(page);
    await context.setOffline(true);
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    const held = page.getByText(`2 marcações estão sem confirmação. ${STILL_OPEN}`);
    // Antes: o toque não fazia nada na tela, e o seguinte fechava sem as duas.
    await confirm.click();
    await expect(held).toBeFocused();
    await confirm.click();
    await expect(held).toBeVisible();
    await context.setOffline(false);
    await confirm.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Chamada fechada. 6 faltas registradas" }),
    ).toBeVisible();
    expect(await recorded()).toEqual({ ...everyone("absent"), Ana: "present", Bia: "present" });
  });

  test("o mestre marcou um aluno enquanto a confirmação esperava o sinal: ela diz que ele mudou antes de fechar sem a marcação", async ({
    page,
    context,
  }) => {
    const { recorded, sessionId } = await openRoll(page);
    await context.setOffline(true);
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    await confirm.click();
    await expect(page.getByText(`2 marcações estão sem confirmação. ${STILL_OPEN}`)).toBeFocused();
    const { error } = await academy.owner.rpc("record_attendance", {
      p_session_id: sessionId,
      p_entries: [{ student_id: academy.ids.Ana, status: "excused" }],
    });
    expect(error).toBeNull();
    await context.setOffline(false);
    // Antes: fechava aqui, sem dizer que a marcação da Ana tinha ficado de fora.
    await confirm.click();
    await expect(
      page.getByText(
        "1 marcação está sem confirmação. 1 aluno mudou no sistema: confira na lista. Se confirmar de novo, a chamada fecha sem ela.",
      ),
    ).toBeFocused();
    expect(await statusOf(sessionId)).toBe("open");
    await confirm.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    expect(await recorded()).toEqual({ ...everyone("absent"), Ana: "excused", Bia: "present" });
  });

  test("Wi-Fi sem internet, com marcação parada: a chamada não fecha, mesmo que o pedido de fechar chegasse", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    network.set("up", "stuck");
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    await expect(confirm).toBeDisabled();
    await page.clock.fastForward(10_500);
    await confirm.click();
    await expect(confirm).toBeDisabled();
    await page.clock.fastForward(10_500);
    const held = page.getByText(`1 marcação está sem confirmação. ${STILL_OPEN}`);
    await expect(held).toBeFocused();
    // Insistir também não fecha: o pedido chegaria com o sinal voltando, e daria falta à Ana.
    let closes = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/close")) closes += 1;
    });
    await confirm.click();
    await expect(confirm).toBeDisabled();
    await page.clock.fastForward(10_500);
    await expect(held).toBeVisible();
    expect(closes).toBe(0);
    const { data } = await academy.owner
      .from("class_sessions")
      .select("status")
      .eq("id", sessionId)
      .single();
    expect(data?.status).toBe("open");
    network.set("up");
    await confirm.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    expect(await recorded()).toEqual({ ...everyone("absent"), Ana: "present" });
  });

  test("a internet volta com a confirmação de fechar aberta: Confirmar e fechar salva antes o que estava parado", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await expect(
      page.getByText(
        "2 marcações estão sem confirmação. Para salvá-las, toque em Tentar todas, acima da lista.",
      ),
    ).toBeVisible();
    network.set("up");
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(
      page.getByRole("status").filter({
        hasText: "Chamada fechada. 6 faltas registradas para quem ficou sem marcação.",
      }),
    ).toBeVisible();
    // Antes: a Ana e a Bia, que treinaram, levavam falta.
    expect(await recorded()).toEqual({ ...everyone("absent"), Ana: "present", Bia: "present" });
  });

  test("o banco responde, mas a gravação cai: a chamada só fecha sem as marcações no segundo toque, e o resultado diz quantas ficaram de fora", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    const left = page.getByText(
      "2 marcações estão sem confirmação. Para salvá-las, toque em Tentar todas, acima da lista.",
    );
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await expect(left).toBeVisible();
    network.set("down", "up");
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    const sent = network.sent.length;
    await confirm.click();
    await expect.poll(() => network.sent.length).toBe(sent + 1);
    await expect(confirm).toBeEnabled();
    // Ela lê o que o toque seguinte faz.
    await expect(
      page.getByText(
        "Tentar todas, acima da lista. Se confirmar de novo, a chamada fecha sem elas.",
      ),
    ).toBeFocused();
    const status = async () =>
      (await academy.owner.from("class_sessions").select("status").eq("id", sessionId).single())
        .data?.status;
    expect(await status()).toBe("open");

    await confirm.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    expect(await status()).toBe("closed");
    // Antes: só o verde, com o aviso longe, no alto da página.
    await expect(left).toBeVisible();
    network.set("up");
    await expect(page.getByText(CLOSED)).toBeVisible();
    await page.getByRole("button", { name: "Tentar todas" }).click();
    await expect.poll(recorded).toEqual({ ...everyone("absent"), Ana: "present", Bia: "present" });
    await expect(left).toHaveCount(0);
  });

  test("Wi-Fi sem internet: Fechar chamada é cortado em 20 segundos, e a lista volta a andar", async ({
    page,
  }) => {
    await page.clock.install();
    const { path } = await openRoll(page);
    let stuck = true;
    await page.route(
      (url) => url.pathname === path || url.pathname === `${path}/close`,
      (route) => {
        if (stuck && route.request().method() === "POST") return;
        return route.fallback();
      },
    );
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByText("Fechando…")).toBeVisible();
    await expect(markButton(page, "Ana", "Presente")).toBeDisabled();
    await page.clock.fastForward(20_500);
    // Antes: "Fechando…" ficava ali por minutos, com o Voltar e a lista parados.
    await expect(page.getByText(UNANSWERED)).toBeVisible();
    await expect(markButton(page, "Ana", "Presente")).toBeEnabled();
    // A internet volta para o que é novo: a tentativa seguinte não espera a presa.
    stuck = false;
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    await expect(page.getByText("Fechada", { exact: true })).toBeVisible();
  });

  test("a internet cai logo depois de fechar: o resultado continua na tela, e ela se atualiza quando a internet volta", async ({
    page,
    context,
  }) => {
    const { path, recorded } = await openRoll(page);
    await page.route(
      (url) => url.pathname === `${path}/close`,
      async (route) => {
        const response = await route.fetch();
        await context.setOffline(true);
        await route.fulfill({ response });
      },
    );
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    const result = page.getByRole("status").filter({ hasText: "Chamada fechada. 8 faltas" });
    await expect(result).toBeVisible();
    // A página ainda é a de antes, mas não oferece fechar de novo.
    await expect(page.getByRole("button", { name: /fechar/i })).toHaveCount(0);
    expect(await recorded()).toEqual(everyone("absent"));
    // Sem internet, buscar a página nova levaria à tela de erro do navegador.
    await page.waitForTimeout(1_000);
    await expect(result).toBeVisible();
    await expect(page.getByText("Aberta", { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText("Fechada", { exact: true })).toBeVisible();
    await isPressed(page, "Ana", "Falta");
    await expect(result).toBeVisible();
  });

  test("um link tocado com a chamada ainda fechando: a página seguinte, que é de antes de ela fechar, se atualiza", async ({
    page,
  }) => {
    const { path, sessionId, recorded } = await openRoll(page);
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(
      (url) => url.pathname === `${path}/close`,
      async (route) => {
        await arrived;
        await route.continue();
      },
    );
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    await expect(page.getByText("Fechando…")).toBeVisible();
    // A página seguinte vem do servidor já, e só entra na tela quando o fechamento termina.
    const next = page.waitForResponse(
      (response) => new URL(response.url()).pathname === path.replace(`/${sessionId}`, ""),
    );
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await (await next).finished();
    expect(await recorded()).toEqual({});
    arrive();
    await expect(page).toHaveURL(/\/attendance$/);
    const session = page
      .getByRole("listitem")
      .filter({ has: page.locator(`a[href$="${sessionId}"]`) })
      .first();
    await expect(session).toContainText("Fechada: Nenhum presente");
    expect(await recorded()).toEqual(everyone("absent"));
  });

  test("a chamada volta à tela com o Wi-Fi sem internet: o que ela pede sozinha ao abrir não segura Fechar chamada", async ({
    page,
  }) => {
    const { recorded, path } = await openRoll(page);
    let stuck = false;
    await page.route("**/*", (route) => (stuck ? undefined : route.fallback()));
    await page.getByRole("link", { name: "Ver turma", exact: true }).click();
    await expect(page).toHaveURL(/\/classes\//);
    await expect(page.getByRole("heading", { level: 1, name: "Adulto Noite" })).toBeVisible();
    stuck = true;
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(markButton(page, "Ana", "Presente")).toBeVisible();
    await page.waitForTimeout(500);
    // A internet volta para o que é novo; o que a tela pediu ao abrir continua preso.
    stuck = false;
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(recorded).toEqual({ Ana: "present" });
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    // Antes: "Fechando…", na fila atrás do relógio da aba, que ia por uma Server Action.
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
  });

  test("a internet volta lenta, com toda leitura acima de 2 segundos: as marcações saem sozinhas na segunda", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Falta");
    network.set("up", "held");
    network.sent.length = 0;
    network.reads = 0;
    await freeze(page);
    await page.clock.runFor(NEXT_READ_MS);
    for (const read of [1, 2]) {
      await expect.poll(() => network.reads).toBe(read);
      expect(network.sent).toEqual([]);
      await page.clock.runFor(2_100);
      network.release("up");
    }
    // Antes: nada saía, nunca, e a tela seguia dizendo que o envio recomeça sozinho.
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "absent" });
  });

  test("Tentar de novo na linha manda só a marcação dela; e o que a tela disse sem sinal some na primeira leitura boa", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    for (const name of ["Ana", "Bia", "Caio"] as const) await park(page, name, "Presente");
    const unreachable = page.getByText("Ainda sem resposta do servidor.");
    await page.getByRole("button", { name: "Tentar todas" }).click();
    await expect(unreachable).toBeVisible();
    // A leitura funciona e a gravação ainda cai: as marcações continuam ali, e a frase não.
    network.set("down", "up");
    await nextRead(page, network);
    await expect(page.getByText("3 marcações estão sem confirmação.")).toBeVisible();
    await expect(unreachable).toHaveCount(0);

    network.set("up");
    network.sent.length = 0;
    await rollRow(page, "Bia").getByRole("button", { name: "Tentar de novo" }).click();
    await expect.poll(recorded).toEqual({ Bia: "present" });
    expect(network.sent.flat().map((mark) => mark.studentId)).toEqual([academy.ids.Bia]);
    await expect(page.getByText("2 marcações estão sem confirmação.")).toBeVisible();
  });

  test("Tentar todas com a pessoa ainda marcando: a leitura espera a lista parar, e o botão continua ocupado até mandar", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    network.set("up", "held");
    network.reads = 0;
    const all = page.getByRole("button", { name: "Tentar todas" });
    await all.click();
    await expect.poll(() => network.reads).toBe(1);
    await freeze(page);
    // Cinco toques, um em cada leitura: antes, o botão desistia calado na terceira.
    const marked: Record<string, string> = {};
    for (const [i, name] of (["Caio", "Davi", "Elis", "Fábio", "Gina"] as const).entries()) {
      await markButton(page, name, "Falta").click();
      marked[name] = "absent";
      network.release("up");
      await expect.poll(recorded).toEqual(marked);
      await page.clock.runFor(2_900);
      await page.waitForTimeout(100);
      expect(network.reads).toBe(1 + i);
      await expect(all).toHaveAttribute("aria-busy", "true");
      await page.clock.runFor(200);
      await expect.poll(() => network.reads).toBe(2 + i);
    }
    network.release("up");
    await expect.poll(recorded).toEqual({ ...marked, Ana: "present", Bia: "present" });
  });

  test("a página rolando, ou a roda do mouse na lista, também adia o envio sozinho", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    const acts = [
      // Espera a página dizer que rolou: numa máquina lenta, o Safari avisa bem depois do scrollBy.
      () =>
        page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              window.addEventListener("scroll", () => resolve(), { once: true });
              const atEnd = window.innerHeight + window.scrollY + 60 > document.body.scrollHeight;
              window.scrollBy(0, atEnd ? -60 : 60);
            }),
        ),
      () =>
        rollRow(page, "Caio").evaluate((row) =>
          row.dispatchEvent(new WheelEvent("wheel", { bubbles: true })),
        ),
    ];
    const names = ["Ana", "Bia"] as const;
    for (const [i, act] of acts.entries()) {
      network.set("down");
      await park(page, names[i]!, "Presente");
      network.set("up");
      network.reads = 0;
      await freeze(page);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.clock.runFor(2_000);
      await act();
      await page.waitForTimeout(100);
      await page.clock.runFor(2_900);
      await page.waitForTimeout(300);
      expect(network.reads).toBe(0);
      await page.clock.runFor(200);
      await expect.poll(async () => (await recorded())[names[i]!]).toBe("present");
      await page.clock.resume();
      // O aviso dela saiu agora, e as linhas subiram: um toque nesse instante não contaria.
      await nothingParked(page);
      await page.waitForTimeout(JUMP_MS);
    }
  });

  test("sem internet, um link da chamada pergunta antes, e diz a verdade, também sem nada parado", async ({
    page,
    context,
  }) => {
    const { path } = await openRoll(page);
    const question =
      "Você está sem internet. A chamada só abre de novo quando ela voltar. Sair mesmo assim?";
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await context.setOffline(true);
    // Antes: sem pergunta nenhuma, e a chamada virava a tela de erro do navegador.
    await page.getByRole("link", { name: "Ver turma", exact: true }).click();
    await expect.poll(() => dialogs).toEqual([question]);
    await park(page, "Ana", "Presente");
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    await expect.poll(() => dialogs).toEqual([question, question]);
    expect(new URL(page.url()).pathname).toBe(path);
    await context.setOffline(false);
  });

  test("a busca de avulso que caiu sai de novo pelo botão, pela tecla Buscar e quando a conexão volta", async ({
    page,
  }) => {
    const { path } = await openRoll(page);
    let link: "up" | "down" = "down";
    let searches = 0;
    await page.route(
      (url) => url.pathname === `${path}/drop-ins`,
      (route) => {
        searches += 1;
        return link === "down" ? route.abort("internetdisconnected") : route.continue();
      },
    );
    await page.getByRole("button", { name: "Incluir avulso" }).click();
    const field = page.getByLabel("Buscar aluno para incluir como avulso");
    const failed = page.getByText("Não foi possível buscar alunos. Tente de novo.");
    const found = page.getByText(/^Nenhum aluno encontrado fora da lista\./);
    await field.fill("Zeca");
    await expect(failed).toBeVisible();
    const retry = page.getByRole("region", { name: "Avulsos" }).getByRole("button", {
      name: "Tentar de novo",
    });
    await expectTapTarget(retry);
    for (const act of [
      () => retry.click(),
      () => field.press("Enter"),
      () => page.evaluate(() => window.dispatchEvent(new Event("online"))),
    ]) {
      link = "down";
      await field.fill(`Zeca ${searches}`);
      await expect(failed).toBeVisible();
      link = "up";
      await act();
      await expect(found).toBeVisible();
      await expect(retry).toHaveCount(0);
    }
    await expectNoHorizontalScroll(page);
  });

  test("com o dedo parado na lista, nada sai: a pausa de 3 segundos conta de quando ele sobe", async ({
    page,
    context,
    browserName,
    hasTouch,
  }) => {
    test.skip(browserName !== "chromium" || !hasTouch, "O dedo é do DevTools do Chromium.");
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    network.set("up");
    await freeze(page);
    const finger = await context.newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      finger.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: 200, y }],
      });
    // Encosta, rola um pouco e segura.
    await touch("touchStart", 600);
    for (const y of [585, 570, 555]) await touch("touchMove", y);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.clock.runFor(10_000);
    await page.waitForTimeout(400);
    expect(network.reads).toBe(0);
    await touch("touchEnd");
    await page.clock.runFor(2_900);
    await page.waitForTimeout(400);
    // Antes: a pausa contava do começo do toque, e a marcação saía com o dedo na lista.
    expect(network.reads).toBe(0);
    await page.clock.runFor(200);
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });

  test("a leitura que demorou mostra o que veio e não libera o envio: a de agora vê o que outra pessoa marcou", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Falta");
    network.set("up", "held");
    network.sent.length = 0;
    await freeze(page);
    // A leitura fica 5 segundos no ar, e volta sem novidade.
    await page.clock.runFor(NEXT_READ_MS);
    await expect.poll(() => network.reads).toBe(1);
    await page.clock.runFor(5_000);
    network.release("up");
    await expect.poll(() => network.reads).toBe(2);
    await markElsewhere(academy, sessionId, "Ana", "present");
    network.release("up");
    await expect(rollRow(page, "Ana")).toContainText(changedTo("Presente"));
    // Antes: a Falta saía logo depois da primeira, por cima do Presente.
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({ Ana: "present" });
  });

  for (const button of ["Tentar todas", "Confirmar e fechar"]) {
    test(`${button}, com a leitura demorando: lê de novo antes de mandar, e não passa por cima do mestre`, async ({
      page,
    }) => {
      await page.clock.install();
      const { network, recorded, sessionId } = await openRoll(page);
      network.set("down");
      await park(page, "Ana", "Presente");
      await park(page, "Bia", "Presente");
      if (button === "Confirmar e fechar") {
        await page.getByRole("button", { name: "Fechar chamada" }).click();
        await expect(page.getByRole("button", { name: button })).toBeEnabled();
      }
      network.set("up", "held");
      network.sent.length = 0;
      const before = network.reads;
      await page.getByRole("button", { name: button }).click();
      await expect.poll(() => network.reads).toBe(before + 1);
      await page.clock.fastForward(3_000);
      network.release("up");
      // Antes: as duas saíam aqui, por cima do que o mestre marcou enquanto a resposta voltava.
      await expect.poll(() => network.reads).toBe(before + 2);
      expect(network.sent).toEqual([]);
      await markElsewhere(academy, sessionId, "Ana", "excused");
      network.release("up");
      await expect(rollRow(page, "Ana")).toContainText(changedTo("Justificada"));
      await expect.poll(recorded).toEqual({ Ana: "excused", Bia: "present" });
      expect(await statusOf(sessionId)).toBe("open");
    });
  }

  test("a página recarrega: só sai a marcação de quem ninguém mudou, e a outra pergunta, também na segunda recarga", async ({
    page,
  }) => {
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Falta");
    await park(page, "Bia", "Justificada");
    await markElsewhere(academy, sessionId, "Ana", "present");
    network.set("up");
    network.sent.length = 0;
    page.on("dialog", (dialog) => void dialog.accept());
    for (let reload = 1; reload <= 2; reload += 1) {
      await page.reload();
      await expect(rollRow(page, "Ana")).toContainText(
        `Sem confirmação: Falta. ${changedTo("Presente")}`,
      );
      await isPressed(page, "Ana", "Presente");
      await isPressed(page, "Bia", "Justificada");
      await expect.poll(recorded).toEqual({ Ana: "present", Bia: "excused" });
    }
    expect(network.sent.flat().map((mark) => mark.studentId)).toEqual([academy.ids.Bia]);
  });

  test("a página demora a abrir, e outra pessoa marca o aluno nesse meio-tempo: a marcação guardada não sai com o retrato velho", async ({
    page,
  }) => {
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Falta");
    network.set("up");
    network.sent.length = 0;
    page.on("dialog", (dialog) => void dialog.accept());
    // O documento chega com a Ana sem marcação, e os scripts dele levam mais de 2 segundos.
    let arrive = () => {};
    const scripts = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await scripts;
      await route.continue().catch(() => {});
    });
    await page.reload({ waitUntil: "commit" });
    await expect(rollRow(page, "Ana")).toBeVisible();
    await markElsewhere(academy, sessionId, "Ana", "present");
    await page.waitForTimeout(2_200);
    arrive();
    await expect(rollRow(page, "Ana")).toContainText(changedTo("Presente"));
    // Antes: a Falta saía com o retrato do documento, por cima do Presente.
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({ Ana: "present" });
  });

  test("a marcação tinha chegado, outra pessoa a tirou, e a página recarregou: a linha pergunta, e quem segue marcando não fecha a chamada achando que ela está salva", async ({
    page,
  }) => {
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("lost", "down");
    await park(page, "Ana", "Presente");
    expect(await recorded()).toEqual({ Ana: "present" });
    await markElsewhere(academy, sessionId, "Ana", null);
    network.set("up");
    page.on("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await waitForHydration(markButton(page, "Ana", "Presente"));
    for (const name of ROLL_NAMES.slice(1)) await markButton(page, name, "Presente").click();
    const { Ana: _ana, ...others } = everyone("present");
    await expect.poll(recorded).toEqual(others);
    // Antes: a marcação saía de novo, o banco a ignorava, a linha dizia "Salvo", e ao fechar a Ana levava
    // falta.
    await expect(rollRow(page, "Ana").getByText("Salvo", { exact: true })).toHaveCount(0);
    await expect(markButton(page, "Ana", "Presente")).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await expect(
      page
        .locator("form")
        .getByText("1 marcação está sem confirmação. 1 aluno mudou no sistema: confira na lista."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Voltar", exact: true }).click();
    await expect(rollRow(page, "Ana")).toContainText(
      "Sem confirmação: Presente. Este aluno mudou no sistema enquanto você estava sem sinal.",
    );
    await page.waitForTimeout(1_100);
    await rollRow(page, "Ana").getByRole("button", { name: "Tentar de novo" }).click();
    await expect.poll(recorded).toEqual(everyone("present"));
  });

  test("a chamada foi fechada enquanto isso: nada muda sozinho, e Tentar todas troca as faltas com um toque", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    for (const name of ["Ana", "Bia", "Caio"] as const) await park(page, name, "Presente");
    const closed = await academy.owner.rpc("close_session", { p_session_id: sessionId });
    expect(closed.error).toBeNull();

    network.set("up");
    network.sent.length = 0;
    await page.clock.fastForward(NEXT_READ_MS);
    await expect(page.getByText(`3 marcações estão sem confirmação. ${CLOSED}`)).toBeVisible();
    await isPressed(page, "Ana", "Falta");
    // Uma leitura mostrou que ela fechou; a página se atualizou, e a tela leu de novo.
    await expect.poll(() => network.reads).toBeGreaterThan(1);
    await page.waitForTimeout(400);
    expect(network.sent).toEqual([]);
    const absent = Object.fromEntries(ROLL_NAMES.map((name) => [name, "absent"]));
    expect(await recorded()).toEqual(absent);

    await page.getByRole("button", { name: "Tentar todas" }).click();
    await nothingParked(page);
    await isPressed(page, "Ana", "Presente");
    await expect
      .poll(recorded)
      .toEqual({ ...absent, Ana: "present", Bia: "present", Caio: "present" });
  });

  test("outra pessoa deu falta de propósito e depois fechou a chamada: Tentar todas troca só as faltas do fechamento", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    for (const name of ["Ana", "Bia", "Caio"] as const) await park(page, name, "Presente");
    await markElsewhere(academy, sessionId, "Ana", "absent");
    const closed = await academy.owner.rpc("close_session", { p_session_id: sessionId });
    expect(closed.error).toBeNull();

    network.set("up");
    await page.clock.fastForward(NEXT_READ_MS);
    await expect(
      page.getByText(
        `3 marcações estão sem confirmação. ${CLOSED} 1 aluno mudou no sistema: confira na lista.`,
      ),
    ).toBeVisible();
    await expect(rollRow(page, "Ana")).toContainText(changedTo("Falta"));
    await page.getByRole("button", { name: "Tentar todas" }).click();
    const absent = Object.fromEntries(ROLL_NAMES.map((name) => [name, "absent"]));
    // Antes: a da Ana também virava Presente, sem ninguém perguntar.
    await expect.poll(recorded).toEqual({ ...absent, Bia: "present", Caio: "present" });
    await isPressed(page, "Ana", "Falta");
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
  });

  test("a aula foi cancelada e reaberta sem esta tela ver: a marcação de antes não entra sozinha, e um toque a manda", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Falta");
    const cancelled = await academy.owner.rpc("cancel_session", {
      p_session_id: sessionId,
      p_reason: "Chuva forte (E2E)",
    });
    expect(cancelled.error).toBeNull();
    const reopened = await academy.owner.rpc("reopen_session", { p_session_id: sessionId });
    expect(reopened.error).toBeNull();

    network.set("up");
    network.sent.length = 0;
    await nextRead(page, network);
    await expect(
      page.getByText(
        "2 marcações estão sem confirmação. A aula mudou no sistema depois do seu toque. Se a marcação ainda vale, tente de novo.",
      ),
    ).toBeVisible();
    // Antes: as duas eram gravadas aqui, na aula reaberta.
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({});
    await page.getByRole("button", { name: "Tentar todas" }).click();
    await nothingParked(page);
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "absent" });
  });

  test("a aula foi cancelada enquanto isso: nada é gravado, nem se ela for reaberta depois", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Falta");
    const cancelled = await academy.owner.rpc("cancel_session", {
      p_session_id: sessionId,
      p_reason: "Chuva forte (E2E)",
    });
    expect(cancelled.error).toBeNull();

    network.set("up");
    network.sent.length = 0;
    await page.clock.fastForward(NEXT_READ_MS);
    await expect(page.getByText(/^Aula cancelada: Chuva forte \(E2E\)\./)).toBeVisible();
    await nothingParked(page);

    const reopened = await academy.owner.rpc("reopen_session", { p_session_id: sessionId });
    expect(reopened.error).toBeNull();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("button", { name: "Marcar todos presentes" })).toBeVisible();
    await nextRead(page, network);
    await page.reload();
    await waitForHydration(markButton(page, "Ana", "Presente"));
    await page.waitForTimeout(400);
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({});
  });

  test("Fechar chamada salva antes o que ficou parado; sem conexão, o aviso de quem leva falta continua", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await park(page, "Bia", "Presente");
    const close = page.getByRole("button", { name: "Fechar chamada" });
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    const saving = page.getByText(
      "Salvando as últimas marcações. Já dá para fechar quando terminar.",
    );
    await close.click();
    await expect(
      page.getByText(
        "2 marcações estão sem confirmação. Para salvá-las, toque em Tentar todas, acima da lista.",
      ),
    ).toBeVisible();
    await expect(confirm).toBeEnabled();
    await page.getByRole("button", { name: "Voltar", exact: true }).click();

    // A leitura demora: a confirmação espera, e diz por quê. Sem resposta, ela desiste em 10 s.
    network.set("up", "stuck");
    await close.click();
    await expect(saving).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.clock.fastForward(10_500);
    await expect(saving).toHaveCount(0);
    await page.getByRole("button", { name: "Voltar", exact: true }).click();

    // Ela toca no botão ainda parado: a espera não recomeça do zero.
    network.set("up", "held");
    await close.click();
    await expect(saving).toBeVisible();
    await freeze(page);
    await confirm.click({ force: true });
    network.release("up");
    await expect(page.getByText("Sem marcação agora: 6 alunos.")).toBeVisible();
    await page.clock.resume();
    await nothingParked(page);
    await confirm.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    const absent = Object.fromEntries(ROLL_NAMES.map((name) => [name, "absent"]));
    expect(await recorded()).toEqual({ ...absent, Ana: "present", Bia: "present" });
  });

  test("Wi-Fi sem internet: a busca de avulso presa é cortada, e não segura Fechar chamada", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, path, sessionId } = await openRoll(page);
    let searches = 0;
    await page.route(
      (url) => url.pathname === `${path}/drop-ins`,
      () => void (searches += 1),
    );
    network.set("stuck");
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(() => network.sent.length).toBe(1);
    await page.clock.fastForward(20_500);
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
    await page.getByRole("button", { name: "Incluir avulso" }).click();
    const search = page.getByLabel("Buscar aluno para incluir como avulso");
    await search.fill("Zeca");
    await expect.poll(() => searches).toBe(1);
    await expect(page.getByText("Buscando…")).toBeVisible();
    await page.clock.fastForward(10_500);
    await expect(page.getByText("Não foi possível buscar alunos. Tente de novo.")).toBeVisible();
    await search.fill("Zeca A");
    await expect.poll(() => searches).toBe(2);

    // A internet volta para o que é novo; a busca continua pendurada na conexão antiga.
    network.set("up");
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await page.getByRole("button", { name: "Confirmar e fechar" }).click();
    // Antes: "Fechando…", na fila atrás da busca, com a aula ainda aberta.
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    const { data } = await academy.owner
      .from("class_sessions")
      .select("status")
      .eq("id", sessionId)
      .single();
    expect(data?.status).toBe("closed");
  });

  test("a tela lê bem e não consegue gravar: depois de 5 envios sozinhos, a marcação espera a pessoa", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    network.set("down", "up");
    await park(page, "Ana", "Presente");
    for (let i = 1; i <= 5; i += 1) {
      await nextRead(page, network);
      await expect.poll(() => network.sent.length).toBe(1 + i);
      await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
    }
    await nextRead(page, network);
    expect(network.sent).toHaveLength(6);
    await expect(
      page.getByText("Não foi possível falar com o servidor. Confira a conexão e tente de novo."),
    ).toBeVisible();
    network.set("up");
    await nextRead(page, network);
    expect(network.sent).toHaveLength(6);
    await rollRow(page, "Ana").getByRole("button", { name: "Tentar de novo" }).click();
    await isPressed(page, "Ana", "Presente");
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });

  test("desfazer que ficou sem resposta não sai sozinho", async ({ page }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
    await markButton(page, "Ana", "Presente").click();
    await expect(rollRow(page, "Ana").getByText("Salvo", { exact: true })).toBeVisible();
    network.set("down");
    await page.getByRole("button", { name: "Desfazer marcações" }).click();
    await page.getByRole("button", { name: "Confirmar e desfazer" }).click();
    await expect(
      rollRow(page, "Ana").getByText("Sem confirmação: Desfazer marcação."),
    ).toBeVisible();
    network.set("up");
    network.sent.length = 0;
    await nextRead(page, network);
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({ Ana: "present" });
    await rollRow(page, "Ana").getByRole("button", { name: "Tentar de novo" }).click();
    await expect.poll(recorded).toEqual({});
  });

  test("sair e voltar para a chamada com a marcação parada: ela é salva na hora, sem tocar em nada", async ({
    page,
  }) => {
    const { network, recorded, path } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    page.on("dialog", (dialog) => void dialog.accept());
    await page.getByRole("main").getByRole("link", { name: "Frequência", exact: true }).click();
    const notice = page.getByRole("alert").filter({ hasText: "Chamada de Adulto Noite" });
    await expect(notice).toContainText("está sem confirmação.");
    network.set("up");
    await notice.getByRole("link", { name: /^Voltar para a chamada/ }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await isPressed(page, "Ana", "Presente");
    await nothingParked(page);
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });

  test("outra conta entrou neste aparelho com a marcação parada: a tela diz isso, e não que a sessão expirou; na volta ela é salva", async ({
    page,
    context,
  }) => {
    await page.clock.install();
    const { network, recorded, path } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await context.clearCookies();
    const other = await context.newPage();
    await signIn(other, academy.ownerEmail, PASSWORD, { next: `/app/${academy.slug}` });
    network.set("up");
    network.sent.length = 0;
    await page.clock.fastForward(NEXT_READ_MS);
    await expect(
      page.getByText(
        "1 marcação está sem confirmação. Outra conta entrou neste aparelho. Toque em Entrar de novo para voltar à sua conta.",
      ),
    ).toBeVisible();
    expect(network.sent).toEqual([]);
    expect(await recorded()).toEqual({});
    await signInAgain(page, path);
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });

  test("outra conta entrou neste aparelho: a chamada não fecha em nome dela, com ou sem marcação parada, e quem treinou não leva falta", async ({
    page,
    context,
  }) => {
    const outsider = `aluno-${uniqueSuffix()}@beltflow.test`;
    await confirmedAccount(outsider, "Aluno de fora (fictício)");
    const { recorded, path, sessionId } = await openRoll(page);
    await markButton(page, "Ana", "Presente").click();
    await expect.poll(recorded).toEqual({ Ana: "present" });
    await enterElsewhere(context, academy.ownerEmail);
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const confirm = page.getByRole("button", { name: "Confirmar e fechar" });
    const closing = page.locator("form").filter({ has: confirm });
    const signInLink = closing.getByRole("link", { name: "Entrar de novo" });

    // Nada parado na tela: quem recusa é o servidor. Antes, a chamada fechava, e as faltas ficavam em nome do dono.
    await confirm.click();
    await expect(
      closing.getByText(
        "Outra conta entrou neste aparelho, e a chamada não foi fechada. Toque em Entrar de novo para voltar à sua conta.",
      ),
    ).toBeVisible();
    await expectTapTarget(signInLink);
    expect(await statusOf(sessionId)).toBe("open");

    // Com a marcação recusada pelo mesmo motivo, a chamada fechava no primeiro toque, e a Bia levava falta. Desta vez,
    // quem entrou nem é da academia (um aluno abrindo o portal no tablet): a tela não diz que o acesso acabou.
    await enterElsewhere(context, outsider);
    await closing.getByRole("button", { name: "Voltar" }).click();
    await markButton(page, "Bia", "Presente").click();
    await expect(page.getByText(/^1 marcação não foi salva\. Outra conta entrou/)).toBeVisible();
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    const held = closing.getByText(
      "1 marcação não foi salva. Outra conta entrou neste aparelho: a chamada continua aberta. Toque em Entrar de novo para voltar à sua conta.",
    );
    for (let i = 0; i < 2; i += 1) {
      await confirm.click();
      await expect(confirm).toBeEnabled();
      await expect(held).toBeVisible();
    }
    expect(await statusOf(sessionId)).toBe("open");
    expect(await recorded()).toEqual({ Ana: "present" });

    await signInAgain(page, path, signInLink);
    await expect(page.getByText("Você entrou de novo. Toque em Tentar de novo.")).toBeVisible();
    await rollRow(page, "Bia").getByRole("button", { name: "Tentar de novo" }).click();
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "present" });
    await page.getByRole("button", { name: "Fechar chamada" }).click();
    await confirm.click();
    await expect(page.getByRole("status").filter({ hasText: "Chamada fechada." })).toBeVisible();
    expect(await recorded()).toEqual({ ...everyone("absent"), Ana: "present", Bia: "present" });
  });

  test("com outra conta no aparelho, Trocar professor, Cancelar aula e Reabrir aula também não valem em nome dela", async ({
    page,
    context,
  }) => {
    const { path, sessionId } = await openRoll(page);
    const refused = (undone: string) =>
      page.getByText(
        `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`,
      );
    /** "Cancelar aula" com o motivo escrito. Devolve o campo. */
    const cancel = async () => {
      await page.getByRole("button", { name: "Cancelar aula" }).click();
      const reason = page.getByLabel("Motivo do cancelamento");
      await reason.fill("Chuva forte (fictícia)");
      await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
      return reason;
    };
    await enterElsewhere(context, academy.ownerEmail);
    await page.getByRole("button", { name: "Trocar professor" }).click();
    await page.getByRole("button", { name: "Salvar professor" }).click();
    await expect(refused("o professor não foi trocado")).toBeVisible();
    await page.getByRole("button", { name: "Voltar" }).click();
    const reason = await cancel();
    await expect(refused("a aula não foi cancelada")).toBeVisible();
    await expect(reason).toHaveValue("Chuva forte (fictícia)");
    expect(await statusOf(sessionId)).toBe("open");

    // De volta à própria conta, vale; e reabrir passa pela mesma conferência.
    await signInAgain(page, path);
    await cancel();
    await expect(page.getByText("Aula cancelada.", { exact: true })).toBeVisible();
    await enterElsewhere(context, academy.ownerEmail);
    await page.getByRole("button", { name: "Reabrir aula" }).click();
    await page.getByRole("button", { name: "Confirmar e reabrir" }).click();
    await expect(refused("a aula não foi reaberta")).toBeVisible();
    await expect(page.getByRole("link", { name: "Entrar de novo" })).toBeVisible();
    expect(await statusOf(sessionId)).toBe("cancelled");
  });

  test("academia suspensa com a chamada aberta e uma marcação parada: os botões saem, ela não some, e sai quando a academia volta", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, path } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    network.set("up", "down");
    const notice = page.locator("main [data-read-only-notice]");
    await suspendAcademy(academy.academyId);
    try {
      // A tela ainda não sabe: o primeiro toque é recusado, e ela se atualiza sozinha.
      await markButton(page, "Bia", "Presente").click();
      await expect(notice).toHaveText(
        "Academia suspensa: nada pode ser salvo. Fale com a equipe BeltFlow.",
      );
      const writes = page.getByRole("main").getByRole("button", {
        name: /Presente|Falta|Justificada|Marcar|avulso|Fechar chamada|Cancelar aula|Desfazer|Trocar|Tentar/,
      });
      await expect(writes).toHaveCount(0);
      await expect(page.getByRole("main")).not.toContainText(/[Tt]ent(ar|e) de novo/);
      await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
      expect(await recorded()).toEqual({});
      // Recarregar também não perde a marcação parada.
      network.set("up");
      await page.reload();
      await expect(rollRow(page, "Ana").getByText("Sem confirmação: Presente.")).toBeVisible();
      await expect(writes).toHaveCount(0);
      await page.goto(`/app/${academy.slug}/attendance`);
      await expect(
        page.locator(`main a[href="${path}"]`).filter({ hasText: "Ver chamada" }).first(),
      ).toBeVisible();
      // O aviso da marcação guardada também não promete que ela sai agora.
      const parked = page.getByRole("alert").filter({ hasText: "Chamada de Adulto Noite" });
      await expect(parked).toContainText("2 marcações estão sem confirmação.");
      await expect(parked).not.toContainText("de novo");
      await expect(page.getByRole("main")).not.toContainText("Continuar chamada");
      expect(await recorded()).toEqual({});
    } finally {
      await reactivateIfSuspended(academy.academyId);
    }
    await page.goto(path);
    await expect.poll(recorded).toEqual({ Ana: "present", Bia: "present" });
  });

  test("a conta deixou de ver a chamada com a marcação parada: a tela diz com quem falar, e não manda entrar de novo", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    const { data: member } = await academy.owner
      .from("academy_memberships")
      .select("id")
      .eq("academy_id", academy.academyId)
      .eq("role", "admin")
      .single();
    const setRole = async (role: "admin" | "financial") => {
      const { error } = await academy.owner.rpc("change_member_role", {
        p_membership_id: member!.id,
        p_role: role,
      });
      expect(error).toBeNull();
    };
    await setRole("financial");
    try {
      network.set("up");
      network.sent.length = 0;
      await page.clock.fastForward(NEXT_READ_MS);
      await expect(
        page.getByText(
          "1 marcação está sem confirmação. Esta conta não vê mais esta chamada. Fale com o dono da academia.",
        ),
      ).toBeVisible();
      // Nem fecha: a Ana, que treinou, levaria falta.
      await page.getByRole("button", { name: "Fechar chamada" }).click();
      await page.getByRole("button", { name: "Confirmar e fechar" }).click();
      await expect(
        page.getByText(
          "1 marcação está sem confirmação. Esta conta não vê mais esta chamada, e ela continua aberta. Fale com o dono da academia.",
        ),
      ).toBeFocused();
      expect(await statusOf(sessionId)).toBe("open");
      await expect(page.getByRole("link", { name: "Entrar de novo" })).toHaveCount(0);
      expect(network.sent).toEqual([]);
    } finally {
      await setRole("admin");
    }
    // O acesso voltou: a leitura seguinte manda o que ficou parado.
    await page.clock.fastForward(NEXT_READ_MS);
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });

  test("a sessão acabou com a marcação parada: a tela manda entrar de novo em vez de esperar o sinal, e na volta ela é salva", async ({
    page,
    context,
  }) => {
    await page.clock.install();
    const { network, recorded, path } = await openRoll(page);
    network.set("down");
    await park(page, "Ana", "Presente");
    await context.clearCookies();
    network.set("up");
    network.sent.length = 0;
    await page.clock.fastForward(NEXT_READ_MS);
    await expect(
      page.getByText("1 marcação está sem confirmação. Sua sessão expirou. Entre de novo."),
    ).toBeVisible();
    expect(network.sent).toEqual([]);
    await signInAgain(page, path);
    await isPressed(page, "Ana", "Presente");
    await expect.poll(recorded).toEqual({ Ana: "present" });
  });
});
