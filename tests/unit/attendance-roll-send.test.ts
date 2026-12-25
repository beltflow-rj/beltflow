import { afterEach, describe, expect, it, vi } from "vitest";

import {
  marksPath,
  parseMarksResponse,
  postMarks,
  SEARCH_TIMEOUT_MS,
  searchDropIns,
} from "@/components/classes/roll-send";

// Caminhos próprios da chamada no navegador (roll-send.ts): as marcações e a busca de avulso.

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const USER = "dddddddd-0000-4000-8000-00000000000a";
const TAB = "bbbbbbbb-0000-4000-8000-000000000001";
const ANA = "aaaaaaaa-0000-4000-8000-000000000004";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resposta do caminho próprio", () => {
  it("aceita só o formato da gravação (sucesso ou recusa)", () => {
    expect(parseMarksResponse({ ok: true, saved: 1, at: 5 })).toEqual({
      ok: true,
      saved: 1,
      at: 5,
    });
    expect(parseMarksResponse({ ok: true, saved: 0 })).toEqual({ ok: true, saved: 0 });
    expect(
      parseMarksResponse({ ok: false, error: "Prazo.", code: "correction_window_expired" }),
    ).toEqual({
      ok: false,
      error: "Prazo.",
      code: "correction_window_expired",
    });
    expect(parseMarksResponse({ ok: false, error: "Erro." })).toEqual({
      ok: false,
      error: "Erro.",
    });
    // Campos estranhos não passam adiante.
    expect(parseMarksResponse({ ok: true, saved: 2, at: "x", extra: 1 })).toEqual({
      ok: true,
      saved: 2,
    });
  });

  it("qualquer outra coisa é erro (a fila trata como sem resposta), nunca sucesso", () => {
    for (const body of [
      null,
      "ok",
      1,
      {},
      { ok: true },
      { ok: true, saved: "1" },
      { ok: false },
      { ok: "true", saved: 1 },
    ]) {
      expect(() => parseMarksResponse(body), JSON.stringify(body)).toThrow();
    }
  });
});

describe("postMarks", () => {
  const marks = [{ studentId: ANA, status: "absent" as const, tabId: TAB, seq: 12 }];
  const { signal } = new AbortController();

  it("manda JSON na mesma origem, sem cache e sem seguir redirecionamento, com o usuário e as marcações", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: true, saved: 1, at: 9 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(postMarks("academia-demo", SESSION, USER, marks, signal)).resolves.toEqual({
      ok: true,
      saved: 1,
      at: 9,
    });
    expect(marksPath("academia-demo", SESSION)).toBe(
      `/app/academia-demo/attendance/${SESSION}/marks`,
    );
    expect(fetchMock).toHaveBeenCalledWith(`/app/academia-demo/attendance/${SESSION}/marks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER, entries: marks }),
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal,
    });
  });

  it("página de erro, redirecionamento ou rede fora: rejeita", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>erro</html>", { status: 500 })),
    );
    await expect(postMarks("academia-demo", SESSION, USER, marks, signal)).rejects.toThrow();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))),
    );
    await expect(postMarks("academia-demo", SESSION, USER, marks, signal)).rejects.toThrow();
  });
});

describe("searchDropIns", () => {
  const gil = { id: "g", fullName: "Gil (fictício)", registrationNumber: 9, minor: false };
  const search = (controller = new AbortController()) =>
    searchDropIns("academia-demo", SESSION, "Gil", controller);
  const answer = (body: unknown) => {
    const mock = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body)),
    );
    vi.stubGlobal("fetch", mock);
    return mock;
  };

  it("o nome procurado vai no corpo, e nunca no endereço", async () => {
    const mock = answer({ ok: true, students: [gil] });
    await expect(search()).resolves.toEqual({ ok: true, students: [gil] });
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toBe(`/app/academia-demo/attendance/${SESSION}/drop-ins`);
    expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ query: "Gil" }) });
  });

  it("a recusa traz o motivo; sem sessão, a resposta manda para o login; fora do formato, rejeita", async () => {
    answer({ ok: false, error: "Você não tem permissão para esta ação." });
    await expect(search()).resolves.toEqual({
      ok: false,
      error: "Você não tem permissão para esta ação.",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ type: "opaqueredirect" })),
    );
    await expect(search()).resolves.toEqual({
      ok: false,
      error: "Sua sessão expirou. Entre de novo.",
    });
    for (const body of [null, {}, { ok: true }, { ok: false }]) {
      answer(body);
      await expect(search(), JSON.stringify(body)).rejects.toThrow();
    }
  });

  it("presa (Wi-Fi sem internet): é cortada no tempo-limite, e quem chama também pode cortar", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, { signal }: { signal: AbortSignal }) =>
            new Promise((_resolve, reject) => {
              signal.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
            }),
        ),
      );
      const stuck = expect(search()).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS);
      await stuck;
      const typed = new AbortController();
      const replaced = expect(search(typed)).rejects.toThrow();
      typed.abort();
      await replaced;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
