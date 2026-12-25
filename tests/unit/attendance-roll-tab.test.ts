import { describe, expect, it } from "vitest";

import {
  loadQueue,
  newTabId,
  newTap,
  nextSeq,
  type PersistedMark,
  purgeOtherUsers,
  QUEUE_MAX_AGE_MS,
  readTab,
  type RollStorage,
  savedQueues,
  saveQueue,
  writeTab,
} from "@/components/classes/roll-tab";

// Aba da chamada (roll-tab.ts): id de aba e seq por usuário, e a fila guardada no sessionStorage.

class MemoryStorage implements RollStorage {
  map = new Map<string, string>();
  failWrites = false;
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new DOMException("cheio", "QuotaExceededError");
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

const USER_A = "dddddddd-0000-4000-8000-00000000000a";
const USER_B = "dddddddd-0000-4000-8000-00000000000b";
const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const SESSION_2 = "eeeeeeee-0000-4000-8000-000000000002";
const ANA = "aaaaaaaa-0000-4000-8000-000000000004";
const BIA = "aaaaaaaa-0000-4000-8000-000000000007";
const T0 = Date.parse("2026-12-19T10:00:00Z");
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("id de aba", () => {
  it("é um UUID v4 novo a cada chamada, também sem crypto.randomUUID (http fora de localhost)", () => {
    const a = newTabId();
    const b = newTabId();
    expect(a).toMatch(UUID_V4);
    expect(b).not.toBe(a);
    const original = globalThis.crypto.randomUUID;
    try {
      Object.defineProperty(globalThis.crypto, "randomUUID", {
        value: undefined,
        configurable: true,
      });
      const fallback = newTabId();
      expect(fallback).toMatch(UUID_V4);
      expect(fallback).not.toBe(newTabId());
    } finally {
      Object.defineProperty(globalThis.crypto, "randomUUID", {
        value: original,
        configurable: true,
      });
    }
  });

  it("guardado por usuário; defeituoso conta como nada guardado", () => {
    const storage = new MemoryStorage();
    expect(readTab(storage, USER_A)).toBeNull();
    const tabId = newTabId();
    writeTab(storage, USER_A, { tabId, seq: 42 });
    expect(readTab(storage, USER_A)).toEqual({ tabId, seq: 42 });
    expect(readTab(storage, USER_B)).toBeNull();
    for (const raw of [
      "{",
      JSON.stringify({ tabId: "nao-e-uuid", seq: 1 }),
      JSON.stringify({ tabId, seq: -1 }),
      JSON.stringify({ tabId, seq: 1.5 }),
      JSON.stringify({ tabId }),
      "null",
    ]) {
      storage.map.set(`beltflow.roll-tab.v1.${USER_A}`, raw);
      expect(readTab(storage, USER_A), raw).toBeNull();
    }
    expect(readTab(null, USER_A)).toBeNull();
  });

  it("armazenamento fora do ar (cota cheia, modo privado): nada quebra", () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    expect(() => writeTab(storage, USER_A, { tabId: newTabId(), seq: 1 })).not.toThrow();
    expect(() =>
      saveQueue(storage, USER_A, SESSION, [{ studentId: ANA, status: "absent", seq: 1 }], T0),
    ).not.toThrow();
    expect(storage.map.size).toBe(0);
  });
});

describe("seq", () => {
  it("só cresce, e fica no mínimo no relógio do aparelho (duas abas duplicadas não empatam)", () => {
    expect(nextSeq(0, 0)).toBe(1);
    expect(nextSeq(5, 0)).toBe(6);
    expect(nextSeq(5, T0)).toBe(T0);
    expect(nextSeq(T0, T0)).toBe(T0 + 1);
    // O relógio voltou: continua crescendo a partir do último.
    expect(nextSeq(T0 + 10, T0 - 60_000)).toBe(T0 + 11);
    expect(nextSeq(0, T0 + 0.7)).toBe(T0);
  });
});

describe("fila guardada", () => {
  const marks: PersistedMark[] = [
    { studentId: ANA, status: "absent", seq: 7 },
    {
      studentId: BIA,
      status: null,
      seq: 9,
      dropIn: { fullName: "Bia (fictício)", registrationNumber: 7, minor: true },
    },
  ];

  it("guarda e lê por usuário e aula; vazia apaga", () => {
    const storage = new MemoryStorage();
    saveQueue(storage, USER_A, SESSION, marks, T0);
    expect(loadQueue(storage, USER_A, SESSION, T0)).toEqual(marks);
    expect(loadQueue(storage, USER_B, SESSION, T0)).toEqual([]);
    expect(loadQueue(storage, USER_A, SESSION_2, T0)).toEqual([]);
    saveQueue(storage, USER_A, SESSION, [], T0);
    expect(storage.map.size).toBe(0);
  });

  it("vencida (mais de 12 h) não sai, e é apagada", () => {
    const storage = new MemoryStorage();
    saveQueue(storage, USER_A, SESSION, marks, T0);
    expect(loadQueue(storage, USER_A, SESSION, T0 + QUEUE_MAX_AGE_MS)).toEqual(marks);
    expect(loadQueue(storage, USER_A, SESSION, T0 + QUEUE_MAX_AGE_MS + 1)).toEqual([]);
    expect(storage.map.size).toBe(0);
  });

  it("marcação com defeito fica de fora; um aluno aparece uma vez (vale o maior seq)", () => {
    const storage = new MemoryStorage();
    storage.map.set(
      `beltflow.roll-queue.v1.${USER_A}.${SESSION}`,
      JSON.stringify({
        savedAt: T0,
        marks: [
          { studentId: ANA, status: "absent", seq: 3 },
          { studentId: ANA, status: "present", seq: 8 },
          { studentId: ANA, status: "excused", seq: 5 },
          { studentId: "x", status: "absent", seq: 1 },
          { studentId: BIA, status: "late", seq: 1 },
          { studentId: BIA, status: "absent", seq: 0 },
          { studentId: BIA, status: "absent", seq: "2" },
          { studentId: BIA, status: "absent", seq: 4, dropIn: { fullName: 1 } },
        ],
      }),
    );
    expect(loadQueue(storage, USER_A, SESSION, T0)).toEqual([
      { studentId: ANA, status: "present", seq: 8 },
      { studentId: BIA, status: "absent", seq: 4 },
    ]);
    storage.map.set(`beltflow.roll-queue.v1.${USER_A}.${SESSION}`, "{nao-e-json");
    expect(loadQueue(storage, USER_A, SESSION, T0)).toEqual([]);
  });
});

describe("o toque de cada marcação (a trava do envio sozinho)", () => {
  const seen = { studentId: ANA, status: "present" as const, seq: 7 };

  it("guarda o que o banco tinha e as marcações do aluno ainda sem resposta; a mesma de novo não se conta", () => {
    expect(newTap("excused", undefined, 1)).toEqual({ before: "excused", mine: [] });
    const first = { ...seen, tap: newTap(null, undefined, 7) };
    const second = newTap(null, first, 8);
    expect(second).toEqual({ before: null, mine: [{ status: "present", seq: 7 }] });
    const third = newTap("absent", { studentId: ANA, status: null, seq: 8, tap: second }, 9);
    expect(third).toEqual({
      before: "absent",
      mine: [
        { status: "present", seq: 7 },
        { status: null, seq: 8 },
      ],
    });
    // "Tentar de novo" (o mesmo seq): as mais velhas continuam, e ela não vira uma mais velha.
    expect(newTap("excused", { ...seen, seq: 8, tap: second }, 8)).toEqual({
      before: "excused",
      mine: [{ status: "present", seq: 7 }],
    });
  });

  it("muitos toques seguidos no mesmo aluno: ficam os mais novos", () => {
    let mark: PersistedMark | undefined;
    for (let seq = 1; seq <= 40; seq += 1)
      mark = { studentId: ANA, status: "absent", seq, tap: newTap(null, mark, seq) };
    expect(mark!.tap!.mine).toHaveLength(20);
    expect(mark!.tap!.mine.at(-1)).toEqual({ status: "absent", seq: 39 });
  });

  it("vai e volta na fila guardada; com defeito, a marcação fica sem ele e não sai sozinha", () => {
    const storage = new MemoryStorage();
    const mark: PersistedMark = {
      ...seen,
      tap: { before: null, mine: [{ status: "absent", seq: 3 }] },
    };
    saveQueue(storage, USER_A, SESSION, [mark], T0);
    expect(loadQueue(storage, USER_A, SESSION, T0)).toEqual([mark]);
    for (const tap of [
      undefined,
      null,
      {},
      { before: "late", mine: [] },
      { before: null },
      { before: null, mine: [{ status: "present", seq: 0 }] },
      { before: null, mine: ["present"] },
    ]) {
      storage.map.set(
        `beltflow.roll-queue.v1.${USER_A}.${SESSION}`,
        JSON.stringify({ savedAt: T0, marks: [{ ...seen, tap }] }),
      );
      expect(loadQueue(storage, USER_A, SESSION, T0), JSON.stringify(tap)).toEqual([seen]);
    }
  });
});

describe("filas guardadas para o aviso", () => {
  const label = {
    slug: "academia-demo",
    title: "Treino livre, 18/12",
    startTime: "07:00",
    endTime: "08:00",
  };
  const marks: PersistedMark[] = [
    { studentId: ANA, status: "absent", seq: 7 },
    { studentId: BIA, status: null, seq: 9 },
  ];

  it("diz de quem, de qual chamada e quantas são, sem apagar nada", () => {
    const storage = new MemoryStorage();
    writeTab(storage, USER_A, { tabId: newTabId(), seq: 9 });
    saveQueue(storage, USER_A, SESSION, marks, T0, label);
    saveQueue(storage, USER_B, SESSION_2, marks.slice(0, 1), T0, label);
    storage.map.set("outra.coisa", "{}");
    const before = new Map(storage.map);
    expect(savedQueues(storage, T0 + QUEUE_MAX_AGE_MS)).toEqual([
      { userId: USER_A, sessionId: SESSION, label, marks: 2 },
      { userId: USER_B, sessionId: SESSION_2, label, marks: 1 },
    ]);
    expect(savedQueues(storage, T0 + QUEUE_MAX_AGE_MS + 1)).toEqual([]);
    expect(storage.map).toEqual(before);
    // O rótulo não atrapalha o reenvio.
    expect(loadQueue(storage, USER_A, SESSION, T0)).toEqual(marks);
  });

  it("sem rótulo, com defeito, sem marcação que sirva ou sem armazenamento: fica de fora", () => {
    const storage = new MemoryStorage();
    const key = `beltflow.roll-queue.v1.${USER_A}.${SESSION}`;
    const queue = { savedAt: T0, label, marks };
    storage.map.set(key, JSON.stringify(queue));
    expect(savedQueues(storage, T0)).toHaveLength(1);
    for (const raw of [
      JSON.stringify({ ...queue, label: undefined }),
      JSON.stringify({ ...queue, label: { ...label, title: 7 } }),
      JSON.stringify({ ...queue, marks: [{ studentId: "x", status: "absent", seq: 1 }] }),
      JSON.stringify({ ...queue, savedAt: "ontem" }),
      "null",
      "{nao-e-json",
    ]) {
      storage.map.set(key, raw);
      expect(savedQueues(storage, T0), raw).toEqual([]);
    }
    storage.map.clear();
    storage.map.set(`beltflow.roll-queue.v1.${USER_A}.nao-e-uuid`, JSON.stringify(queue));
    expect(savedQueues(storage, T0)).toEqual([]);
    expect(savedQueues(null, T0)).toEqual([]);
  });
});

describe("outra conta na mesma aba", () => {
  it("apaga o id de aba e as filas de outras contas, e só elas", () => {
    const storage = new MemoryStorage();
    writeTab(storage, USER_A, { tabId: newTabId(), seq: 3 });
    writeTab(storage, USER_B, { tabId: newTabId(), seq: 9 });
    saveQueue(storage, USER_A, SESSION, [{ studentId: ANA, status: "absent", seq: 3 }], T0);
    saveQueue(storage, USER_A, SESSION_2, [{ studentId: ANA, status: "absent", seq: 2 }], T0);
    saveQueue(storage, USER_B, SESSION, [{ studentId: BIA, status: "present", seq: 9 }], T0);
    storage.map.set("outra.coisa", "fica");
    purgeOtherUsers(storage, USER_B);
    expect([...storage.map.keys()].sort()).toEqual(
      [
        "outra.coisa",
        `beltflow.roll-tab.v1.${USER_B}`,
        `beltflow.roll-queue.v1.${USER_B}.${SESSION}`,
      ].sort(),
    );
    expect(() => purgeOtherUsers(null, USER_A)).not.toThrow();
  });
});
