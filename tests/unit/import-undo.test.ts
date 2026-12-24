import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  IMPORT_UNDO_DAYS,
  UNDO_CONFIRMED_FIELD,
  UNDO_KEEP_LABELS,
  UNDO_KEEP_REASONS,
} from "@/lib/import/undo";

// Sprint 11b — desfazer uma importação: a tela diz o que o banco devolve, e a ação conta o que ele apagou.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const IMPORT = "a0000000-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({
  role: "owner",
  calls: [] as unknown[][],
  result: { data: [] as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => void mocks.revalidated.push(path),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: [] },
    user: { id: "u", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (...call: unknown[]) => {
      mocks.calls.push(call);
      return mocks.result;
    },
  }),
}));
const { undoStudentImportAction } = await import("@/features/students/import-actions");
const SEEN = ["b0000000-0000-4000-8000-000000000001", "b0000000-0000-4000-8000-000000000003"];
function run(id = IMPORT, confirmed: string | null = JSON.stringify(SEEN)) {
  const formData = new FormData();
  if (confirmed !== null) formData.set(UNDO_CONFIRMED_FIELD, confirmed);
  return undoStudentImportAction(ACADEMY.slug, id, { status: "idle" }, formData);
}
const row = (n: number, reason: string | null) => ({
  student_id: `b0000000-0000-4000-8000-00000000000${n}`,
  full_name: `Aluno ${n}`,
  registration_number: n,
  outcome: reason ? "keep" : "remove",
  reason,
});

beforeEach(() => {
  Object.assign(mocks, {
    role: "owner",
    calls: [],
    result: { data: [], error: null },
    revalidated: [],
  });
});

describe("o espelho do banco", () => {
  const dir = join(__dirname, "..", "..", "supabase", "migrations");
  const sql = readdirSync(dir)
    .sort()
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .filter((text) => /function public\.undo_student_import/.test(text))
    .at(-1)!;

  it("todo motivo do banco tem frase, e nenhuma sobra", () => {
    const body = sql.slice(sql.indexOf("function public.undo_student_import"));
    const reasons = new Set([...body.matchAll(/then '([a-z]+)'/g)].map((match) => match[1]));
    reasons.delete("remove");
    expect([...reasons].sort()).toEqual([...UNDO_KEEP_REASONS].sort());
    expect(Object.keys(UNDO_KEEP_LABELS).sort()).toEqual([...UNDO_KEEP_REASONS].sort());
  });

  it("o prazo da tela é o do banco", () =>
    expect(sql).toContain(`v_import.created_at <= now() - interval '${IMPORT_UNDO_DAYS} days'`));
});

describe("undoStudentImportAction", () => {
  it("grava na academia da URL e conta o que o banco apagou", async () => {
    mocks.result.data = [row(1, null), row(2, "attendance"), row(3, null)];
    expect(await run()).toEqual({
      status: "success",
      message: "2 alunos apagados. Você pode importar a planilha corrigida.",
    });
    expect(mocks.calls).toEqual([
      [
        "undo_student_import",
        { p_academy_id: ACADEMY.id, p_import_id: IMPORT, p_commit: true, p_confirmed: SEEN },
      ],
    ]);
    expect(mocks.revalidated).toContain("/app/academia/students");
  });

  it.each([null, "", "[]", "{}", '["x"]'])(
    "lista confirmada %s: nem chega ao banco",
    async (list) => {
      expect((await run(IMPORT, list)).status).toBe("error");
      expect(mocks.calls).toEqual([]);
    },
  );

  it("todos em uso: diz que nada saiu e atualiza a lista", async () => {
    mocks.result.data = [row(1, "note")];
    expect(await run()).toMatchObject({ status: "error" });
    expect(mocks.revalidated).toEqual(["/app/academia/students/import/undo"]);
  });

  it("prazo vencido e id malformado viram frase, nunca o erro bruto", async () => {
    mocks.result = { data: null, error: { message: "import_undo_expired" } };
    expect((await run()).message).toContain("mais de 7 dias");
    mocks.calls = [];
    expect((await run("x' or 1=1")).status).toBe("error");
    expect(mocks.calls).toEqual([]);
  });

  it.each(["instructor", "financial"])("%s é recusado antes do banco", async (role) => {
    mocks.role = role;
    expect((await run()).status).toBe("error");
    expect(mocks.calls).toEqual([]);
  });
});
