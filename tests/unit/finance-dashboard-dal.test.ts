import { beforeEach, describe, expect, it, vi } from "vitest";

// DAL do painel (src/lib/data/dashboard.ts) com o cliente do Supabase simulado: cada consulta
// grava os filtros e devolve a contagem do teste. Confere o filtro de academia, o mês e os 30 dias
// no fuso da academia, as aulas canceladas fora, só contagens (head) e o erro sem dado bruto.

const ACADEMY = "11111111-0000-4000-8000-000000000001";

type Call = [string, ...unknown[]];
type Result = { data: unknown; error: unknown; count: number | null };

const mocks = vi.hoisted(() => ({
  queries: [] as { table: string; calls: Call[] }[],
  /** Resposta pela tabela e, na attendance, pelo status filtrado. */
  respond: (() => ({ data: null, error: null, count: 0 })) as (
    table: string,
    calls: Call[],
  ) => Result,
  counted: [] as (string | undefined)[],
}));

function builder(table: string) {
  const entry = { table, calls: [] as Call[] };
  mocks.queries.push(entry);
  const proxy: Record<string, unknown> = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "then") {
          return (resolve: (v: Result) => void) => resolve(mocks.respond(table, entry.calls));
        }
        return (...args: unknown[]) => {
          entry.calls.push([prop, ...args]);
          return proxy;
        };
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (table: string) => builder(table) }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({
    timezone: "America/Manaus",
    phone: null,
    city: null,
    state: null,
  }),
  countStudents: async (_academyId: string, status?: string) => {
    mocks.counted.push(status);
    return status === "active" ? 12 : 2;
  },
}));

const dal = await import("@/lib/data/dashboard");
const { todayIn, addDaysIso } = await import("@/lib/classes/domain");
const { lastDayOf } = await import("@/lib/finance/domain");
const today = todayIn("America/Manaus");
const thisMonth = `${today.slice(0, 7)}-01`;

const has = (calls: Call[], ...expected: unknown[]) =>
  calls.some((c) => JSON.stringify(c) === JSON.stringify(expected));

beforeEach(() => {
  mocks.queries.length = 0;
  mocks.counted.length = 0;
  mocks.respond = () => ({ data: null, error: null, count: 0 });
});

describe("getStudentsOverview", () => {
  it("ativos e experimentais pelo countStudents; novos pelo mês de hoje no fuso da academia", async () => {
    mocks.respond = () => ({ data: null, error: null, count: 3 });
    const result = await dal.getStudentsOverview(ACADEMY);
    expect(result).toEqual({ active: 12, experimental: 2, newThisMonth: 3, competence: thisMonth });
    expect(mocks.counted.sort()).toEqual(["active", "experimental"]);
    const q = mocks.queries.find((x) => x.table === "students");
    expect(q).toBeDefined();
    const calls = q!.calls;
    expect(has(calls, "select", "id", { count: "exact", head: true })).toBe(true);
    expect(has(calls, "eq", "academy_id", ACADEMY)).toBe(true);
    expect(has(calls, "is", "archived_at", null)).toBe(true);
    expect(has(calls, "gte", "enrolled_on", thisMonth)).toBe(true);
    expect(has(calls, "lte", "enrolled_on", lastDayOf(thisMonth))).toBe(true);
  });
  it("erro do banco vira mensagem própria, sem o erro bruto", async () => {
    mocks.respond = () => ({ data: null, error: { message: "permission denied" }, count: null });
    await expect(dal.getStudentsOverview(ACADEMY)).rejects.toThrow(
      "Falha ao contar os alunos do painel.",
    );
  });
});

describe("getAcademyAttendance", () => {
  it("conta presenças e faltas dos últimos 30 dias, sem aulas canceladas, só da academia", async () => {
    mocks.respond = (_table, calls) => ({
      data: null,
      error: null,
      count: has(calls, "eq", "status", "present") ? 30 : 10,
    });
    const result = await dal.getAcademyAttendance(ACADEMY);
    const from = addDaysIso(today, -29);
    expect(result).toEqual({ from, to: today, present: 30, absent: 10 });

    const queries = mocks.queries.filter((x) => x.table === "attendance");
    expect(queries).toHaveLength(2);
    for (const { calls } of queries) {
      expect(
        has(calls, "select", "session_id, class_sessions!inner(status, session_date)", {
          count: "exact",
          head: true,
        }),
      ).toBe(true);
      expect(has(calls, "eq", "academy_id", ACADEMY)).toBe(true);
      expect(has(calls, "neq", "class_sessions.status", "cancelled")).toBe(true);
      expect(has(calls, "gte", "class_sessions.session_date", from)).toBe(true);
      expect(has(calls, "lte", "class_sessions.session_date", today)).toBe(true);
    }
    // A falta justificada não é contada (D-S3-3).
    const statuses = queries.flatMap((q) =>
      q.calls.filter((c) => c[0] === "eq" && c[1] === "status").map((c) => c[2]),
    );
    expect(statuses.sort()).toEqual(["absent", "present"]);
  });
  it("erro do banco vira mensagem própria", async () => {
    mocks.respond = () => ({ data: null, error: { message: "boom" }, count: null });
    await expect(dal.getAcademyAttendance(ACADEMY)).rejects.toThrow(
      "Falha ao calcular a frequência da academia.",
    );
  });
});
