import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchRollSnapshot,
  type ReadResult,
  readWhenIdle,
  ROLL_CALM_MS,
  ROLL_FRESH_MS,
  ROLL_REFRESH_MS,
  ROLL_REFRESH_TIMEOUT_MS,
  rollIsQuiet,
  watchRoll,
} from "@/components/classes/roll-refresh";
import {
  initRollState,
  markTapAction,
  NETWORK_ERROR,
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

  it("com toque durante a leitura, nada sai: espera a pausa e lê de novo", async () => {
    const { list, send, parked } = parkedMarks();
    const read = vi.fn(
      () => new Promise<ReadResult>((resolve) => setTimeout(() => resolve("shown"), 500)),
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

  it("no limite, ainda vale; lenta outra vez, o envio fica para a próxima conferência", async () => {
    const edge = slowReads(ROLL_FRESH_MS);
    edge.watch.check();
    await vi.advanceTimersByTimeAsync(ROLL_FRESH_MS);
    expect(edge.send).toHaveBeenCalledTimes(1);
    edge.watch.stop();

    const { read, send, watch } = slowReads(2_001, 5_000, 200);
    watch.check();
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS - 1);
    expect(read).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(201);
    expect(read).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenCalledTimes(1);
    watch.stop();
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
    const read = await fetchRollSnapshot("academia-demo", SESSION, "u", signal);
    expect(mock).toHaveBeenCalledWith(`/app/academia-demo/attendance/${SESSION}/marks`, {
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
      groups: read!.groups,
      renderedAt: read!.renderedAt,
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
    expect(read!.clock).toEqual(clock);
  });

  it("sem sessão (a resposta manda para o login), sem acesso, ou com a sessão de outro usuário na aba: não vale", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ type: "opaqueredirect", status: 0, ok: false })),
    );
    await expect(fetchRollSnapshot("a", SESSION, "u", signal)).resolves.toBeNull();
    for (const status of [401, 403, 404]) {
      answer(null, status);
      await expect(fetchRollSnapshot("a", SESSION, "u", signal)).resolves.toBeNull();
    }
    answer({ ...snapshot, userId: "outro" });
    await expect(fetchRollSnapshot("a", SESSION, "u", signal)).resolves.toBeNull();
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
