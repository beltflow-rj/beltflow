import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchRollSnapshot,
  listTouches,
  type ReadResult,
  readWhenIdle,
  RETRY_ATTEMPTS,
  ROLL_CALM_MS,
  ROLL_JUMP_MS,
  ROLL_REFRESH_MS,
  ROLL_REFRESH_TIMEOUT_MS,
  rollIsQuiet,
  type RollSnapshot,
  watchRoll,
} from "@/components/classes/roll-refresh";
import {
  initRollState,
  markTapAction,
  NETWORK_ERROR,
  ROLL_FRESH_MS,
  rollReducer,
  type RollState,
} from "@/components/classes/roll-state";
import type { AttendanceStatus } from "@/lib/classes/domain";
import type { RollStudent } from "@/lib/classes/roll";

// A chamada aberta em dois aparelhos (roll-refresh.ts), com um navegador de mentira.

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const ana = (status: AttendanceStatus | null): RollStudent => ({
  studentId: "aaaaaaaa-0000-4000-8000-000000000004",
  fullName: "Ana Lopes (fictício)",
  registrationNumber: 4,
  studentStatus: "active",
  archived: false,
  minor: false,
  experimental: false,
  mark: status ? { status, dropIn: false } : null,
});
const groupsWith = (status: AttendanceStatus | null) => ({
  main: [ana(status)],
  onLeave: [],
  dropIns: [],
  others: [],
});

const page = { visibilityState: "visible" };
const network = { onLine: true };
let documentEvents: EventTarget;
let windowEvents: EventTarget;

beforeEach(() => {
  vi.useFakeTimers();
  page.visibilityState = "visible";
  network.onLine = true;
  documentEvents = Object.assign(new EventTarget(), {});
  Object.defineProperty(documentEvents, "visibilityState", { get: () => page.visibilityState });
  windowEvents = new EventTarget();
  vi.stubGlobal("document", documentEvents);
  vi.stubGlobal("window", windowEvents);
  vi.stubGlobal("navigator", network);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const comeBack = () => documentEvents.dispatchEvent(new Event("visibilitychange"));
const settle = () => vi.advanceTimersByTimeAsync(0);
/** Uma leitura que termina sempre do mesmo jeito. */
const reading = (result: ReadResult = "shown") => vi.fn(async () => result);

describe("watchRoll", () => {
  it("confere ao voltar para a aba, e não ao sair dela", async () => {
    const check = reading();
    const { stop } = watchRoll(check, { everyMs: null });
    expect(check).not.toHaveBeenCalled();
    page.visibilityState = "hidden";
    comeBack();
    expect(check).not.toHaveBeenCalled();
    page.visibilityState = "visible";
    comeBack();
    expect(check).toHaveBeenCalledOnce();
    await settle();
    stop();
    comeBack();
    expect(check).toHaveBeenCalledOnce();
  });

  it("com a chamada aberta, confere de tempos em tempos, só com a aba à vista", async () => {
    const check = reading();
    const { stop } = watchRoll(check, { everyMs: ROLL_REFRESH_MS });
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS * 2);
    expect(check).toHaveBeenCalledTimes(2);
    page.visibilityState = "hidden";
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS * 3);
    expect(check).toHaveBeenCalledTimes(2);
    stop();
    page.visibilityState = "visible";
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS * 3);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("confere na hora quando pedem (toque no que a tela já mostra), uma leitura por vez", async () => {
    let finish: (result: ReadResult) => void = () => {};
    const check = vi.fn(() => new Promise<ReadResult>((resolve) => (finish = resolve)));
    const watch = watchRoll(check, { everyMs: null });
    watch.check();
    watch.check();
    // Quem vai decidir com o resultado espera a mesma leitura.
    const result = watch.read();
    expect(check).toHaveBeenCalledTimes(1);
    finish("denied");
    await expect(result).resolves.toBe("denied");
    watch.check();
    expect(check).toHaveBeenCalledTimes(2);
    watch.stop();
  });

  it("sem conexão não tenta; quando ela volta, confere", async () => {
    const check = reading();
    network.onLine = false;
    const { read, stop } = watchRoll(check, { everyMs: ROLL_REFRESH_MS });
    comeBack();
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS);
    await expect(read()).resolves.toBe("unreachable");
    expect(check).not.toHaveBeenCalled();
    network.onLine = true;
    windowEvents.dispatchEvent(new Event("online"));
    expect(check).toHaveBeenCalledOnce();
    stop();
    await settle();
    await expect(read()).resolves.toBe("unreachable");
    expect(check).toHaveBeenCalledOnce();
  });

  it("uma leitura por vez; a presa é cancelada no tempo-limite, e a que falha não impede a próxima", async () => {
    const signals: AbortSignal[] = [];
    const check = vi.fn(
      (signal: AbortSignal) =>
        new Promise<ReadResult>((_resolve, reject) => {
          signals.push(signal);
          signal.addEventListener("abort", () => reject(new Error("abort")));
        }),
    );
    const { read, stop } = watchRoll(check, { everyMs: null });
    comeBack();
    comeBack();
    const result = read();
    expect(check).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_TIMEOUT_MS);
    expect(signals[0]!.aborted).toBe(true);
    await expect(result).resolves.toBe("unreachable");
    comeBack();
    expect(check).toHaveBeenCalledTimes(2);
    // Sair da chamada cancela a leitura no ar.
    stop();
    expect(signals[1]!.aborted).toBe(true);
    await settle();
  });
});

describe("watchRoll: o que ficou parado sai depois da leitura que dá certo", () => {
  /** Marcações paradas numa lista tocada em `touched` (instante do relógio falso). */
  function parkedMarks(waiting = true) {
    const list = { waiting, touched: Number.NEGATIVE_INFINITY };
    const send = vi.fn(() => {});
    return {
      list,
      send,
      parked: {
        waiting: () => list.waiting,
        calmIn: () => list.touched + ROLL_CALM_MS - Date.now(),
        send,
      },
    };
  }

  it("um envio por leitura, sem depender do aviso de conexão do navegador; sem nada parado, nenhum", async () => {
    const { list, send, parked } = parkedMarks();
    const read = reading();
    const { stop } = watchRoll(read, { everyMs: ROLL_REFRESH_MS, parked });
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS);
    expect(send).toHaveBeenCalledTimes(2);
    list.waiting = false;
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS);
    expect(read).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenCalledTimes(2);
    stop();
  });

  it("nada sai depois de uma leitura que não valeu, nem com a chamada já fora da tela", async () => {
    for (const result of ["crossed", "refreshing", "denied", "unreachable"] as const) {
      const { send, parked } = parkedMarks();
      const { check, stop } = watchRoll(reading(result), { everyMs: null, parked });
      check();
      await settle();
      expect(send, result).not.toHaveBeenCalled();
      stop();
    }
    const { send, parked } = parkedMarks();
    const gone = watchRoll(reading(), { everyMs: null, parked });
    gone.check();
    gone.stop();
    await settle();
    expect(send).not.toHaveBeenCalled();
  });

  it("com toque na lista há menos de 3 segundos, nem lê: a leitura também tira falhas da tela, e as linhas sobem", async () => {
    const { list, send, parked } = parkedMarks();
    const read = reading();
    const { check, stop } = watchRoll(read, { everyMs: null, parked });
    list.touched = Date.now();
    await vi.advanceTimersByTimeAsync(1_000);
    check();
    await vi.advanceTimersByTimeAsync(1_000);
    list.touched = Date.now(); // outro toque, no meio da espera
    await vi.advanceTimersByTimeAsync(2_999);
    expect(read).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    // Sair da chamada no meio da espera: nada sai depois.
    list.touched = Date.now();
    check();
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(1);
    // Sem nada parado, o toque não segura a leitura: ela só mostra o que outra pessoa mudou.
    const saved = parkedMarks(false);
    saved.list.touched = Date.now();
    const other = watchRoll(read, { everyMs: null, parked: saved.parked });
    other.check();
    expect(read).toHaveBeenCalledTimes(2);
    other.stop();
  });

  it("com toque durante a leitura, nada sai: espera a pausa e lê de novo, também quando a tela a jogou fora", async () => {
    for (const first of ["shown", "crossed"] as const) {
      const { list, send, parked } = parkedMarks();
      const results: ReadResult[] = [first, "shown"];
      const read = vi.fn(
        () =>
          new Promise<ReadResult>((resolve) => setTimeout(() => resolve(results.shift()!), 500)),
      );
      const { check, stop } = watchRoll(read, { everyMs: null, parked });
      check();
      await vi.advanceTimersByTimeAsync(200);
      list.touched = Date.now();
      await vi.advanceTimersByTimeAsync(2_999);
      expect(read).toHaveBeenCalledTimes(1);
      expect(send).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(501);
      expect(read).toHaveBeenCalledTimes(2);
      expect(send).toHaveBeenCalledTimes(1);
      stop();
    }
  });
});

describe("watchRoll: a leitura lenta não libera o envio sozinho", () => {
  /** Leituras que demoram o que cada uma diz (ms), na ordem. */
  function slowReads(...times: number[]) {
    const send = vi.fn(() => {});
    const read = vi.fn(
      () => new Promise<ReadResult>((resolve) => setTimeout(() => resolve("shown"), times.shift())),
    );
    const parked = { waiting: () => true, calmIn: () => 0, send };
    return { read, send, watch: watchRoll(read, { everyMs: ROLL_REFRESH_MS, parked }) };
  }

  it("a que passou de 2 segundos mostra o que veio e lê de novo; a de agora libera", async () => {
    const { read, send, watch } = slowReads(9_000, 300);
    watch.check();
    await vi.advanceTimersByTimeAsync(9_000);
    // Antes: a marcação saía aqui, por cima do que outra pessoa marcou nesses 9 segundos.
    expect(send).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(send).toHaveBeenCalledTimes(1);
    watch.stop();
  });

  it("no limite, ainda vale; lenta outra vez, a internet é lenta assim, e a segunda libera", async () => {
    const edge = slowReads(ROLL_FRESH_MS);
    edge.watch.check();
    await vi.advanceTimersByTimeAsync(ROLL_FRESH_MS);
    expect(edge.send).toHaveBeenCalledTimes(1);
    edge.watch.stop();

    // No 3G lento, toda leitura leva pouco mais de 2 segundos.
    const { read, send, watch } = slowReads(2_060, 2_060);
    watch.check();
    await vi.advanceTimersByTimeAsync(2_060);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_060);
    // Antes: nada saía nunca, e a tela seguia dizendo que o envio recomeça sozinho.
    expect(read).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    watch.stop();
  });
});

describe("listTouches: a pausa conta do fim do toque", () => {
  it("3 segundos sem toque, tecla nem rolagem", async () => {
    const touches = listTouches();
    expect(touches.calmIn()).toBeLessThanOrEqual(0);
    touches.note();
    expect(touches.calmIn()).toBe(ROLL_CALM_MS);
    await vi.advanceTimersByTimeAsync(2_000);
    touches.scrolled(); // o embalo da rolagem
    await vi.advanceTimersByTimeAsync(1_000);
    expect(touches.calmIn()).toBe(2_000);
    let calm = false;
    void touches.calm().then(() => (calm = true));
    await vi.advanceTimersByTimeAsync(1_000);
    touches.note(); // outro toque, no meio da espera
    await vi.advanceTimersByTimeAsync(2_999);
    expect(calm).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(calm).toBe(true);
  });

  it("o que chega espera a pausa a partir da chegada, também sem toque nenhum antes: o dedo já pode estar a caminho", async () => {
    const touches = listTouches();
    const arrived = performance.now();
    expect(touches.calmIn()).toBeLessThanOrEqual(0);
    expect(touches.settlesIn(arrived)).toBe(ROLL_CALM_MS);
    await vi.advanceTimersByTimeAsync(1_000);
    touches.note();
    expect(touches.settlesIn(arrived)).toBe(ROLL_CALM_MS);
    await vi.advanceTimersByTimeAsync(ROLL_CALM_MS);
    expect(touches.settlesIn(arrived)).toBeLessThanOrEqual(0);
  });

  it("as linhas andaram sozinhas: por um instante, o toque que vinha para outro lugar não conta; o do próprio botão, sim", async () => {
    const touches = listTouches();
    const [ana, bia, aline] = [{}, {}, {}] as Element[];
    const spot = (top: number) => ({ left: 0, right: 100, top, bottom: top + 56 });
    // A Bia desceu, e a Ana ficou onde estava. A linha da Aline entrou agora.
    const before = new Map([
      [ana!, spot(100)],
      [bia!, spot(245)],
    ]);
    expect(touches.strays(bia!, 50, 400)).toBe(false);
    touches.jump(before);
    await vi.advanceTimersByTimeAsync(ROLL_JUMP_MS - 1);
    expect(touches.strays(bia!, 50, 400)).toBe(true);
    expect(touches.strays(aline!, 50, 260)).toBe(true);
    expect(touches.strays(ana!, 50, 130)).toBe(false);
    // Caiu fora dos botões, e o lugar era o da Bia: a pessoa precisa saber que não marcou.
    expect(touches.strays(null, 50, 260)).toBe(true);
    // Ali nunca houve botão: é um toque qualquer na tela.
    expect(touches.strays(null, 50, 200)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(touches.strays(bia!, 50, 400)).toBe(false);
  });

  it("o toque é de quando o dedo desce, e não de quando ele sobe", async () => {
    const touches = listTouches();
    const button = {} as Element;
    touches.jump(new Map());
    await vi.advanceTimersByTimeAsync(ROLL_JUMP_MS - 1);
    touches.press();
    await vi.advanceTimersByTimeAsync(80);
    // Antes: o dedo que desceu a tempo e subiu depois do limite marcava a turma inteira em "Marcar restantes".
    expect(touches.strays(button, 0, 0)).toBe(true);
    touches.press();
    expect(touches.strays(button, 0, 0)).toBe(false);
  });

  it("as linhas andaram duas vezes seguidas: o toque que vinha de antes da primeira também não conta", async () => {
    const touches = listTouches();
    const bia = {} as Element;
    const at = (top: number) => new Map([[bia, { left: 0, right: 100, top, bottom: top + 56 }]]);
    touches.jump(at(100));
    await vi.advanceTimersByTimeAsync(ROLL_JUMP_MS / 2);
    touches.jump(at(200));
    // No lugar de agora, que é o de depois da primeira vez.
    expect(touches.strays(bia, 50, 230)).toBe(true);
    await vi.advanceTimersByTimeAsync(ROLL_JUMP_MS / 2);
    expect(touches.strays(bia, 50, 230)).toBe(false);
    expect(touches.strays(bia, 50, 130)).toBe(true);
  });

  it("sabe se a pessoa voltou à lista depois de um instante; a rolagem que a própria tela provoca não conta", async () => {
    const touches = listTouches();
    touches.note();
    const asked = performance.now();
    await vi.advanceTimersByTimeAsync(100);
    touches.scrolled();
    // Nem o toque de novo no botão que ainda lê: ela tem pressa, e não voltou a marcar.
    touches.note(true);
    touches.hold(0, true);
    expect(touches.since(asked)).toBe(false);
    expect(touches.calmIn()).toBe(ROLL_CALM_MS);
    touches.hold(1);
    expect(touches.since(asked)).toBe(true);
  });

  it("com o dedo na lista, ela não está parada; a pausa começa quando ele sobe", async () => {
    const touches = listTouches();
    touches.hold(1);
    await vi.advanceTimersByTimeAsync(5_000);
    // Antes: contava do começo do toque, e o envio saía com o dedo na tela.
    expect(touches.calmIn()).toBe(ROLL_CALM_MS);
    touches.hold(0);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(touches.calmIn()).toBe(1);
  });

  it("outra chamada na tela começa parada, também com o dedo que a de antes não viu subir", () => {
    const touches = listTouches();
    touches.hold(1);
    touches.jump(new Map());
    expect(touches.calmIn()).toBe(ROLL_CALM_MS);
    touches.reset();
    expect(touches.calmIn()).toBeLessThanOrEqual(0);
    expect(touches.strays({} as Element, 0, 0)).toBe(false);
    expect(touches.since(Number.NEGATIVE_INFINITY)).toBe(false);
  });

  it("o dedo que não avisou que subiu (o botão saiu da tela debaixo dele) não segura o envio para sempre", async () => {
    const touches = listTouches();
    touches.hold(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(touches.calmIn()).toBe(ROLL_CALM_MS);
    await vi.advanceTimersByTimeAsync(1);
    expect(touches.calmIn()).toBeLessThanOrEqual(0);
  });
});

describe("readWhenIdle: um botão lê o banco com a fila vazia", () => {
  it("espera a fila, lê de novo se a leitura cruzou com um toque, e desiste depois de 3", async () => {
    const steps: string[] = [];
    const idle = async () => void steps.push("fila");
    const results: ReadResult[] = ["crossed", "shown", "denied"];
    const read = async () => {
      steps.push("lê");
      return results.shift() ?? "crossed";
    };
    await expect(readWhenIdle(read, idle)).resolves.toBe("shown");
    expect(steps).toEqual(["fila", "lê", "fila", "lê"]);
    await expect(readWhenIdle(read, idle)).resolves.toBe("denied");
    steps.length = 0;
    await expect(readWhenIdle(read, idle)).resolves.toBe("crossed");
    expect(steps).toHaveLength(6);
  });

  it("Tentar todas espera a pessoa parar de marcar, e não desiste calado depois de 3 leituras", async () => {
    let left = 5;
    const read = async (): Promise<ReadResult> => (left-- > 0 ? "crossed" : "shown");
    await expect(readWhenIdle(read, async () => {}, { attempts: RETRY_ATTEMPTS })).resolves.toBe(
      "shown",
    );
  });
});

describe("readWhenIdle: a leitura que demorou", () => {
  it.each<[string, [ReadResult, boolean][], ReadResult, number]>([
    ["rápida: basta uma", [["shown", false]], "shown", 1],
    [
      "lenta: lê de novo",
      [
        ["shown", true],
        ["shown", false],
      ],
      "shown",
      2,
    ],
    [
      "duas lentas seguidas valem: a internet é assim",
      [
        ["shown", true],
        ["shown", true],
      ],
      "shown",
      2,
    ],
    [
      "a segunda sem resposta não deixa mandar pela primeira",
      [
        ["shown", true],
        ["unreachable", false],
      ],
      "unreachable",
      2,
    ],
    ["negada não se repete, mesmo lenta", [["denied", true]], "denied", 1],
  ])("%s", async (_, reads, expected, count) => {
    let done = 0;
    const read = async () => reads[done++]![0];
    const wasSlow = () => reads[done - 1]![1];
    await expect(readWhenIdle(read, async () => {}, { wasSlow })).resolves.toBe(expected);
    expect(done).toBe(count);
  });
});

describe("rollIsQuiet: com marcação a caminho, a tela não busca o banco", () => {
  const start = initRollState(groupsWith(null), { renderedAt: 1_000 });
  const entries = [{ studentId: ana(null).studentId, status: "present" as const, request: 1 }];
  const pending = rollReducer(start, { type: "request", request: 1, entries });

  it("parada, salva ou com falha que já terminou: pode", () => {
    expect(rollIsQuiet(start)).toBe(true);
    const resolve = (result: { ok: true; saved: number } | { ok: false; error: string }) =>
      rollReducer(pending, { type: "resolve", entries, result });
    expect(rollIsQuiet(resolve({ ok: true, saved: 1 }))).toBe(true);
    expect(rollIsQuiet(resolve({ ok: false, error: NETWORK_ERROR }))).toBe(true);
  });

  it("a caminho: não", () => {
    expect(rollIsQuiet(pending)).toBe(false);
  });
});

describe("fetchRollSnapshot", () => {
  const signal = new AbortController().signal;
  const snapshot = {
    userId: "u",
    renderedAt: 2_000,
    status: "open",
    changedAt: "2026-12-22T21:55:00.000000+00:00",
    groups: groupsWith("absent"),
  };
  const answer = (body: unknown, status = 200) => {
    const mock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", mock);
    return mock;
  };

  it("o retrato lido troca Presente por Falta na tela, e tocar em Presente volta a gravar", async () => {
    const mock = answer(snapshot);
    const read = (await fetchRollSnapshot("academia-demo", SESSION, "u", signal)) as RollSnapshot;
    expect(mock).toHaveBeenCalledWith(`/app/academia-demo/attendance/${SESSION}/marks`, {
      headers: { "x-roll-user": "u" },
      credentials: "same-origin",
      cache: "no-store",
      redirect: "manual",
      signal,
    });
    const id = ana(null).studentId;
    const before: RollState = initRollState(groupsWith("present"), { renderedAt: 1_000 });
    expect(markTapAction(before.rows[id]!, "present")).toBe("none");
    const after = rollReducer(before, {
      type: "rebase",
      groups: read.groups,
      renderedAt: read.renderedAt,
    });
    expect(after.rows[id]).toMatchObject({ shown: "absent", saved: "absent", sync: "idle" });
    expect(markTapAction(after.rows[id]!, "present")).toBe("send");
  });

  it("com uma marcação mais velha sem resposta, pede também o relógio da aba", async () => {
    const tab = "bbbbbbbb-0000-4000-8000-000000000001";
    const clock = { [ana(null).studentId]: 12 };
    const mock = answer({ ...snapshot, clock });
    const read = await fetchRollSnapshot("academia-demo", SESSION, "u", signal, tab);
    expect(mock).toHaveBeenCalledWith(
      `/app/academia-demo/attendance/${SESSION}/marks?tab=${tab}`,
      expect.anything(),
    );
    expect(read).toEqual({ ...snapshot, clock });
  });

  it("sem sessão (a resposta manda para o login), sem acesso, ou com a sessão de outro usuário na aba: não vale, e diz por quê", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ type: "opaqueredirect", status: 0, ok: false })),
    );
    const denied = () => fetchRollSnapshot("a", SESSION, "u", signal);
    await expect(denied()).resolves.toBe("signed_out");
    // Antes: os três casos eram "sua sessão expirou".
    for (const [status, why] of [
      [401, "signed_out"],
      [403, "no_access"],
      [404, "no_access"],
      // A outra conta nem é desta academia: o servidor diz que é outra, e não que o acesso acabou.
      [409, "other_account"],
    ] as const) {
      answer(null, status);
      await expect(denied()).resolves.toBe(why);
    }
    answer({ ...snapshot, userId: "outro" });
    await expect(denied()).resolves.toBe("other_account");
  });

  it("erro do servidor ou resposta fora do formato: rejeita, e a tela fica como está", async () => {
    answer(snapshot, 500);
    await expect(fetchRollSnapshot("a", SESSION, "u", signal)).rejects.toThrow();
    for (const body of [null, {}, { ...snapshot, groups: { main: [] } }]) {
      answer(body);
      await expect(fetchRollSnapshot("a", SESSION, "u", signal)).rejects.toThrow();
    }
  });
});
