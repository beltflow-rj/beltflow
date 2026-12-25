import { beforeEach, describe, expect, it, vi } from "vitest";

// O DAL da importação (src/lib/data/student-import.ts): o que a tela recebe quando o banco recusa ou
// corta a consulta, em que a mensagem bruta do banco nunca passa, e quem na academia já usa um e-mail da
// planilha: responsável, aluno e equipe (Sprint 16).

type Call = [string, ...unknown[]];
type GuardianRow = { email: string | null; full_name: string; phone: string | null };

const mocks = vi.hoisted(() => ({
  error: null as { code?: string; message: string } | null,
  /** As fichas da academia, na ordem em que o banco as devolve. */
  guardians: [] as GuardianRow[],
  students: [] as { email: string | null; full_name: string; birth_date: string }[],
  /** Quem é da equipe, com os convites que aceitou. */
  team: [] as { profiles: { full_name: string; academy_invitations: { email: string }[] } }[],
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
            const from = (calls.find(([call]) => call === "range")?.[1] ?? 0) as number;
            const all: unknown[] =
              table === "guardians"
                ? mocks.guardians
                : table === "students"
                  ? mocks.students
                  : mocks.team;
            const data = all.slice(from, from + mocks.page);
            return (resolve: (value: unknown) => void) =>
              resolve({ data, error: mocks.error, count: all.length });
          },
        },
      );
      return query;
    },
  }),
}));

const {
  commitStudentImport,
  IMPORT_TIMEOUT,
  listKnownGuardians,
  listKnownStudents,
  listTeamEmails,
  previewStudentImport,
} = await import("@/lib/data/student-import");
const { GENERIC_ERROR } = await import("@/lib/errors");

beforeEach(() => {
  mocks.error = null;
  mocks.guardians = [];
  mocks.students = [];
  mocks.team = [];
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

describe("listKnownStudents: os alunos que já usam um e-mail da planilha", () => {
  const student = (email: string | null, full_name: string, birth_date = "1990-05-10") => ({
    email,
    full_name,
    birth_date,
  });

  it("só os dos e-mails pedidos, todos os que usam o mesmo, e até o fim das páginas", async () => {
    mocks.page = 2;
    mocks.students = [
      student("ana@exemplo.test", "Ana"),
      student("fora@exemplo.test", "Fora Da Planilha"),
      student("ana@exemplo.test", "Ana Irmã"),
      student("bia@exemplo.test", "Bia"),
      student("ana@exemplo.test", "Ana Prima", "1985-01-01"),
    ];
    expect(await listKnownStudents("a1", new Set(["ana@exemplo.test"]))).toEqual([
      { email: "ana@exemplo.test", fullName: "Ana", birthDate: "1990-05-10" },
      { email: "ana@exemplo.test", fullName: "Ana Irmã", birthDate: "1990-05-10" },
      { email: "ana@exemplo.test", fullName: "Ana Prima", birthDate: "1985-01-01" },
    ]);
    expect(mocks.queries).toHaveLength(3);
  });

  it("pede só a academia da URL, sem os cancelados e os arquivados, e nunca manda os e-mails no endereço", async () => {
    await listKnownStudents("a1", new Set(["ana@exemplo.test"]));
    const [calls] = mocks.queries;
    expect(calls).toContainEqual(["from", "students"]);
    expect(calls).toContainEqual(["eq", "academy_id", "a1"]);
    expect(calls).toContainEqual(["is", "archived_at", null]);
    expect(calls).toContainEqual(["neq", "status", "cancelled"]);
    expect(JSON.stringify(calls)).not.toContain("exemplo.test");
  });

  it("a falha sobe, sem a mensagem do banco", async () => {
    mocks.error = { code: "XX000", message: "detalhe interno" };
    await expect(listKnownStudents("a1", new Set(["ana@exemplo.test"]))).rejects.toThrow(
      "Falha ao conferir os alunos já cadastrados.",
    );
  });
});

describe("listTeamEmails: quem é da equipe e usa um e-mail da planilha", () => {
  const member = (full_name: string, ...emails: string[]) => ({
    profiles: { full_name, academy_invitations: emails.map((email) => ({ email })) },
  });

  it("o e-mail vem do convite aceito; quem entrou sem convite, ou não está na planilha, fica de fora", async () => {
    mocks.team = [
      // Saiu e voltou: dois convites, uma pessoa.
      member("Raul Fontes", "raul@exemplo.test", "raul@exemplo.test"),
      member("Sem Convite"),
      member("Fora Da Planilha", "fora@exemplo.test"),
    ];
    expect(await listTeamEmails("a1", new Set(["raul@exemplo.test"]))).toEqual([
      { email: "raul@exemplo.test", name: "Raul Fontes" },
    ]);
  });

  it("pede só quem está na equipe da academia da URL, e só os convites dela", async () => {
    await listTeamEmails("a1", new Set(["raul@exemplo.test"]));
    const [calls] = mocks.queries;
    expect(calls).toContainEqual(["from", "academy_memberships"]);
    expect(calls).toContainEqual(["eq", "academy_id", "a1"]);
    expect(calls).toContainEqual(["neq", "status", "removed"]);
    expect(calls).toContainEqual(["eq", "profiles.academy_invitations.academy_id", "a1"]);
    expect(JSON.stringify(calls)).not.toContain("exemplo.test");
  });

  it("a falha sobe, sem a mensagem do banco", async () => {
    mocks.error = { code: "XX000", message: "detalhe interno" };
    await expect(listTeamEmails("a1", new Set(["raul@exemplo.test"]))).rejects.toThrow(
      "Falha ao conferir os e-mails da equipe.",
    );
  });
});
