import { describe, expect, it } from "vitest";

import { clearRollStorage } from "@/components/app/sign-out-form";

// SEC-AO-01: o "Sair" apaga o que a chamada guardou na aba (id de aba e fila com nomes de alunos
// avulsos), e só isso.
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
  it("apaga as chaves da chamada e mantém o resto", () => {
    const storage = new MemoryStorage();
    storage.setItem("beltflow.roll-tab.v1.user-a", "tab");
    storage.setItem("beltflow.roll-queue.v1.user-a.session", '[{"dropIn":{"fullName":"Aluno"}}]');
    storage.setItem("outra.coisa", "fica");
    clearRollStorage(storage);
    expect(storage.length).toBe(1);
    expect(storage.getItem("outra.coisa")).toBe("fica");
  });

  it("sem armazenamento não quebra", () => {
    expect(() => clearRollStorage(undefined)).not.toThrow();
  });
});
