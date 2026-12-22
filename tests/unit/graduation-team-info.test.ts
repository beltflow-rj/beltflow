import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: a Equipe avisa o professor sem ficha (hasProfile) e o aprovador sem faixa
// na ficha (hasBeltProfile). São duas perguntas: uma ficha ativa sem faixa responde sim só à primeira.

const ACADEMY = "11111111-0000-4000-8000-000000000001";

const db = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  filters: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (...args: unknown[]) => {
          db.filters.push([table, ...args]);
          return query;
        },
        not: () => query,
        then: (resolve: (r: unknown) => void) => resolve(db.results[table]),
      };
      return query;
    },
  }),
}));

const { getTeamGraduationInfo } = await import("@/lib/data/graduation");

const member = (id: string, permissions: string[] = []) => ({ id, permissions });
const profile = (membership_id: string, belt: string | null, active = true) => ({
  membership_id,
  belt,
  active,
});

beforeEach(() => {
  db.filters = [];
  db.results = {
    academy_memberships: { data: [], error: null },
    instructors: { data: [], error: null },
  };
});

describe("getTeamGraduationInfo: a ficha de professor de cada vínculo", () => {
  it("separa sem ficha, ficha sem faixa, ficha com faixa e ficha desativada", async () => {
    db.results.academy_memberships!.data = [
      member("sem-ficha"),
      member("sem-faixa"),
      member("com-faixa", ["graduation.approve"]),
      member("desativada", ["graduation.approve"]),
    ];
    db.results.instructors!.data = [
      profile("sem-faixa", null),
      profile("com-faixa", "black"),
      profile("desativada", "black", false),
    ];
    expect(Object.fromEntries(await getTeamGraduationInfo(ACADEMY))).toEqual({
      "sem-ficha": { approves: false, hasProfile: false, hasBeltProfile: false },
      "sem-faixa": { approves: false, hasProfile: true, hasBeltProfile: false },
      "com-faixa": { approves: true, hasProfile: true, hasBeltProfile: true },
      desativada: { approves: true, hasProfile: false, hasBeltProfile: false },
    });
    expect(db.filters).toEqual([
      ["academy_memberships", "academy_id", ACADEMY],
      ["instructors", "academy_id", ACADEMY],
    ]);
  });

  it("ficha antiga desativada não esconde a ativa do mesmo vínculo", async () => {
    db.results.academy_memberships!.data = [member("m1")];
    db.results.instructors!.data = [profile("m1", "black", false), profile("m1", null)];
    expect((await getTeamGraduationInfo(ACADEMY)).get("m1")).toEqual({
      approves: false,
      hasProfile: true,
      hasBeltProfile: false,
    });
  });

  it("falha ao ler as fichas não vira 'sem ficha'", async () => {
    db.results.instructors = { data: null, error: { message: "timeout" } };
    await expect(getTeamGraduationInfo(ACADEMY)).rejects.toThrow("Falha ao carregar a equipe.");
  });
});
