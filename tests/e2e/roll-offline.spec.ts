import { expect, type Page, test } from "./fixtures";
import {
  addMinutesHHMM,
  expectNoHorizontalScroll,
  expectTapTarget,
  PASSWORD,
  signIn,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { otherSession } from "./portal-helpers";
import {
  createRollAcademy,
  markButton,
  markElsewhere,
  openRollToday,
  recordedMarks,
  ROLL_NAMES,
  type RollAcademy,
  type RollName,
  rollNetwork,
  rollRow,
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
/** Quanto a página está rolada. */
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
/** A lista inteira cabe na tela: sem rolagem, o Chromium não disfarça as linhas que andam. */
const TALL = { width: 375, height: 1_800 };

test.describe("chamada com o sinal ruim", () => {
  let academy: RollAcademy;
  let opened = 0;
  test.beforeAll(async () => {
    academy = await createRollAcademy(`sinal-${uniqueSuffix()}`);
  });

  /** Uma aula nova de hoje, com a chamada aberta na tela por quem não é o dono. */
  async function openRoll(page: Page) {
    const roll = await openRollToday(academy, addMinutesHHMM("06:00", 5 * opened++));
    const network = await rollNetwork(page, roll.path);
    await signIn(page, academy.adminEmail, PASSWORD, { next: roll.path });
    await waitForHydration(markButton(page, "Ana", "Presente"));
    return { ...roll, network, recorded: () => recordedMarks(academy, roll.sessionId) };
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

  /** "Entrar de novo", com a conta de quem fez a chamada: a página volta para ela. */
  async function signInAgain(page: Page, path: string) {
    await page.getByRole("link", { name: "Entrar de novo" }).click();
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

  test("requisição presa: cortada em 20 segundos, a seguinte sai na hora e a presa sai de novo sozinha", async ({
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
    await page.clock.fastForward(1_500);
    await cut;
    await expect(rollRow(page, "Ana").getByText("Sem confirmação: Falta.")).toBeVisible();
    await expect.poll(recorded).toEqual({ Bia: "present" });

    await page.clock.fastForward(NEXT_READ_MS);
    await isPressed(page, "Ana", "Falta");
    await nothingParked(page);
    await expect.poll(recorded).toEqual({ Ana: "absent", Bia: "present" });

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
    network.set("down");
    await park(page, "Ana", "Presente");
    network.set("up");
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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

  test("a página recarrega depois de outra pessoa tirar a marcação que tinha chegado: a tela mostra logo o que o banco tem", async ({
    page,
  }) => {
    const { network, recorded, sessionId } = await openRoll(page);
    network.set("lost", "down");
    await park(page, "Ana", "Falta");
    expect(await recorded()).toEqual({ Ana: "absent" });
    await markElsewhere(academy, sessionId, "Ana", null);
    network.set("up");
    page.on("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await waitForHydration(markButton(page, "Ana", "Presente"));
    // Antes: a Falta saía de novo, o banco a ignorava, e a linha ficava com ela e "Salvo" por até 45
    // segundos.
    const absent = markButton(page, "Ana", "Falta");
    await expect.poll(() => network.reads).toBeGreaterThan(0);
    await expect(absent).toHaveAttribute("aria-pressed", "false");
    await expect(rollRow(page, "Ana").getByText("Salvo", { exact: true })).toHaveCount(0);
    expect(await recorded()).toEqual({});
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
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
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
      expect(network.sent).toHaveLength(1 + i);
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

  test("a conta deixou de ver a chamada com a marcação parada: a tela diz com quem falar, e não manda entrar de novo", async ({
    page,
  }) => {
    await page.clock.install();
    const { network, recorded } = await openRoll(page);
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
