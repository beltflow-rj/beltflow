import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: as recusas de unlink_guardian na frase de quem está desvinculando. A
// mensagem padrão das duas regras do menor fala com quem ativa o aluno ou envia a foto dele, e
// mandaria a pessoa fazer o que ela não pediu.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const STUDENT = "22222222-0000-4000-8000-000000000002";
const GUARDIAN = "33333333-0000-4000-8000-000000000003";

const mocks = vi.hoisted(() => ({
  rpcCalls: [] as [string, Record<string, unknown>][],
  rpcError: null as { message: string } | null,
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("@/lib/data/academies", () => ({ requireAcademy: async () => ({ academy: ACADEMY }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      mocks.rpcCalls.push([name, args]);
      return { data: null, error: mocks.rpcError };
    },
  }),
}));

const { unlinkGuardianAction } = await import("@/features/students/actions");
const { translateDbError } = await import("@/lib/errors");
const { initialActionState } = await import("@/lib/forms");

/** Desvincula com a recusa do banco dada (null: ele aceita). */
function unlink(refusal: string | null = null) {
  mocks.rpcError = refusal ? { message: refusal } : null;
  return unlinkGuardianAction(ACADEMY.slug, STUDENT, GUARDIAN, initialActionState);
}

beforeEach(() => {
  mocks.rpcCalls = [];
  mocks.revalidated = [];
});

describe("unlinkGuardianAction", () => {
  it("menor com foto: manda remover a foto, e não vincular alguém para guardá-la", async () => {
    const state = await unlink("minor_photo_requires_guardian");
    expect(state.status).toBe("error");
    expect(state.message).not.toBe(translateDbError({ message: "minor_photo_requires_guardian" }));
    expect(state.message).toContain("Remova a foto do aluno antes de desvincular.");
    // Na suspensa o banco também recusa remover a foto: a saída é a equipe BeltFlow.
    expect(state.message).toMatch(/suspensa, fale com a equipe BeltFlow\.$/);
    expect(mocks.revalidated).toEqual([]);
  });

  it("menor ativo: manda vincular outro responsável legal antes de desvincular", async () => {
    const state = await unlink("minor_requires_guardian");
    expect(state.status).toBe("error");
    expect(state.message).not.toBe(translateDbError({ message: "minor_requires_guardian" }));
    expect(state.message).toContain("Vincule outro responsável legal antes de desvincular este.");
  });

  it("as outras recusas saem com a mensagem padrão", async () => {
    for (const refusal of ["forbidden", "not_found"])
      expect(await unlink(refusal)).toEqual({
        status: "error",
        message: translateDbError({ message: refusal }),
      });
  });

  it("aceito: desvincula o par certo e atualiza a ficha do aluno", async () => {
    expect((await unlink()).status).toBe("success");
    expect(mocks.rpcCalls).toEqual([
      ["unlink_guardian", { p_student_id: STUDENT, p_guardian_id: GUARDIAN }],
    ]);
    expect(mocks.revalidated).toEqual([`/app/${ACADEMY.slug}/students/${STUDENT}`]);
  });
});
