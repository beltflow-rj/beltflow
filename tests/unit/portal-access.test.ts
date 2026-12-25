import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07a — a situação do acesso ao portal do lado da equipe (src/lib/data/portal-access.ts):
// sem acesso, convite pendente com a validade (vencido também, para a tela oferecer um novo) e
// ativo desde o aceite do convite que ligou ESTA conta. E o aluno cancelado, que sai do portal na
// hora: a ficha dele e a do responsável precisam saber disso.

type Row = Record<string, unknown>;
/** As linhas de cada tabela; o "banco" aplica os filtros por aluno que a consulta mandar. */
const db = vi.hoisted(() => ({ rows: {} as Record<string, Row[]>, down: false }));

function answer(input: RequestInfo | URL): Response {
  const url = new URL(String(input));
  if (db.down) return Response.json({ message: "falha" }, { status: 500 });
  const rows = (db.rows[url.pathname.split("/").at(-1) ?? ""] ?? []).filter((row) => {
    const student = row.students as Row | undefined;
    const status = url.searchParams.get("students.status");
    const archived = url.searchParams.get("students.archived_at");
    return (
      (status === null || status !== `neq.${String(student?.status)}`) &&
      (archived !== "is.null" || student?.archived_at === null)
    );
  });
  return Response.json(rows);
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () =>
    createClient("http://127.0.0.1:55321", "sb_publishable_teste_unitario_000000000", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: async (input: RequestInfo | URL) => answer(input) },
    }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));

const { getGuardianPortalAccess, getStudentPortalAccess, isFollowedByGuardian, portalAccessFrom } =
  await import("@/lib/data/portal-access");

const PROFILE = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_PROFILE = "aaaaaaaa-0000-4000-8000-000000000002";
const inv = (over: Partial<Parameters<typeof portalAccessFrom>[1][number]> = {}) => ({
  id: "55555555-0000-4000-8000-000000000001",
  expires_at: "2026-12-26T12:00:00Z",
  accepted_at: null,
  accepted_by: null,
  revoked_at: null,
  ...over,
});

describe("portalAccessFrom", () => {
  it("sem conta e sem convite: sem acesso", () => {
    expect(portalAccessFrom(null, [])).toEqual({ state: "none" });
  });

  it("convite sem aceite e sem revogação: pendente, com a validade", () => {
    expect(portalAccessFrom(null, [inv()])).toEqual({
      state: "pending",
      invitationId: "55555555-0000-4000-8000-000000000001",
      expiresAt: "2026-12-26T12:00:00Z",
    });
  });

  it("convite revogado ou aceito por outra conta (acesso revogado depois): sem acesso", () => {
    expect(
      portalAccessFrom(null, [
        inv({ revoked_at: "2026-12-20T00:00:00Z" }),
        inv({ accepted_at: "2026-12-01T00:00:00Z", accepted_by: OTHER_PROFILE }),
      ]),
    ).toEqual({ state: "none" });
  });

  it("conta ligada: ativo desde o aceite do convite DESTA conta", () => {
    expect(
      portalAccessFrom(PROFILE, [
        inv({ accepted_at: "2026-12-15T10:00:00Z", accepted_by: PROFILE }),
        inv({ accepted_at: "2026-11-01T10:00:00Z", accepted_by: OTHER_PROFILE }),
      ]),
    ).toEqual({ state: "active", since: "2026-12-15T10:00:00Z" });
  });

  it("conta ligada sem convite aceito por ela: ativo, sem data", () => {
    expect(portalAccessFrom(PROFILE, [inv()])).toEqual({ state: "active", since: null });
  });
});

describe("a mesma pessoa no outro cadastro, com este e-mail", () => {
  const ACADEMY = "11111111-0000-4000-8000-000000000001";
  const ID = "44444444-0000-4000-8000-000000000001";
  const row = (full_name: string, email: string | null = "paulo@exemplo.test"): Row => ({
    ...{ profile_id: null, full_name, email },
  });
  const twins = async () => [
    (await getStudentPortalAccess(ACADEMY, ID)).twin,
    (await getGuardianPortalAccess(ACADEMY, ID)).access.twin,
  ];
  beforeEach(() => {
    db.down = false;
    db.rows = { student_guardians: [], portal_invitations: [] };
  });

  it("o aluno que também é responsável, e o responsável que também treina", async () => {
    Object.assign(db.rows, { students: [row("Paulo Reis")], guardians: [row("PAULO  REIS")] });
    expect(await twins()).toEqual(["guardian", "student"]);
  });

  it("outro nome com o mesmo e-mail é outra pessoa; sem e-mail, não há o que comparar", async () => {
    Object.assign(db.rows, { students: [row("Paulo Reis")], guardians: [row("Joana Reis")] });
    expect(await twins()).toEqual([undefined, undefined]);
    const none = [row("Paulo Reis", null)];
    Object.assign(db.rows, { students: none, guardians: none });
    expect(await twins()).toEqual([undefined, undefined]);
  });
});

describe("aluno cancelado", () => {
  const ACADEMY = "11111111-0000-4000-8000-000000000001";
  const STUDENT = "44444444-0000-4000-8000-000000000001";
  const GUARDIAN = "66666666-0000-4000-8000-000000000001";
  const link = (student: Row): Row => ({
    guardian_id: GUARDIAN,
    student_id: STUDENT,
    relationship: "mother",
    is_legal_guardian: true,
    verified_at: "2026-12-19T13:05:00Z",
    verified_by: null,
    guardians: { profile_id: PROFILE },
    students: {
      full_name: "Bia Menor",
      birth_date: "2016-05-10",
      status: "active",
      archived_at: null,
      ...student,
    },
  });

  beforeEach(() => {
    db.rows = { guardians: [{ profile_id: PROFILE }], portal_invitations: [] };
    db.down = false;
  });

  it.each([
    ["ativo", {}, true],
    ["cancelado", { status: "cancelled" }, false],
    ["arquivado", { archived_at: "2026-12-20T12:00:00Z" }, false],
  ] as const)("menor %s: só conta quem aparece no portal", async (_name, student, followed) => {
    db.rows.student_guardians = [link(student)];
    expect(await isFollowedByGuardian(ACADEMY, STUDENT)).toBe(followed);
  });

  it("os vínculos do responsável dizem quem está cancelado; o arquivado nem aparece", async () => {
    const inactives = async (student: Row) => {
      db.rows.student_guardians = [link(student)];
      return (await getGuardianPortalAccess(ACADEMY, GUARDIAN)).links.map((l) => l.inactive);
    };
    expect(await inactives({})).toEqual([false]);
    expect(await inactives({ status: "cancelled" })).toEqual([true]);
    expect(await inactives({ archived_at: "2026-12-20T12:00:00Z" })).toEqual([]);
  });

  it("o que Desfazer volta atrás é todo vínculo conferido, também o do arquivado e o sem a marca", async () => {
    const student = (id: string, full_name: string, over: Row = {}, kid: Row = {}) => ({
      ...link({ full_name, ...kid }),
      student_id: id,
      ...over,
    });
    db.rows.student_guardians = [
      student("s-theo", "Theo"),
      student("s-nina", "Nina", { verified_at: null }),
      student("s-beto", "Beto", {}, { archived_at: "2026-12-20T12:00:00Z" }),
      student("s-caio", "Caio", {}, { status: "cancelled" }),
      student("s-bia", "Bia", { is_legal_guardian: false }),
    ];
    const { links, verified } = await getGuardianPortalAccess(ACADEMY, GUARDIAN);
    expect(verified).toEqual([
      { id: "s-beto", name: "Beto" },
      { id: "s-bia", name: "Bia" },
      { id: "s-caio", name: "Caio" },
      { id: "s-theo", name: "Theo" },
    ]);
    expect(links.map((l) => l.studentName)).toEqual(["Bia", "Caio", "Nina", "Theo"]);
  });

  it("falha do banco lança: a ficha avisa que não carregou", async () => {
    db.down = true;
    await expect(isFollowedByGuardian(ACADEMY, STUDENT)).rejects.toThrow(
      "Falha ao carregar o acesso ao portal.",
    );
  });
});
