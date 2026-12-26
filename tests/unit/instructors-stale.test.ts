import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: a ficha de professor que mudou depois que a tela abriu não é gravada por
// cima (`stale_record`). O nome e a faixa dela vão para o histórico e para o certificado: salvar uma
// tela velha desfaria a correção de outra pessoa sem ninguém ver.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const INSTRUCTOR = "22222222-0000-4000-8000-000000000002";
const READ_AT = "2026-12-10T12:00:00.123456+00:00";
// O mesmo milissegundo: comparar por Date diria que nada mudou.
const CHANGED_AT = "2026-12-10T12:00:00.123999+00:00";

const mocks = vi.hoisted(() => ({
  /** Fichas do banco: id da academia, id da ficha e a última mudança. */
  rows: [] as { academy_id: string; id: string; updated_at: string }[],
  readError: null as { message: string } | null,
  reads: 0,
  rpcCalls: [] as [string, Record<string, unknown>][],
  rpcError: null as { message: string } | null,
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("@/lib/data/academies", () => ({ requireAcademy: async () => ({ academy: ACADEMY }) }));
// O envio repetido: repeated-send-actions.test.ts.
vi.mock("@/lib/data/repeated-send", async (original) => ({
  ...(await original<typeof import("@/lib/data/repeated-send")>()),
  repeatedSend: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const filters: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          filters[column] = value;
          return query;
        },
        maybeSingle: async () => {
          mocks.reads += 1;
          if (table !== "instructors") throw new Error(`tabela inesperada: ${table}`);
          const row = mocks.rows.find(
            (r) => r.academy_id === filters.academy_id && r.id === filters.id,
          );
          return { data: mocks.readError ? null : (row ?? null), error: mocks.readError };
        },
      };
      return query;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      mocks.rpcCalls.push([name, args]);
      return { data: null, error: mocks.rpcError };
    },
  }),
}));

const { saveInstructorAction } = await import("@/features/academy/actions");
const { GENERIC_ERROR, translateDbError } = await import("@/lib/errors");
const { initialActionState } = await import("@/lib/forms");

const FIELDS = {
  fullName: "Mestre Fictício",
  belt: "black",
  degree: "3",
  membershipId: "",
  active: "on",
};
function save(updatedAt: string | null, instructorId: string | null = INSTRUCTOR) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(FIELDS)) formData.set(name, value);
  if (updatedAt !== null) formData.set("updatedAt", updatedAt);
  return saveInstructorAction(ACADEMY.slug, instructorId, initialActionState, formData);
}

beforeEach(() => {
  mocks.rows = [{ academy_id: ACADEMY.id, id: INSTRUCTOR, updated_at: READ_AT }];
  mocks.readError = null;
  mocks.reads = 0;
  mocks.rpcCalls = [];
  mocks.rpcError = null;
  mocks.revalidated = [];
});

describe("saveInstructorAction: tela velha", () => {
  it("a ficha não mudou: grava", async () => {
    expect((await save(READ_AT)).status).toBe("success");
    expect(mocks.rpcCalls.map(([name, args]) => [name, args.p_instructor_id])).toEqual([
      ["save_instructor", INSTRUCTOR],
    ]);
    expect(mocks.revalidated).toEqual([`/app/${ACADEMY.slug}/instructors`]);
  });

  it("a ficha mudou: recusa sem gravar, e devolve o que foi digitado", async () => {
    mocks.rows[0]!.updated_at = CHANGED_AT;
    const state = await save(READ_AT);
    expect(state).toEqual({
      status: "error",
      message: translateDbError({ message: "stale_record" }),
      values: { ...FIELDS, updatedAt: READ_AT },
    });
    expect(mocks.rpcCalls).toEqual([]);
    expect(mocks.revalidated).toEqual([]);
  });

  it("sem a data da leitura (tela de antes desta versão), recusa também", async () => {
    expect((await save(null)).message).toBe(translateDbError({ message: "stale_record" }));
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("professor novo não tem o que comparar", async () => {
    expect((await save(null, null)).status).toBe("success");
    expect(mocks.reads).toBe(0);
    expect(mocks.rpcCalls).toHaveLength(1);
  });

  it("ficha de outra academia: quem recusa é o banco, sem dizer que ela existe", async () => {
    mocks.rows[0]!.academy_id = "99999999-0000-4000-8000-000000000009";
    mocks.rpcError = { message: "not_found" };
    expect((await save(READ_AT)).message).toBe(translateDbError({ message: "not_found" }));
    expect(mocks.rpcCalls).toHaveLength(1);
  });

  it("sem conseguir conferir, não grava", async () => {
    mocks.readError = { message: "fetch failed" };
    expect(await save(READ_AT)).toEqual({
      status: "error",
      message: GENERIC_ERROR,
      values: { ...FIELDS, updatedAt: READ_AT },
    });
    expect(mocks.rpcCalls).toEqual([]);
  });
});
