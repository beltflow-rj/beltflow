import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// getSessionRoll (src/lib/data/attendance.ts) com um Supabase falso cujas leituras levam tempo
// (tests-T4). O instante do retrato (`renderedAt`) é tirado ANTES da primeira leitura do banco:
// uma gravação confirmada depois dele (o `at` de recordAttendanceAction) vale mais que o retrato.
// Com o instante tirado depois das leituras, um retrato que começou antes da gravação pareceria
// mais novo que ela, e a chamada desfaria a marcação salva (a corrida que o E2E achou).

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const SESSION_ID = "22222222-0000-4000-8000-000000000001";
const CLASS_ID = "33333333-0000-4000-8000-000000000001";
const T0 = Date.parse("2026-12-18T22:00:00Z");
/** Quanto cada leitura do banco "demora" (o relógio avança). */
const READ_MS = 1_000;

const mocks = vi.hoisted(() => ({ reads: 0 }));

/** Consulta falsa do PostgREST: qualquer filtro devolve ela mesma; o await avança o relógio. */
function query(result: unknown) {
  const chain: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(chain, {
    get(_, prop) {
      if (prop === "then") {
        return (resolve: (value: unknown) => void) => {
          mocks.reads += 1;
          vi.setSystemTime(Date.now() + READ_MS);
          resolve(result);
        };
      }
      return () => proxy;
    },
  });
  return proxy;
}

const SESSION_ROW = {
  id: SESSION_ID,
  class_id: CLASS_ID,
  schedule_id: null,
  session_date: "2026-12-18",
  starts_at: "2026-12-18T21:00:00Z",
  duration_minutes: 60,
  status: "open",
  cancel_reason: null,
  closed_at: null,
  instructors: null,
  classes: {
    id: CLASS_ID,
    name: "Treino livre",
    archived_at: null,
    audience: "all",
    min_age: null,
    max_age: null,
  },
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table === "class_sessions") return query({ data: SESSION_ROW, error: null });
      return query({ data: [], error: null, count: 0 });
    },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => {
    mocks.reads += 1;
    vi.setSystemTime(Date.now() + READ_MS);
    return { timezone: "America/Sao_Paulo", phone: null, city: null, state: null };
  },
}));

const { getSessionRoll } = await import("@/lib/data/attendance");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  mocks.reads = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getSessionRoll: instante do retrato", () => {
  it("é o instante de antes da primeira leitura, mesmo com as leituras levando tempo", async () => {
    const roll = await getSessionRoll(ACADEMY_ID, SESSION_ID, { role: "owner" });
    expect(roll).not.toBeNull();
    // As leituras aconteceram (e o relógio andou), mas o retrato fica com o instante do começo.
    expect(mocks.reads).toBeGreaterThanOrEqual(3);
    expect(Date.now()).toBeGreaterThan(T0);
    expect(roll?.renderedAt).toBe(T0);
  });

  it("o financeiro não recebe o retrato (nenhuma leitura)", async () => {
    expect(await getSessionRoll(ACADEMY_ID, SESSION_ID, { role: "financial" })).toBeNull();
    expect(mocks.reads).toBe(0);
  });
});
