import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Route Handler de "Fechar chamada" (attendance/[sessionId]/close/route.ts): fora da fila de Server Actions,
// que não tem corte, com a conferência de origem que elas têm, e as regras da ação de sempre.

const mocks = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock("@/features/attendance/actions", () => ({ closeSessionAction: mocks.close }));

const route = await import("@/app/app/[academySlug]/attendance/[sessionId]/close/route");

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const params = Promise.resolve({ academySlug: "academia-demo", sessionId: SESSION });
const closed = { status: "success", message: "Chamada fechada.", data: { absences: 0 } };

function post(headers: Record<string, string> = {}) {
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
      body: JSON.stringify({ sessionId: "outra" }),
    },
  );
  return route.POST(request, { params });
}

beforeEach(() => {
  mocks.close.mockReset().mockResolvedValue(closed);
});

describe("POST .../attendance/[sessionId]/close", () => {
  it("fecha pela ação, com a academia e a aula da URL, e responde JSON sem cache", async () => {
    const response = await post();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(closed);
    expect(mocks.close).toHaveBeenCalledWith("academia-demo", SESSION, { status: "idle" });
  });

  it("a recusa da ação (papel, prazo, aula de outra academia) passa como veio", async () => {
    const refused = { status: "error", message: "Você não tem permissão para esta ação." };
    mocks.close.mockResolvedValue(refused);
    expect(await (await post()).json()).toEqual(refused);
  });

  it("de outro site ou sem JSON (formulário): recusa sem fechar", async () => {
    expect((await post({ origin: "https://outro.site" })).status).toBe(403);
    expect((await post({ origin: "null" })).status).toBe(403);
    expect((await post({ "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("sem acesso à academia (requireAcademy): o erro dele passa", async () => {
    mocks.close.mockRejectedValue(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(post()).rejects.toThrow("NEXT_HTTP_ERROR");
  });
});
