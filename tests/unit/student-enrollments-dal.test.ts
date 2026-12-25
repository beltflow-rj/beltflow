import { describe, expect, it, vi } from "vitest";

// listStudentEnrollments (src/lib/data/classes.ts) vai para o navegador inteira: a ficha do aluno
// passa o resultado a um componente de cliente (security-SEC-S3-R4). Só o que a tela usa sai do
// servidor; o id da matrícula, não (a turma identifica a linha: uma matrícula aberta por aluno e
// turma). O TypeScript não pega uma propriedade a mais no .map: este teste pega.

const STUDENT_ID = "44444444-0000-4000-8000-000000000001";
const ROWS = [
  {
    id: "eeeeeeee-0000-4000-8000-000000000001",
    class_id: "33333333-0000-4000-8000-000000000002",
    starts_on: "2026-12-03",
    classes: {
      id: "33333333-0000-4000-8000-000000000002",
      name: "Treino livre",
      archived_at: null,
    },
  },
  {
    id: "eeeeeeee-0000-4000-8000-000000000002",
    class_id: "33333333-0000-4000-8000-000000000001",
    starts_on: "2026-11-20",
    classes: {
      id: "33333333-0000-4000-8000-000000000001",
      name: "Adulto — Fundamentos",
      archived_at: "2026-12-10T12:00:00Z",
    },
  },
];

/** Consulta falsa do PostgREST: qualquer filtro devolve ela mesma; o await dá as linhas. */
function query(result: unknown) {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then") return (resolve: (value: unknown) => void) => resolve(result);
        return () => proxy;
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => query({ data: ROWS, error: null }) }),
}));

const { countJoinedClasses, listStudentEnrollments } = await import("@/lib/data/classes");

it("countJoinedClasses: cada turma conta uma vez, mesmo com duas passagens por ela", async () => {
  expect(await countJoinedClasses("a", STUDENT_ID)).toBe(2);
  ROWS.push({ ...ROWS[0]!, id: "eeeeeeee-0000-4000-8000-000000000003" });
  try {
    expect(await countJoinedClasses("a", STUDENT_ID)).toBe(2);
  } finally {
    ROWS.pop();
  }
});

describe("listStudentEnrollments", () => {
  it("devolve só a turma, o nome, se está arquivada e o início, por nome da turma", async () => {
    const enrollments = await listStudentEnrollments(
      "11111111-0000-4000-8000-000000000001",
      STUDENT_ID,
    );
    expect(enrollments).toEqual([
      {
        classId: "33333333-0000-4000-8000-000000000001",
        className: "Adulto — Fundamentos",
        classArchived: true,
        startsOn: "2026-11-20",
      },
      {
        classId: "33333333-0000-4000-8000-000000000002",
        className: "Treino livre",
        classArchived: false,
        startsOn: "2026-12-03",
      },
    ]);
    expect(JSON.stringify(enrollments)).not.toContain("eeeeeeee-");
  });
});
