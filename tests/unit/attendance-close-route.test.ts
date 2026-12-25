import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Route Handler de "Fechar chamada" (attendance/[sessionId]/close/route.ts): fora da fila de Server Actions,
// que não tem corte, com a conferência de origem que elas têm, e as mesmas regras (closeSession).

const mocks = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock("@/features/attendance/roll-requests", () => ({ closeSession: mocks.close }));

const route = await import("@/app/app/[academySlug]/attendance/[sessionId]/close/route");

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const params = Promise.resolve({ academySlug: "academia-demo", sessionId: SESSION });
const closed = { status: "success", message: "Chamada fechada.", data: { absences: 0 } };

const USER = "dddddddd-0000-4000-8000-00000000000a";

function post(headers: Record<string, string> = {}, body = JSON.stringify({ userId: USER })) {
  const request = new NextRequest(
    `http://localhost:3000/app/academia-demo/attendance/${SESSION}/close`,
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
  mocks.close.mockReset().mockResolvedValue(closed);
});

describe("POST .../attendance/[sessionId]/close", () => {
  it("fecha com a academia e a aula da URL e com quem abriu a chamada, e responde JSON sem cache", async () => {
    const response = await post({}, JSON.stringify({ userId: USER, sessionId: "outra" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(closed);
    expect(mocks.close).toHaveBeenCalledExactlyOnceWith("academia-demo", SESSION, USER);
  });

  it("a recusa (papel, prazo, aula de outra academia) passa como veio", async () => {
    const refused = { status: "error", message: "Você não tem permissão para esta ação." };
    mocks.close.mockResolvedValue(refused);
    expect(await (await post()).json()).toEqual(refused);
  });

  it("sem dizer quem abriu a chamada: quem fecha recebe undefined, e recusa", async () => {
    for (const body of ["null", "[]", "{}"]) await post({}, body);
    expect(mocks.close.mock.calls.map(([, , userId]) => userId as unknown)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("de outro site, sem JSON (formulário), quebrado ou grande demais: recusa sem fechar", async () => {
    expect((await post({ origin: "https://outro.site" })).status).toBe(403);
    expect((await post({ origin: "null" })).status).toBe(403);
    expect((await post({ "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
    expect((await post({}, "{")).status).toBe(400);
    const big = JSON.stringify({ userId: "x".repeat(route.CLOSE_BODY_MAX) });
    const refused = await post({}, big);
    expect(refused.status).toBe(413);
    expect(await refused.json()).toEqual({ status: "error", message: "Pedido grande demais." });
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("sem acesso à academia (requireAcademy): o erro dele passa", async () => {
    mocks.close.mockRejectedValue(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(post()).rejects.toThrow("NEXT_HTTP_ERROR");
  });
});
