import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07a — a porta do portal (src/lib/auth/portal.ts). requirePortal resolve a academia pelo
// slug e o aluno pelo `?aluno=` ENTRE o que portal_contexts() devolveu para a conta; qualquer outra
// coisa (slug inválido, academia em que a conta não vê ninguém, aluno de outra academia ou de outra
// conta, id fora do formato) é 404. Nunca devolve membership da equipe nem o academy_id.

const A = "academia-a";
const B = "academia-b";
const SELF = "11111111-0000-4000-8000-000000000001";
const KID_1 = "22222222-0000-4000-8000-000000000001";
const KID_2 = "22222222-0000-4000-8000-000000000002";
const OTHER_ACADEMY_KID = "33333333-0000-4000-8000-000000000001";
const UNKNOWN = "99999999-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  user: { id: "u-1", email: "pai@beltflow.test", fullName: "Pai (fictício)" } as {
    id: string;
    email: string;
    fullName: string;
  } | null,
  rows: [] as Record<string, unknown>[],
  rpc: vi.fn(),
  rpcError: null as { message: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => mocks.user,
  requireUser: async (next?: string) => {
    if (!mocks.user) throw new Error(`NEXT_REDIRECT /login?next=${encodeURIComponent(next ?? "")}`);
    return mocks.user;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: unknown) => {
      mocks.rpc(name, args);
      return mocks.rpcError
        ? { data: null, error: mocks.rpcError }
        : { data: mocks.rows, error: null };
    },
  }),
}));

const { getPortalAccount, hasPortalAccess, readPortalContexts, requirePortal, groupByAcademy } =
  await import("@/lib/auth/portal");

const row = (
  slug: string,
  studentId: string | null,
  name: string | null,
  relation: string,
  academyName = slug === A ? "Academia A" : "Academia B",
) => ({
  academy_slug: slug,
  academy_name: academyName,
  student_id: studentId,
  student_name: name,
  relation,
});

beforeEach(() => {
  mocks.user = { id: "u-1", email: "pai@beltflow.test", fullName: "Pai (fictício)" };
  mocks.rpc.mockReset();
  mocks.rpcError = null;
  mocks.rows = [
    row(A, KID_2, "Zeca (fictício)", "guardian"),
    row(A, KID_1, "Ana (fictícia)", "guardian"),
    row(A, SELF, "Pai (fictício)", "self"),
    row(B, OTHER_ACADEMY_KID, "Bia (fictícia)", "guardian"),
  ];
});

describe("requirePortal: escopo", () => {
  it("sem ?aluno=, o primeiro aluno da academia do slug (a própria conta antes dos filhos)", async () => {
    const portal = await requirePortal(A);
    expect(portal.academy).toEqual({ slug: A, name: "Academia A" });
    expect(portal.student.studentId).toBe(SELF);
    expect(portal.students.map((s) => s.studentId)).toEqual([SELF, KID_1, KID_2]);
    expect(portal.students.every((s) => s.academySlug === A)).toBe(true);
  });

  it("?aluno= escolhe entre os alunos que a conta vê nesta academia", async () => {
    const portal = await requirePortal(A, KID_2);
    expect(portal.student).toMatchObject({ studentId: KID_2, relation: "guardian" });
  });

  it("nunca devolve membership da equipe nem o academy_id", async () => {
    const portal = await requirePortal(A);
    expect(Object.keys(portal).sort()).toEqual(["academy", "student", "students", "user"]);
    expect(Object.keys(portal.academy).sort()).toEqual(["name", "slug"]);
    expect(JSON.stringify(portal)).not.toMatch(/membership|academy_id|academyId|role/);
  });

  it("a RPC portal_contexts não recebe nada do cliente", async () => {
    await requirePortal(A);
    expect(mocks.rpc).toHaveBeenCalledWith("portal_contexts", undefined);
  });
});

describe("requirePortal: 404 a qualquer recusa", () => {
  it.each([
    ["aluno de outra academia pelo slug da A", A, OTHER_ACADEMY_KID],
    ["UUID desconhecido", A, UNKNOWN],
    ["id fora do formato", A, "not-a-uuid"],
    ["id com espaço e outro id", A, `${KID_1} ${KID_2}`],
  ])("%s", async (_label, slug, studentId) => {
    await expect(requirePortal(slug, studentId)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("academia em que a conta não vê ninguém", async () => {
    await expect(requirePortal("academia-c")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("slug inválido não chega ao banco", async () => {
    await expect(requirePortal("../app")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(requirePortal("A B")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("responsável à espera da conferência (linha sem aluno) não entra na academia", async () => {
    mocks.rows = [row(A, null, null, "pending_guardian")];
    await expect(requirePortal(A)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("anônimo vai ao login e volta para o portal da academia", async () => {
    mocks.user = null;
    await expect(requirePortal(A)).rejects.toThrow(
      `NEXT_REDIRECT /login?next=${encodeURIComponent(`/portal/${A}`)}`,
    );
  });

  it("erro do banco não vira 404 silencioso", async () => {
    mocks.rpcError = { message: "deadlock detected" };
    await expect(requirePortal(A)).rejects.toThrow("Falha ao carregar o portal.");
  });
});

describe("contextos da conta", () => {
  it("separa os alunos visíveis das academias à espera da conferência", () => {
    const account = readPortalContexts([
      row(A, KID_1, "Ana (fictícia)", "guardian"),
      row(B, null, null, "pending_guardian"),
      row(B, null, null, "pending_guardian"),
      row(A, SELF, "Pai (fictício)", "intruso"),
      // A forma antiga (responsável sem aluno) não vira aluno nem espera.
      row(A, null, null, "guardian"),
      // pending_guardian nunca vira aluno, mesmo se um dia vier com id.
      row(A, KID_2, "Zeca (fictício)", "pending_guardian"),
    ]);
    expect(account.contexts.map((c) => c.studentId)).toEqual([KID_1]);
    expect(account.pendingAcademies).toEqual([
      { slug: B, name: "Academia B" },
      { slug: A, name: "Academia A" },
    ]);
  });

  it("sem sessão, nada (sem chamar o banco)", async () => {
    mocks.user = null;
    expect(await getPortalAccount()).toEqual({ contexts: [], pendingAcademies: [] });
    expect(await hasPortalAccess()).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o responsável só à espera da conferência também tem portal (vê a explicação)", async () => {
    mocks.rows = [row(A, null, null, "pending_guardian")];
    expect(await hasPortalAccess()).toBe(true);
  });

  it("agrupa por academia, na ordem do banco", async () => {
    const groups = groupByAcademy((await getPortalAccount()).contexts);
    expect(groups.map((g) => [g.slug, g.students.length])).toEqual([
      [A, 3],
      [B, 1],
    ]);
  });
});
