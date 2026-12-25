import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Route Handler das marcações da chamada (attendance/[sessionId]/marks/route.ts): conferência de
// origem (sem a das Server Actions), só JSON, e quem grava é recordAttendance, com a academia e a
// aula vindas da URL.

const mocks = vi.hoisted(() => ({
  record: vi.fn(async () => ({ ok: true as const, saved: 1, at: 5 })),
  requireAcademy: vi.fn(async () => ({
    academy: { id: "academy-1" },
    membership: { role: "instructor" },
    user: { id: "u" },
  })),
  getSessionRoll: vi.fn(),
  tabClock: vi.fn(),
  isOtherAccount: vi.fn(async (_userId: unknown) => false),
}));
vi.mock("@/features/attendance/record-attendance", () => ({ recordAttendance: mocks.record }));
vi.mock("@/features/attendance/roll-requests", () => ({
  readTabClock: mocks.tabClock,
}));
vi.mock("@/features/auth/other-account", () => ({ isOtherAccount: mocks.isOtherAccount }));

vi.mock("@/lib/data/academies", () => ({ requireAcademy: mocks.requireAcademy }));
vi.mock("@/lib/data/attendance", () => ({ getSessionRoll: mocks.getSessionRoll }));

const { GET, MARKS_BODY_MAX_BYTES, POST } =
  await import("@/app/app/[academySlug]/attendance/[sessionId]/marks/route");

const SESSION = "eeeeeeee-0000-4000-8000-000000000001";
const URL_ = `http://localhost:3000/app/academia-demo/attendance/${SESSION}/marks`;
const params = Promise.resolve({ academySlug: "academia-demo", sessionId: SESSION });
const body = { userId: "u", entries: [{ studentId: "s", status: "absent", tabId: "t", seq: 1 }] };

function request(headers: Record<string, string>, payload: string = JSON.stringify(body)) {
  return new NextRequest(URL_, {
    method: "POST",
    headers: { host: "localhost:3000", ...headers },
    body: payload,
  });
}

beforeEach(() => {
  mocks.record.mockClear();
  mocks.requireAcademy.mockClear();
  mocks.getSessionRoll.mockReset();
  mocks.tabClock.mockReset();
  mocks.isOtherAccount.mockClear();
});

describe("POST .../attendance/[sessionId]/marks", () => {
  it("da própria página: grava pelo núcleo, com a academia e a aula da URL, e responde JSON sem cache", async () => {
    const response = await POST(
      request({ origin: "http://localhost:3000", "content-type": "application/json" }),
      { params },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, saved: 1, at: 5 });
    expect(mocks.record).toHaveBeenCalledWith("academia-demo", SESSION, body.entries, "u");
  });

  it("de outro site: recusa sem gravar", async () => {
    const cases: Record<string, string>[] = [
      { origin: "https://outro.site", "content-type": "application/json" },
      { origin: "null", "content-type": "application/json" },
      { "sec-fetch-site": "cross-site", "content-type": "application/json" },
    ];
    for (const headers of cases) {
      const response = await POST(request(headers), { params });
      expect(response.status, JSON.stringify(headers)).toBe(403);
    }
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("sem JSON (formulário de outro site, corpo quebrado): recusa sem gravar", async () => {
    const form = await POST(
      request({ origin: "http://localhost:3000", "content-type": "text/plain" }),
      { params },
    );
    expect(form.status).toBe(415);
    const broken = await POST(
      request({ origin: "http://localhost:3000", "content-type": "application/json" }, "{"),
      { params },
    );
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({ ok: false });
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("corpo sem os campos: o núcleo recebe undefined (e recusa pela sessão ou pelo Zod)", async () => {
    await POST(
      request({ origin: "http://localhost:3000", "content-type": "application/json" }, "[1]"),
      { params },
    );
    expect(mocks.record).toHaveBeenCalledWith("academia-demo", SESSION, undefined, undefined);
  });

  it("corpo acima do teto (SEC-AO-02): recusa sem interpretar nem gravar, com ou sem Content-Length", async () => {
    const big = JSON.stringify({ ...body, pad: "x".repeat(MARKS_BODY_MAX_BYTES) });
    const headers = { origin: "http://localhost:3000", "content-type": "application/json" };
    const declared = await POST(
      request({ ...headers, "content-length": String(big.length) }, big),
      { params },
    );
    expect(declared.status).toBe(413);
    const undeclared = await POST(request(headers, big), { params });
    expect(undeclared.status).toBe(413);
    expect(mocks.record).not.toHaveBeenCalled();
  });
});

describe("GET .../attendance/[sessionId]/marks (a tela aberta confere o banco)", () => {
  const read = (headers: Record<string, string> = {}, query = "") =>
    GET(new NextRequest(URL_ + query, { headers: { host: "localhost:3000", ...headers } }), {
      params,
    });

  it("devolve só as listas, o status, o instante e a última mudança da aula, com a academia da URL e o papel, sem cache", async () => {
    const groups = { main: [{ studentId: "s" }], onLeave: [], dropIns: [], others: [] };
    mocks.getSessionRoll.mockResolvedValue({
      ...groups,
      renderedAt: 7,
      session: { status: "open", changedAt: "2026-12-22T21:55:00+00:00" },
      instructorOptions: [{ id: "i" }],
    });
    const response = await read({ "sec-fetch-site": "same-origin" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      userId: "u",
      renderedAt: 7,
      status: "open",
      changedAt: "2026-12-22T21:55:00+00:00",
      groups,
    });
    expect(mocks.requireAcademy).toHaveBeenCalledWith("academia-demo");
    expect(mocks.getSessionRoll).toHaveBeenCalledWith("academy-1", SESSION, {
      role: "instructor",
    });
    expect(mocks.tabClock).not.toHaveBeenCalled();
  });

  it("?tab: devolve o relógio da aba, lido antes das listas; se ele falhar, a leitura vale sem ele", async () => {
    const TAB = "bbbbbbbb-0000-4000-8000-000000000001";
    const order: string[] = [];
    const roll = { main: [], onLeave: [], dropIns: [], others: [], renderedAt: 7 };
    mocks.getSessionRoll.mockImplementation(async () => {
      order.push("listas");
      return { ...roll, session: { status: "open" } };
    });
    mocks.tabClock.mockImplementation(async () => {
      order.push("relógio");
      return { ok: true, clock: { s: 12 } };
    });
    expect(await (await read({}, `?tab=${TAB}`)).json()).toMatchObject({ clock: { s: 12 } });
    expect(mocks.tabClock).toHaveBeenCalledWith("academia-demo", SESSION, TAB);
    // Ao contrário, a marcação da aba que chegasse entre as duas pareceria a de outra pessoa.
    expect(order).toEqual(["relógio", "listas"]);

    mocks.tabClock.mockResolvedValue({ ok: false, error: "Aula inválida." });
    const body = await (await read({}, "?tab=x")).json();
    expect(body).toMatchObject({ renderedAt: 7 });
    expect(body).not.toHaveProperty("clock");
  });

  it("aula de outra academia, ou papel que não vê presenças: 404, sem dados", async () => {
    mocks.getSessionRoll.mockResolvedValue(null);
    const response = await read();
    expect(response.status).toBe(404);
    expect(await response.json()).toBeNull();
  });

  it("com a sessão de outra conta: 409, antes de conferir se ela é da academia", async () => {
    mocks.isOtherAccount.mockResolvedValueOnce(true);
    const response = await read({ "x-roll-user": "quem-abriu" });
    expect(response.status).toBe(409);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toBeNull();
    expect(mocks.isOtherAccount).toHaveBeenCalledExactlyOnceWith("quem-abriu");
    expect(mocks.requireAcademy).not.toHaveBeenCalled();
    expect(mocks.getSessionRoll).not.toHaveBeenCalled();
  });

  it("de outro site: recusa sem ler", async () => {
    expect((await read({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(mocks.getSessionRoll).not.toHaveBeenCalled();
  });

  it("sem acesso à academia (requireAcademy): o erro dele passa, e nada é lido", async () => {
    mocks.requireAcademy.mockRejectedValueOnce(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(read()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK");
    expect(mocks.getSessionRoll).not.toHaveBeenCalled();
  });
});
