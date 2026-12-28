import { beforeEach, expect, it, vi } from "vitest";

// Quem conta como matriculado, em Turmas e nas aulas do dia. O banco devolve todas as matrículas e o app separa: filtrar
// pelo aluno na consulta o fazia cruzar tudo de novo só para contar o total, e a Visão geral demorava logo depois da
// planilha (docs/research/SECOND_ACADEMY_SPEED_25_12_2026.md).

const db = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  selects: [] as { table: string; columns: string; counted: boolean }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: [], error: null }),
    from: (table: string) => {
      const data = db.rows[table] ?? [];
      const query: Record<string, unknown> = new Proxy(
        {},
        {
          get: (_t, op: string) => {
            if (op === "then")
              return (done: (v: unknown) => void) =>
                done({ data, error: null, count: data.length });
            return (...args: unknown[]) => {
              if (op === "select")
                db.selects.push({
                  ...{ table, columns: String(args[0]) },
                  counted: JSON.stringify(args[1] ?? {}).includes("exact"),
                });
              if (op === "maybeSingle")
                return Promise.resolve({ data: data[0] ?? null, error: null });
              return query;
            };
          },
        },
      );
      return query;
    },
  }),
}));
vi.mock("@/lib/data/students", async (original) => ({
  ...(await original<object>()),
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));

const { listClasses } = await import("@/lib/data/classes");
const { listDaySlots } = await import("@/lib/data/attendance");

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const people = [
  ["ativo", "active", null],
  ["experimental", "experimental", null],
  ["afastado", "on_leave", null],
  ["inativo", "inactive", null],
  ["cancelado", "cancelled", null],
  ["arquivado", "active", "2026-12-01T12:00:00Z"],
] as const;

beforeEach(() => {
  db.selects = [];
  const turma = { id: "c1", name: "Adulto", archived_at: null, instructors: null };
  db.rows = {
    classes: [
      {
        ...{ ...turma, audience: "all", min_age: null, max_age: null, capacity: null },
        class_schedules: [],
      },
    ],
    class_schedules: [
      {
        ...{ id: "h1", class_id: "c1", weekday: 1, starts_at: "19:00:00", duration_minutes: 60 },
        ...{ active: true, created_at: "2026-01-01T12:00:00Z", updated_at: "2026-01-01T12:00:00Z" },
        classes: turma,
      },
    ],
    class_enrollments: people.map(([id, status, archived_at]) => ({
      ...{ id: `m-${id}`, class_id: "c1", student_id: id },
      students: { id, status, archived_at },
    })),
  };
});

it("Turmas conta quem pode treinar, também o afastado; inativo, cancelado e arquivado ficam fora", async () => {
  const [turma] = await listClasses(ACADEMY);
  expect(turma?.enrolledCount).toBe(3);
});

it("a aula do dia conta só quem está treinando", async () => {
  // Segunda-feira.
  const slots = await listDaySlots(ACADEMY, "America/Sao_Paulo", "2026-12-28", { role: "owner" });
  expect(JSON.stringify(slots)).toContain('"enrolledCount":2');
});

it("contar o total não cruza as matrículas com os alunos", async () => {
  await listClasses(ACADEMY);
  await listDaySlots(ACADEMY, "America/Sao_Paulo", "2026-12-28", { role: "owner" });
  const reads = db.selects.filter((s) => s.table === "class_enrollments");
  expect(reads).toHaveLength(2);
  for (const { columns, counted } of reads) {
    expect(counted).toBe(true);
    expect(columns).not.toContain("!inner");
  }
});
