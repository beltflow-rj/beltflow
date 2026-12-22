import { beforeEach, describe, expect, it, vi } from "vitest";

// O DAL da importação (src/lib/data/student-import.ts): o que a tela recebe quando o banco recusa ou
// corta a consulta. A mensagem bruta do banco nunca passa.

const mocks = vi.hoisted(() => ({ error: null as { code?: string; message: string } | null }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: async () => ({ data: null, error: mocks.error }) }),
}));

const { commitStudentImport, IMPORT_TIMEOUT, previewStudentImport } =
  await import("@/lib/data/student-import");
const { GENERIC_ERROR } = await import("@/lib/errors");

beforeEach(() => {
  mocks.error = null;
});

describe("importação que passa do limite de tempo do banco", () => {
  it.each([
    ["prévia", previewStudentImport],
    ["gravação", commitStudentImport],
  ])("%s: diz que nada foi gravado e como seguir", async (_, run) => {
    mocks.error = { code: "57014", message: "canceling statement due to statement timeout" };
    expect(await run("a1", [], "v1")).toEqual({
      ok: false,
      errorKey: "import_timeout",
      message: IMPORT_TIMEOUT,
    });
  });

  it("outro erro desconhecido continua genérico, e o nosso continua com a frase dele", async () => {
    mocks.error = { code: "XX000", message: "detalhe interno" };
    expect(await commitStudentImport("a1", [], "v1")).toMatchObject({ message: GENERIC_ERROR });
    mocks.error = { code: "P0001", message: "import_empty" };
    expect(await commitStudentImport("a1", [], "v1")).toMatchObject({ errorKey: "import_empty" });
  });
});
