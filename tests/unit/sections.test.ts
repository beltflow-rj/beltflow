import { notFound } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";

import { emptySection, loadSection } from "@/lib/sections";

// Ficha do aluno: "Frequência" e "Turmas" falham sozinhas, sem derrubar a página (revisão de
// segurança da Sprint 03, F3).
describe("loadSection", () => {
  afterEach(() => vi.restoreAllMocks());

  it("devolve o valor quando a seção carrega", async () => {
    expect(await loadSection(Promise.resolve({ rate: 87 }))).toEqual({
      ok: true,
      value: { rate: 87 },
    });
    expect(await loadSection(Promise.resolve(null))).toEqual({ ok: true, value: null });
  });

  it("erro da seção vira { ok: false } (a página continua) e vai para o log do servidor", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await loadSection(
      Promise.reject(new Error("Falha ao carregar a frequência do aluno.")),
    );
    expect(failed).toEqual({ ok: false });
    expect(log).toHaveBeenCalledWith(
      "Seção indisponível:",
      "Falha ao carregar a frequência do aluno.",
    );
  });

  it("os sinais do Next (notFound, redirect) não são engolidos", async () => {
    const signal = (() => {
      try {
        notFound();
      } catch (error) {
        return error;
      }
    })();
    await expect(loadSection(Promise.reject(signal))).rejects.toBe(signal);
  });

  it("seção vazia para quem não a usa", async () => {
    expect(await emptySection([])).toEqual({ ok: true, value: [] });
  });
});
