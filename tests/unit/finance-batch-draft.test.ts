import { describe, expect, it } from "vitest";

import { type BatchDraft, DRAFT_MAX_AGE_MS, loadDraft, saveDraft } from "@/lib/finance/batch-draft";

// O que "Registrar vários pagamentos" guarda na aba (src/lib/finance/batch-draft.ts). Na tela:
// finance-batch-payments-ui.test.ts; no navegador, tests/e2e/batch-payments.spec.ts.

const OWNER = { userId: "u1", academyId: "a1" };
const KEY = "beltflow.batch-payments.v1.u1.a1";
const draft: BatchDraft = {
  ...{ paidOn: "2027-03-10", method: "pix", requestId: null },
  marks: [{ id: "i1", version: "v1" }],
};
function memory(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe("as marcas guardadas na aba", () => {
  it("valem 12 horas da última mudança: abrir a tela de novo não conta como mudança", () => {
    const tab = memory();
    saveDraft(tab, OWNER, draft, 1000);
    saveDraft(tab, OWNER, { ...draft }, 9000);
    expect(loadDraft(tab, OWNER, 1000 + DRAFT_MAX_AGE_MS)).toEqual(draft);
    expect(loadDraft(tab, OWNER, 1001 + DRAFT_MAX_AGE_MS)).toBeNull();
    expect(tab.data.size).toBe(0);
  });

  it("sem marcas e sem data, não sobra nada", () => {
    const tab = memory();
    saveDraft(tab, OWNER, draft);
    saveDraft(tab, OWNER, { ...draft, paidOn: "", marks: [] });
    expect(tab.data.size).toBe(0);
  });

  it("o de outra conta sai da aba; o da mesma conta em outra academia fica", () => {
    const tab = memory();
    saveDraft(tab, { ...OWNER, userId: "u2" }, draft);
    saveDraft(tab, { ...OWNER, academyId: "a2" }, draft);
    expect(loadDraft(tab, OWNER)).toBeNull();
    expect([...tab.data.keys()]).toEqual(["beltflow.batch-payments.v1.u1.a2"]);
  });

  it.each(["{", "null", "[]", '{"savedAt":1}', '{"savedAt":9e15,"draft":{"paidOn":1}}'])(
    "estragado (%s): nada, sem quebrar",
    (value) => {
      expect(loadDraft(memory({ [KEY]: value }), OWNER)).toBeNull();
    },
  );

  it("sem armazenamento, ou com ele cheio, a tela segue", () => {
    expect(loadDraft(null, OWNER)).toBeNull();
    const full = Object.assign(memory(), {
      setItem() {
        throw new Error("QuotaExceededError");
      },
    });
    expect(() => saveDraft(full, OWNER, draft)).not.toThrow();
  });
});
