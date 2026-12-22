import { afterEach, describe, expect, it, vi } from "vitest";

import { whenOnline } from "@/components/classes/when-online";

// Sair da chamada sem conexão: o router.refresh() da saída recarregaria a aba, e a memória dela se
// perderia com as marcações que ainda não foram salvas. Aqui, um navegador de mentira.

function browser(onLine: boolean | undefined) {
  const window = new EventTarget();
  vi.stubGlobal("window", window);
  vi.stubGlobal("navigator", { onLine });
  return { connect: () => window.dispatchEvent(new Event("online")) };
}

afterEach(() => vi.unstubAllGlobals());

describe("whenOnline", () => {
  it("com conexão, roda na hora, e só uma vez", () => {
    const run = vi.fn();
    const { connect } = browser(true);
    whenOnline(run);
    expect(run).toHaveBeenCalledOnce();
    connect();
    expect(run).toHaveBeenCalledOnce();
  });

  it("sem conexão, espera ela voltar, e roda uma vez", () => {
    const run = vi.fn();
    const { connect } = browser(false);
    whenOnline(run);
    expect(run).not.toHaveBeenCalled();
    connect();
    expect(run).toHaveBeenCalledOnce();
    connect();
    expect(run).toHaveBeenCalledOnce();
  });

  it("navegador que não diz se há conexão: roda na hora, como antes", () => {
    const run = vi.fn();
    browser(undefined);
    whenOnline(run);
    expect(run).toHaveBeenCalledOnce();
  });
});
