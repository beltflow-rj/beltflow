import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchRollSnapshot,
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

describe("watchRoll", () => {
  it("confere ao voltar para a aba, e não ao sair dela", async () => {
    const check = vi.fn(async () => {});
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
    const check = vi.fn(async () => {});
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
    let finish = () => {};
    const check = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const watch = watchRoll(check, { everyMs: null });
    watch.check();
    watch.check();
    expect(check).toHaveBeenCalledTimes(1);
    finish();
    await settle();
    watch.check();
    expect(check).toHaveBeenCalledTimes(2);
    watch.stop();
  });

  it("sem conexão não tenta; quando ela volta, confere", async () => {
    const check = vi.fn(async () => {});
    network.onLine = false;
    const { stop } = watchRoll(check, { everyMs: ROLL_REFRESH_MS, now: true });
    comeBack();
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_MS);
    expect(check).not.toHaveBeenCalled();
    network.onLine = true;
    windowEvents.dispatchEvent(new Event("online"));
    expect(check).toHaveBeenCalledOnce();
    stop();
  });

  it("uma leitura por vez; a presa é cancelada no tempo-limite, e a que falha não impede a próxima", async () => {
    const signals: AbortSignal[] = [];
    const check = vi.fn(
      (signal: AbortSignal) =>
        new Promise<void>((_resolve, reject) => {
          signals.push(signal);
          signal.addEventListener("abort", () => reject(new Error("abort")));
        }),
    );
    const { stop } = watchRoll(check, { everyMs: null });
    comeBack();
    comeBack();
    expect(check).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(ROLL_REFRESH_TIMEOUT_MS);
    expect(signals[0]!.aborted).toBe(true);
    comeBack();
    expect(check).toHaveBeenCalledTimes(2);
    // Sair da chamada cancela a leitura no ar.
    stop();
    expect(signals[1]!.aborted).toBe(true);
    await settle();
  });
});

describe("rollIsQuiet: com marcação a caminho ou presa, a tela não busca o banco", () => {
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

  it("a caminho, ou no ar depois do tempo-limite: não", () => {
    expect(rollIsQuiet(pending)).toBe(false);
    expect(rollIsQuiet(rollReducer(pending, { type: "hang", entries }))).toBe(false);
  });
});

describe("fetchRollSnapshot", () => {
  const signal = new AbortController().signal;
  const snapshot = {
    userId: "u",
    renderedAt: 2_000,
    status: "open",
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
      redirect: "error",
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

  it("sem acesso, ou com a sessão de outro usuário na aba: não vale", async () => {
    answer(null, 404);
    await expect(fetchRollSnapshot("a", SESSION, "u", signal)).resolves.toBeNull();
    answer({ ...snapshot, userId: "outro" });
    await expect(fetchRollSnapshot("a", SESSION, "u", signal)).resolves.toBeNull();
  });

  it("resposta fora do formato: rejeita, e a tela fica como está", async () => {
    for (const body of [null, {}, { ...snapshot, groups: { main: [] } }]) {
      answer(body);
      await expect(fetchRollSnapshot("a", SESSION, "u", signal)).rejects.toThrow();
    }
  });
});
