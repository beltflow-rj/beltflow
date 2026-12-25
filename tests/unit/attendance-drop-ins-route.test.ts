import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Route Handler da busca de avulso (attendance/[sessionId]/drop-ins/route.ts): fora da fila de Server
// Actions, com a conferência de origem que elas têm, e as mesmas regras (findDropInCandidates).

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/features/attendance/roll-requests", () => ({ findDropInCandidates: mocks.search }));

const route = await import("@/app/app/[academySlug]/attendance/[sessionId]/drop-ins/route");

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const params = Promise.resolve({ academySlug: "academia-demo", sessionId: SESSION });
const found = { ok: true, students: [{ id: "g", fullName: "Gil (fictício)" }] };

function post(body: string, headers: Record<string, string> = {}) {
  const request = new NextRequest(
    `http://localhost:3000/app/academia-demo/attendance/${SESSION}/drop-ins`,
    {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        ...headers,
      },
      body,
    },
  );
  return route.POST(request, { params });
}

beforeEach(() => {
  mocks.search.mockReset().mockResolvedValue(found);
});

describe("POST .../attendance/[sessionId]/drop-ins", () => {
  it("busca com a academia e a aula da URL, e responde JSON sem cache", async () => {
    const response = await post(JSON.stringify({ query: "Gil", sessionId: "outra" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(found);
    expect(mocks.search).toHaveBeenCalledWith("academia-demo", SESSION, "Gil");
  });

  it("a recusa (papel, aula de outra academia) passa como veio", async () => {
    const refused = { ok: false, error: "Aula não encontrada." };
    mocks.search.mockResolvedValue(refused);
    expect(await (await post(JSON.stringify({ query: "Gil" }))).json()).toEqual(refused);
  });

  it("de outro site, sem JSON ou grande demais: recusa sem buscar", async () => {
    const body = JSON.stringify({ query: "Gil" });
    expect((await post(body, { origin: "https://outro.site" })).status).toBe(403);
    expect((await post(body, { "content-type": "text/plain" })).status).toBe(415);
    expect((await post("{")).status).toBe(400);
    const big = JSON.stringify({ query: "x".repeat(route.SEARCH_BODY_MAX) });
    expect((await post(big)).status).toBe(413);
    // O tamanho declarado já basta: o corpo nem é lido.
    expect((await post(body, { "content-length": "999999" })).status).toBe(413);
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it("sem o texto da busca: quem busca recebe undefined, e o Zod recusa", async () => {
    for (const body of ["null", "[]", "{}"]) await post(body);
    expect(mocks.search.mock.calls.map(([, , query]) => query as unknown)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("sem acesso à academia (requireAcademy): o erro dele passa", async () => {
    mocks.search.mockRejectedValue(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(post(JSON.stringify({ query: "Gil" }))).rejects.toThrow("NEXT_HTTP_ERROR");
  });
});
