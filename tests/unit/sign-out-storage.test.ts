import { describe, expect, it } from "vitest";

import { clearRollStorage } from "@/components/app/sign-out-form";
import { saveDraft } from "@/lib/finance/batch-draft";

// SEC-AO-01: o "Sair" apaga o que a chamada guardou na aba (id de aba e fila com nomes de alunos
// avulsos) e as marcas de "Registrar vários pagamentos", e só isso.
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

describe("clearRollStorage", () => {
  it("apaga as chaves da chamada e dos pagamentos e mantém o resto", () => {
    const storage = new MemoryStorage();
    storage.setItem("beltflow.roll-tab.v1.user-a", "tab");
    storage.setItem("beltflow.roll-queue.v1.user-a.session", '[{"dropIn":{"fullName":"Aluno"}}]');
    saveDraft(
      storage,
      { userId: "user-a", academyId: "a" },
      { paidOn: "2027-03-10", method: "pix", marks: [], requestId: null },
    );
    expect(storage.length).toBe(3);
    storage.setItem("outra.coisa", "fica");
    clearRollStorage(storage);
    expect(storage.length).toBe(1);
    expect(storage.getItem("outra.coisa")).toBe("fica");
  });

  it("sem armazenamento não quebra", () => {
    expect(() => clearRollStorage(undefined)).not.toThrow();
  });
});
