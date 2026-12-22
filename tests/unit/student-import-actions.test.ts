import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto (C2): a prévia da importação leva o dia de hoje DA ACADEMIA à tela, para a
// data de matrícula no futuro sair junto com os outros problemas da linha. O fuso vem da academia da
// URL; sem conseguir ler, a prévia continua e quem recusa é o banco.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };

const mocks = vi.hoisted(() => ({
  timezone: "America/Sao_Paulo",
  settingsFail: false,
  settingsFor: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: "owner", permissions: [] },
    user: { id: "u", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/data/graduation", () => ({ getBeltSystems: async () => [] }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async (academyId: string) => {
    mocks.settingsFor.push(academyId);
    if (mocks.settingsFail) throw new Error("falha");
    return { timezone: mocks.timezone, phone: null, city: null, state: null };
  },
}));
vi.mock("@/lib/data/student-import", () => ({
  commitStudentImport: async () => ({ ok: true, rows: [] }),
  previewStudentImport: async (_academyId: string, rows: unknown[]) => ({
    ok: true,
    rows: rows.map((_, index) => ({
      rowNumber: index + 1,
      outcome: "create",
      errorKey: null,
      errorMessage: null,
      studentId: null,
    })),
  }),
}));

const { previewStudentImportAction } = await import("@/features/students/import-actions");
const { initialActionState } = await import("@/lib/forms");
const { importTemplateCsv } = await import("@/lib/import/students");

const preview = (csv: string, extra: Record<string, string> = {}) => {
  const data = new FormData();
  data.set("file", new File([csv], "alunos.csv", { type: "text/csv" }));
  data.set("dataNotice", "on");
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return previewStudentImportAction(ACADEMY.slug, initialActionState, data);
};
const CSV = "Aluno;Nasc.\nAna;10/05/1990\n";

beforeEach(() => {
  mocks.timezone = "America/Sao_Paulo";
  mocks.settingsFail = false;
  mocks.settingsFor = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  // 22h30 do dia 22 em São Paulo; 14h30 do dia 23 em Auckland.
  vi.setSystemTime(new Date("2026-12-23T01:30:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("previewStudentImportAction: o dia de hoje da academia", () => {
  it("sai no fuso da academia, não no do servidor", async () => {
    expect((await preview(CSV)).data?.today).toBe("2026-12-22");
    mocks.timezone = "Pacific/Auckland";
    expect((await preview(CSV)).data?.today).toBe("2026-12-23");
  });

  it("a academia é a da URL, nunca a do formulário", async () => {
    await preview(CSV, { academy_id: "22222222-0000-4000-8000-000000000002" });
    expect(mocks.settingsFor).toEqual([ACADEMY.id]);
  });

  it("sem conseguir ler o fuso, a prévia sai do mesmo jeito", async () => {
    mocks.settingsFail = true;
    const state = await preview(CSV);
    expect(state.status).toBe("success");
    expect(state.data?.today).toBeNull();
    expect(state.data?.counts.toCreate).toBe(1);
  });

  it("vai também quando a planilha só tem a linha de exemplo", async () => {
    const state = await preview(importTemplateCsv());
    expect(state.data?.rows).toEqual([]);
    expect(state.data?.today).toBe("2026-12-22");
  });
});
