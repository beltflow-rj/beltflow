import { beforeEach, describe, expect, it, vi } from "vitest";

// Leituras de "Conferir faixas" (Sprint 10d, src/lib/data/graduation.ts). A lista inteira passa pelo
// servidor e vai para um componente de cliente, 20 por vez: só sai o que a tela usa. As datas da
// planilha são procuradas pela academia e pelo aluno (a RLS confere de novo).

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const STUDENT_ID = "44444444-0000-4000-8000-000000000001";
const LEVEL_ID = "55555555-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  calls: [] as unknown[][],
  result: { data: null as unknown, error: null as unknown, count: null as number | null },
}));

/** Consulta falsa do PostgREST: guarda cada chamada e, no await, devolve o resultado do teste. */
function query(): unknown {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then")
          return (resolve: (value: unknown) => void) => resolve({ ...mocks.result });
        return (...args: unknown[]) => {
          mocks.calls.push([String(prop), ...args]);
          return proxy;
        };
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (...args: unknown[]) => {
      mocks.calls.push(["rpc", ...args]);
      return query();
    },
    from: (...args: unknown[]) => {
      mocks.calls.push(["from", ...args]);
      return query();
    },
  }),
}));

const { getDeclaredBeltDates, getStartingBeltQueue } = await import("@/lib/data/graduation");

const DB_ROW = {
  student_id: STUDENT_ID,
  full_name: "Aluno Um",
  registration_number: 7,
  birth_date: "2010-05-10",
  year_age: 16,
  status: "active",
  declared_belt: "blue",
  declared_degree: 2,
  track: "adults",
  level_id: LEVEL_ID,
  belt: "blue",
  degree: 2,
  max_degrees: 4,
  belt_since: "2024-03-01",
  degree_since: null,
  blocked_by: null,
  reasons: [],
};

beforeEach(() => {
  mocks.calls = [];
  mocks.result = { data: null, error: null, count: null };
});

describe("getStartingBeltQueue", () => {
  it("lê a fila da academia com a contagem exata e devolve só o que a tela usa", async () => {
    mocks.result = { data: [DB_ROW], error: null, count: 1 };
    await expect(getStartingBeltQueue(ACADEMY_ID)).resolves.toEqual([
      {
        studentId: STUDENT_ID,
        fullName: "Aluno Um",
        registrationNumber: 7,
        birthDate: "2010-05-10",
        declared: true,
        levelId: LEVEL_ID,
        belt: "blue",
        degree: 2,
        beltSince: "2024-03-01",
        degreeSince: null,
        blockedBy: null,
        reasons: [],
      },
    ]);
    expect(mocks.calls[0]).toEqual([
      "rpc",
      "starting_belt_queue",
      { p_academy_id: ACADEMY_ID },
      { count: "exact" },
    ]);
    expect(mocks.calls[1]?.[0]).toBe("range");
  });

  it("sem faixa declarada, a sugestão do banco (branca, sem grau) sai como não informada", async () => {
    mocks.result = {
      data: [{ ...DB_ROW, declared_belt: null, declared_degree: null, belt: "white", degree: 0 }],
      error: null,
      count: 1,
    };
    const [row] = await getStartingBeltQueue(ACADEMY_ID);
    expect(row).toMatchObject({ declared: false, belt: "white", degree: 0 });
  });

  it("linha bloqueada: o motivo passa, e o que o app não conhece não vira linha em branco", async () => {
    mocks.result = {
      data: [
        { ...DB_ROW, blocked_by: "justification", reasons: ["age", "motivo_novo", "toString"] },
        { ...DB_ROW, blocked_by: "level", level_id: null, reasons: null },
      ],
      error: null,
      count: 2,
    };
    const rows = await getStartingBeltQueue(ACADEMY_ID);
    expect(rows[0]).toMatchObject({ blockedBy: "justification", reasons: ["age"] });
    expect(rows[1]).toMatchObject({ blockedBy: "level", levelId: null, reasons: [] });
  });

  it("erro do banco não vira lista vazia, e a mensagem dele não passa", async () => {
    mocks.result = { data: null, error: { message: "relation x does not exist" }, count: null };
    await expect(getStartingBeltQueue(ACADEMY_ID)).rejects.toThrow(
      "Falha ao carregar as faixas a confirmar.",
    );
  });
});

describe("getDeclaredBeltDates", () => {
  it("procura pela academia e pelo aluno, e devolve só as duas datas", async () => {
    mocks.result = {
      data: { belt_since: "2024-03-01", degree_since: null },
      error: null,
      count: null,
    };
    await expect(getDeclaredBeltDates(ACADEMY_ID, STUDENT_ID)).resolves.toEqual({
      beltSince: "2024-03-01",
      degreeSince: null,
    });
    expect(mocks.calls).toEqual([
      ["from", "student_declared_belt_dates"],
      ["select", "belt_since, degree_since"],
      ["eq", "academy_id", ACADEMY_ID],
      ["eq", "student_id", STUDENT_ID],
      ["maybeSingle"],
    ]);
  });

  it("sem data na planilha: nulo; com erro: falha com texto nosso", async () => {
    await expect(getDeclaredBeltDates(ACADEMY_ID, STUDENT_ID)).resolves.toBeNull();
    mocks.result.error = { message: "permission denied" };
    await expect(getDeclaredBeltDates(ACADEMY_ID, STUDENT_ID)).rejects.toThrow(
      "Falha ao carregar as datas da planilha.",
    );
  });
});
