import { beforeEach, describe, expect, it, vi } from "vitest";

// O DAL da importação (src/lib/data/student-import.ts): o que a tela recebe quando o banco recusa ou
// corta a consulta, em que a mensagem bruta do banco nunca passa, e quem já é responsável na academia com um
// e-mail da planilha (Sprint 16).

type Call = [string, ...unknown[]];
type GuardianRow = { email: string | null; full_name: string; phone: string | null };

const mocks = vi.hoisted(() => ({
  error: null as { code?: string; message: string } | null,
  /** As fichas da academia, na ordem em que o banco as devolve. */
  guardians: [] as GuardianRow[],
  /** Quantas linhas o servidor devolve por vez (max_rows). */
  page: 1000,
  queries: [] as Call[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: null, error: mocks.error }),
    from: (table: string) => {
      const calls: Call[] = [["from", table]];
      mocks.queries.push(calls);
      const query: unknown = new Proxy(
        {},
        {
          get: (_, name: string) => {
            if (name !== "then")
              return (...args: unknown[]) => {
                calls.push([name, ...args]);
                return query;
              };
            const from = calls.find(([call]) => call === "range")![1] as number;
            const data = mocks.guardians.slice(from, from + mocks.page);
            return (resolve: (value: unknown) => void) =>
              resolve({ data, error: mocks.error, count: mocks.guardians.length });
          },
        },
      );
      return query;
    },
  }),
}));

const { commitStudentImport, IMPORT_TIMEOUT, listKnownGuardians, previewStudentImport } =
  await import("@/lib/data/student-import");
const { GENERIC_ERROR } = await import("@/lib/errors");

beforeEach(() => {
  mocks.error = null;
  mocks.guardians = [];
  mocks.page = 1000;
  mocks.queries = [];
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

describe("listKnownGuardians: quem já tem ficha com um e-mail da planilha", () => {
  const guardian = (email: string | null, full_name: string, phone: string | null = null) => ({
    email,
    full_name,
    phone,
  });

  it("a ficha mais antiga de cada e-mail, e só dos que a planilha traz", async () => {
    mocks.guardians = [
      guardian("ana@exemplo.test", "Ana Antiga", "5521999990001"),
      guardian("fora@exemplo.test", "Pessoa Fora Da Planilha", "5521999990009"),
      guardian("ana@exemplo.test", "Ana Nova"),
      guardian("bia@exemplo.test", "Bia"),
    ];
    expect(
      await listKnownGuardians(
        "a1",
        new Set(["ana@exemplo.test", "bia@exemplo.test", "nova@x.test"]),
      ),
    ).toEqual([
      { email: "ana@exemplo.test", fullName: "Ana Antiga", phone: "5521999990001" },
      { email: "bia@exemplo.test", fullName: "Bia", phone: null },
    ]);
  });

  it("pede só a academia da URL, com a ordem do banco: data de criação e depois id", async () => {
    await listKnownGuardians("a1", new Set(["ana@exemplo.test"]));
    const [calls] = mocks.queries;
    expect(calls).toContainEqual(["from", "guardians"]);
    expect(calls).toContainEqual(["eq", "academy_id", "a1"]);
    expect(calls!.filter(([name]) => name === "order")).toEqual([
      ["order", "created_at"],
      ["order", "id"],
    ]);
  });

  it("lê até o fim, mesmo com o servidor cortando as páginas", async () => {
    mocks.page = 2;
    mocks.guardians = Array.from({ length: 5 }, (_, i) => guardian(`g${i}@exemplo.test`, `G${i}`));
    expect(await listKnownGuardians("a1", new Set(["g4@exemplo.test"]))).toEqual([
      { email: "g4@exemplo.test", fullName: "G4", phone: null },
    ]);
    expect(mocks.queries).toHaveLength(3);
  });

  it("a falha sobe, sem a mensagem do banco", async () => {
    mocks.error = { code: "XX000", message: "detalhe interno" };
    await expect(listKnownGuardians("a1", new Set(["ana@exemplo.test"]))).rejects.toThrow(
      "Falha ao conferir os responsáveis já cadastrados.",
    );
  });
});
