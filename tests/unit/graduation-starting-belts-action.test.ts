import { beforeEach, describe, expect, it, vi } from "vitest";

import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import type { StartingBeltsResult } from "@/lib/graduation/starting-belts";
import type { AcademyRole } from "@/lib/permissions/roles";

// Sprint 10d: a Server Action de "Conferir faixas" e a volta para a lista na página individual.
// - a academia vem sempre de requireAcademy(slug), e só quem aprova chega ao banco;
// - o Zod barra a forma errada antes da RPC, que confere cada aluno contra a academia;
// - tudo ou nada: com uma recusa, nada é gravado, o motivo volta por aluno, em chave nossa, e a lista
//   é refeita, porque ela oferecia quem o banco não aceita mais.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const OTHER = "22222222-0000-4000-8000-000000000002";
const LEVEL = "55555555-0000-4000-8000-000000000001";
const student = (n: number) => `44444444-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LIST = "/app/academia/graduation/confirm";

const mocks = vi.hoisted(() => ({
  role: "owner" as AcademyRole,
  permissions: [] as string[],
  rpcCalls: [] as [string, Record<string, unknown>][],
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: mocks.role, permissions: mocks.permissions },
      user: { id: "u", email: "", fullName: "" },
    };
  },
}));
vi.mock("@/lib/data/classes", () => ({ studentExists: async () => true }));
vi.mock("@/lib/data/graduation", () => ({
  graduationInAcademy: async () => true,
  levelInAcademy: async () => true,
  membershipInAcademy: async () => true,
  systemInAcademy: async () => true,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      mocks.rpcCalls.push([name, args]);
      return mocks.rpcResult;
    },
  }),
}));

const { approveGraduationAction, confirmStartingBeltAction, confirmStartingBeltsAction } =
  await import("@/features/graduation/actions");

const line = (n: number, over: Record<string, unknown> = {}) => ({
  student_id: student(n),
  level_id: LEVEL,
  degree: 2,
  belt_since: "2024-03-01",
  degree_since: null as string | null,
  ...over,
});

const IDLE: ActionState<StartingBeltsResult> = { status: "idle" };
function confirm(rows: unknown, extra: Record<string, string> = {}, slug = ACADEMY.slug) {
  const data = new FormData();
  data.set("rows", typeof rows === "string" ? rows : JSON.stringify(rows));
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return confirmStartingBeltsAction(slug, IDLE, data);
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.permissions = [];
  mocks.rpcCalls = [];
  mocks.rpcResult = { data: null, error: null };
  mocks.revalidated = [];
});

describe("confirmStartingBeltsAction", () => {
  it("manda as linhas para a academia da URL (academy_id do formulário é ignorado) e atualiza as telas", async () => {
    mocks.rpcResult.data = [
      { student_id: student(1), error_key: null },
      { student_id: student(2), error_key: null },
    ];
    const rows = [line(1), line(2, { degree_since: "2025-06-01" })];
    const state = await confirm(rows, { academy_id: OTHER, p_academy_id: OTHER });
    expect(mocks.rpcCalls).toEqual([
      ["confirm_starting_belts", { p_academy_id: ACADEMY.id, p_rows: rows }],
    ]);
    expect(state).toEqual({
      status: "success",
      message: "2 faixas confirmadas.",
      data: { left: [student(1), student(2)], finished: true },
    });
    // A própria lista (os próximos da página), Graduações, alunos, início e as fichas.
    expect(mocks.revalidated).toEqual(
      expect.arrayContaining([
        LIST,
        "/app/academia/graduation",
        "/app/academia/students",
        "/app/academia",
        "/app/[academySlug]/students/[studentId]",
      ]),
    );
  });

  it.each<[string, AcademyRole, string[]]>([
    ["professor sem a marca", "instructor", []],
    ["administrador, mesmo com a marca", "admin", ["graduation.approve"]],
    ["financeiro", "financial", []],
  ])("%s: recusado antes do banco", async (_who, role, permissions) => {
    mocks.role = role;
    mocks.permissions = permissions;
    const state = await confirm([line(1)]);
    expect(state).toEqual({
      status: "error",
      message: translateDbError({ message: "forbidden" }),
    });
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("professor com a marca confirma", async () => {
    mocks.role = "instructor";
    mocks.permissions = ["graduation.approve"];
    mocks.rpcResult.data = [{ student_id: student(1), error_key: null }];
    await expect(confirm([line(1)])).resolves.toMatchObject({
      status: "success",
      message: "1 faixa confirmada.",
    });
  });

  it("academia de outro endereço: 404, sem ir ao banco", async () => {
    await expect(confirm([line(1)], {}, "outra")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.rpcCalls).toEqual([]);
  });

  it.each<[string, unknown]>([
    ["sem JSON", "não é json"],
    ["lista vazia", []],
    ["mais de 50", Array.from({ length: 51 }, (_, i) => line(i + 1))],
    ["aluno repetido", [line(1), line(1)]],
    ["sem a data da faixa", [line(1, { belt_since: null })]],
    ["chave a mais", [line(1, { justification: "Conferido com o mestre dele." })]],
  ])("%s: barrado antes do banco", async (_what, rows) => {
    await expect(confirm(rows)).resolves.toEqual({
      status: "error",
      message: translateDbError({ message: "invalid_graduation_input" }),
    });
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("recusa numa linha: nada foi gravado, o motivo volta por aluno e a lista é refeita", async () => {
    mocks.rpcResult.data = [
      { student_id: student(1), error_key: null },
      { student_id: student(2), error_key: "justification_required" },
      { student_id: student(3), error_key: "duplicate key value violates unique constraint" },
    ];
    const state = await confirm([line(1), line(2), line(3)]);
    expect(state).toEqual({
      status: "error",
      message: "Nada foi gravado. Confira os alunos com aviso e confirme de novo.",
      data: {
        // Só chave nossa vai ao navegador: a mensagem bruta do banco, nunca.
        errors: { [student(2)]: "justification_required", [student(3)]: "" },
        left: [],
        finished: false,
      },
    });
    expect(mocks.revalidated).toContain(LIST);
  });

  it("a resposta anterior se perdeu: diz que já estavam confirmados e refaz a lista sem eles", async () => {
    mocks.rpcResult.data = [
      { student_id: student(1), error_key: "belt_already_confirmed" },
      { student_id: student(2), error_key: "belt_already_confirmed" },
    ];
    await expect(confirm([line(1), line(2)])).resolves.toEqual({
      status: "error",
      message: "Nada foi gravado agora. 2 alunos já estavam confirmados e saíram da lista.",
      data: { errors: {}, left: [student(1), student(2)], finished: true },
    });
    expect(mocks.revalidated).toContain(LIST);
  });

  it("erro da chamada inteira: traduzido, nunca bruto", async () => {
    mocks.rpcResult.error = { message: "approver_profile_required" };
    await expect(confirm([line(1)])).resolves.toEqual({
      status: "error",
      message: translateDbError({ message: "approver_profile_required" }),
    });
    mocks.rpcResult.error = { message: "canceling statement due to statement timeout" };
    const state = await confirm([line(1)]);
    expect(state.message).toBe(translateDbError({}));
    expect(mocks.revalidated).toEqual([]);
  });
});

describe("confirmStartingBeltAction (página individual)", () => {
  function confirmOne(extra: Record<string, string> = {}) {
    const data = new FormData();
    const fields = { levelId: LEVEL, degree: "2", beltSince: "2024-03-01", ...extra };
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return confirmStartingBeltAction(ACADEMY.slug, student(1), { status: "idle" }, data);
  }

  it("sem ter vindo da lista, volta para a ficha, na seção Graduação, com o aviso", async () => {
    await expect(confirmOne()).rejects.toThrow(
      `REDIRECT /app/academia/students/${student(1)}?graduacao=confirmada#graduacao`,
    );
    expect(mocks.revalidated).toContain(LIST);
  });

  it("vindo da lista, volta para a página dela", async () => {
    await expect(confirmOne({ lista: "1" })).rejects.toThrow(
      /^REDIRECT \/app\/academia\/graduation\/confirm$/,
    );
    await expect(confirmOne({ lista: "3" })).rejects.toThrow(`REDIRECT ${LIST}?pagina=3`);
  });

  it("o campo só leva número: um endereço forjado cai na ficha", async () => {
    for (const lista of ["https://evil.test", "//evil.test", "0", "2&x=1"])
      await expect(confirmOne({ lista })).rejects.toThrow(
        `REDIRECT /app/academia/students/${student(1)}`,
      );
  });
});

describe("approveGraduationAction", () => {
  it("aprovou: volta para a ficha, na seção Graduação, com o aviso e sem dado do aluno", async () => {
    const data = new FormData();
    data.set("levelId", LEVEL);
    data.set("degree", "0");
    data.set("graduatedOn", "2026-12-01");
    await expect(
      approveGraduationAction(ACADEMY.slug, student(1), { status: "idle" }, data),
    ).rejects.toThrow(`REDIRECT /app/academia/students/${student(1)}?graduacao=aprovada#graduacao`);
    expect(mocks.rpcCalls.map(([name]) => name)).toEqual(["approve_graduation"]);
  });
});
