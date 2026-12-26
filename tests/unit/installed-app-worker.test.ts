import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

// Sprint 20a — public/sw.js: só a tela "Sem internet", e nada guardado no aparelho (ADR-0003).

const code = readFileSync("public/sw.js", "utf8");
const bare = code.replace(/^\s*\/\/.*$/gm, "");

function load(network: () => Promise<Response>) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn(network);
  runInNewContext(code, {
    self: {
      addEventListener: (name: string, handler: (event: unknown) => void) =>
        (handlers[name] = handler),
      skipWaiting: () => {},
      clients: { claim: () => {} },
    },
    fetch,
    Response,
  });
  const ask = async (request: { mode: string; method: string }) => {
    let answer: Promise<Response> | undefined;
    handlers.fetch!({ request, respondWith: (value: Promise<Response>) => (answer = value) });
    return answer;
  };
  return { ask, fetch, handlers };
}

describe("o aplicativo instalado, sem internet", () => {
  it("não guarda nada: nem cache, nem banco, nem outro arquivo", () => {
    expect(bare).not.toMatch(
      /caches|indexedDB|localStorage|CacheStorage|importScripts|\.put\(|cookie/i,
    );
  });

  it("página que não abre: a tela, sem script e sem cache", async () => {
    const { ask } = load(() => Promise.reject(new TypeError("offline")));
    const response = await ask({ mode: "navigate", method: "GET" });
    expect(response?.status).toBe(503);
    expect(response?.headers.get("cache-control")).toBe("no-store");
    expect(response?.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await response!.text();
    expect(html).toContain("Sem internet");
    expect(html).not.toContain("<script");
  });

  it("com internet, a resposta do servidor passa como veio, mesmo a de erro", async () => {
    const answer = new Response("x", { status: 500 });
    const { ask } = load(async () => answer);
    expect(await ask({ mode: "navigate", method: "GET" })).toBe(answer);
  });

  it("não toca nas gravações da chamada, nos formulários nem nos arquivos", async () => {
    const { ask, fetch } = load(async () => new Response());
    for (const request of [
      { mode: "cors", method: "POST" },
      { mode: "same-origin", method: "GET" },
      { mode: "navigate", method: "POST" },
      { mode: "no-cors", method: "GET" },
    ])
      expect(await ask(request)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
