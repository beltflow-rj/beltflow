import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BaselineEditor } from "@/components/results/baseline-form";
import {
  BASELINE_EMPTY_MESSAGE,
  BASELINE_FIELDS,
  hasNoNumber,
  reportedBaselineSchema,
} from "@/features/results/schemas";
import { RESULT_METRICS } from "@/lib/actions/metrics";
import {
  decimalInput,
  formatWeeklyHours,
  type ReportedBaseline,
  reportedFor,
} from "@/lib/actions/reported-baseline";
import { subjectCsv } from "@/lib/export/academy";
import { type AcademyRole, can } from "@/lib/permissions/roles";

// Sprint 12: os números de antes informados pela academia.

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({
  role: "owner",
  rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: ACADEMY_ID, slug, name: "Academia Sintética" },
    membership: { role: mocks.role },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
const { clearReportedBaselineAction, saveReportedBaselineAction } =
  await import("@/features/results/actions");

const NOTHING: ReportedBaseline = {
  period: null,
  source: null,
  attendanceRate: null,
  delinquencyRate: null,
  overdueCount: null,
  dueCount: null,
  newEnrollments: null,
  activeStudents: null,
  leftStudents: null,
  adminHours: null,
  adminHoursNow: null,
  adminHoursNowOn: null,
  updatedAt: "2027-01-20T12:00:00.123456+00:00",
};
const blank = Object.fromEntries(BASELINE_FIELDS.map((f) => [f, ""]));
const parse = (values: Record<string, string>) =>
  reportedBaselineSchema.safeParse({ ...blank, ...values });
const errorsOf = (values: Record<string, string>) => {
  const parsed = parse(values);
  return parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0]));
};
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeEach(() => {
  mocks.role = "owner";
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
});

describe("o número ao lado de cada indicador", () => {
  it("sem nada informado, ou no indicador que a folha não tem: nada, nunca zero", () => {
    for (const metric of RESULT_METRICS) {
      expect(reportedFor(metric, null)).toBeNull();
      expect(reportedFor(metric, NOTHING)).toBeNull();
    }
    const all = { ...NOTHING, attendanceRate: 1, newEnrollments: 1, adminHours: 1 };
    for (const metric of [
      "lead_conversion",
      "reengagement",
      "paid_after_reminder",
      "graduations",
    ] as const)
      expect(reportedFor(metric, all)).toBeNull();
  });

  it("zero informado é zero", () => {
    expect(reportedFor("attendance_rate", { ...NOTHING, attendanceRate: 0 })?.value).toBe("0,0%");
    expect(reportedFor("new_enrollments", { ...NOTHING, newEnrollments: 0 })?.value).toBe("0");
  });

  it("inadimplência: a porcentagem, ou a conta das quantidades com a diferença dita", () => {
    expect(reportedFor("delinquency_rate", { ...NOTHING, delinquencyRate: 15 })).toEqual({
      value: "15,0%",
      detail: null,
    });
    expect(reportedFor("delinquency_rate", { ...NOTHING, overdueCount: 12, dueCount: 80 })).toEqual(
      {
        value: "15,0%",
        detail: "12 de 80 mensalidades; conta a quantidade, não o valor.",
      },
    );
    expect(
      reportedFor("delinquency_rate", { ...NOTHING, overdueCount: 0, dueCount: 80 })?.value,
    ).toBe("0,0%");
  });

  it("retenção aproximada: só com os ativos e quem saiu", () => {
    expect(reportedFor("retention", { ...NOTHING, activeStudents: 100 })).toBeNull();
    expect(reportedFor("retention", { ...NOTHING, activeStudents: 100, leftStudents: 8 })).toEqual({
      value: "92,0%",
      detail: "Aproximada: saíram 8 no mês, de 100 ativos.",
    });
    expect(
      reportedFor("retention", { ...NOTHING, activeStudents: 1, leftStudents: 1 })?.detail,
    ).toBe("Aproximada: saiu 1 no mês, de 1 ativo.");
  });

  it("horas e o valor que volta para o campo usam vírgula", () => {
    expect(formatWeeklyHours(10)).toBe("10 h por semana");
    expect(formatWeeklyHours(2.5)).toBe("2,5 h por semana");
    expect(decimalInput(62.5)).toBe("62,5");
    expect(decimalInput(0)).toBe("0");
    expect(decimalInput(null)).toBe("");
  });
});

describe("o que a pessoa digita", () => {
  it("aceita vírgula, ponto, % e milhar; vazio é nulo", () => {
    const parsed = parse({
      attendanceRate: " 62,5 % ",
      adminHours: "7.5",
      overdueCount: "0",
      dueCount: "1.200",
      period: "  dezembro de 2026 ",
    });
    expect(parsed.data).toMatchObject({
      attendanceRate: 62.5,
      adminHours: 7.5,
      overdueCount: 0,
      dueCount: 1200,
      newEnrollments: null,
      period: "dezembro de 2026",
      source: null,
    });
  });

  it("o número que volta para o campo é aceito de novo", () => {
    for (const n of [0, 7.5, 62.5, 100])
      expect(parse({ attendanceRate: decimalInput(n) }).data?.attendanceRate).toBe(n);
    for (const n of [0, 999, 1200, 100000])
      expect(parse({ newEnrollments: decimalInput(n) }).data?.newEnrollments).toBe(n);
  });

  it.each([
    [{ attendanceRate: "100,1" }, "attendanceRate"],
    [{ attendanceRate: "62,55" }, "attendanceRate"],
    [{ attendanceRate: "-1" }, "attendanceRate"],
    [{ attendanceRate: "umas 20" }, "attendanceRate"],
    [{ adminHours: "169" }, "adminHours"],
    [{ newEnrollments: "3,5" }, "newEnrollments"],
    [{ newEnrollments: "100001" }, "newEnrollments"],
    [{ activeStudents: "0" }, "activeStudents"],
    [{ delinquencyRate: "10", overdueCount: "1", dueCount: "10" }, "delinquencyRate"],
    [{ overdueCount: "3" }, "dueCount"],
    [{ dueCount: "3" }, "overdueCount"],
    [{ overdueCount: "4", dueCount: "3" }, "overdueCount"],
    [{ leftStudents: "3" }, "activeStudents"],
    [{ leftStudents: "4", activeStudents: "3" }, "leftStudents"],
    [{ newEnrollments: "1", period: "a".repeat(61) }, "period"],
    [{ newEnrollments: "1", source: "a\nb" }, "source"],
  ] as [Record<string, string>, string][])("recusa %j no campo %s", (values, field) => {
    expect(errorsOf(values)).toEqual([field]);
  });

  it("só o período não é número; zero é", () => {
    expect(hasNoNumber(parse({ period: "dezembro" }).data!)).toBe(true);
    expect(hasNoNumber(parse({ newEnrollments: "0" }).data!)).toBe(false);
  });
});

it("quem só sabe alunos por aula aprende a conta, em vez de deixar vazio (D-S16-5)", () => {
  const idle = async () => ({ status: "idle" as const });
  const html = renderToStaticMarkup(
    createElement(BaselineEditor, { save: idle, clear: idle, initial: {}, saved: false }),
  );
  expect(/<p id="field-attendanceRate-hint"[^>]*>([^<]*)</.exec(html)![1]).toBe(
    "De cada 100 presenças esperadas, quantas vieram. Só sabe alunos por aula? Divida pelos matriculados na turma: 15 de 30 dá 50.",
  );
});

it("na exportação, porcentagem e horas saem com vírgula", () => {
  const csv = subjectCsv("reported_baselines", [
    { attendance_rate: 62.5, admin_hours: 7.5, new_enrollments: 5 },
  ]);
  expect(csv).toContain("62,5");
  expect(csv).toContain("7,5");
  expect(csv).not.toMatch(/\d\.\d/);
});

describe("gravar e apagar", () => {
  it("manda a academia da URL, e não a do formulário; vazio vai nulo", async () => {
    const state = await saveReportedBaselineAction(
      "academia-a",
      null,
      { status: "idle" },
      form({ attendanceRate: "62,5", academy_id: "outra", p_academy_id: "outra" }),
    );
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_reported_baseline", {
      p_academy_id: ACADEMY_ID,
      p_period: null,
      p_source: null,
      p_attendance_rate: 62.5,
      p_delinquency_rate: null,
      p_overdue_count: null,
      p_due_count: null,
      p_new_enrollments: null,
      p_active_students: null,
      p_left_students: null,
      p_admin_hours: null,
      p_admin_hours_now: null,
      p_seen_at: null,
    });
  });

  it("a versão aberta vai ao banco sem mexer nos microssegundos, e a recusa sai em português", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "baseline_changed" } });
    const state = await saveReportedBaselineAction(
      "academia-a",
      NOTHING.updatedAt,
      { status: "idle" },
      form({ newEnrollments: "1" }),
    );
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({ p_seen_at: NOTHING.updatedAt });
    expect(state.message).toContain("Outra pessoa mudou estes números");
    expect(state.values?.newEnrollments).toBe("1");
  });

  it("zero não vira vazio no caminho", async () => {
    await saveReportedBaselineAction(
      "academia-a",
      null,
      { status: "idle" },
      form({ newEnrollments: "0" }),
    );
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({ p_new_enrollments: 0 });
  });

  it("sem número ou com erro: não vai ao banco e devolve o que foi digitado", async () => {
    const empty = await saveReportedBaselineAction(
      "academia-a",
      null,
      { status: "idle" },
      form({ period: "dezembro" }),
    );
    expect(empty).toMatchObject({ status: "error", message: BASELINE_EMPTY_MESSAGE });
    expect(empty.values?.period).toBe("dezembro");
    const wrong = await saveReportedBaselineAction(
      "academia-a",
      null,
      { status: "idle" },
      form({ attendanceRate: "muita" }),
    );
    expect(wrong.fieldErrors?.attendanceRate).toHaveLength(1);
    expect(wrong.values?.attendanceRate).toBe("muita");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("dono e administrador; professor e financeiro nem chegam ao banco", async () => {
    const roles: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
    expect(roles.filter((r) => can.editReportedBaseline(r))).toEqual(["owner", "admin"]);
    for (const role of ["instructor", "financial"]) {
      mocks.role = role;
      const saved = await saveReportedBaselineAction(
        "academia-a",
        null,
        { status: "idle" },
        form({ newEnrollments: "1" }),
      );
      expect(saved.status).toBe("error");
      expect((await clearReportedBaselineAction("academia-a", { status: "idle" })).status).toBe(
        "error",
      );
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o erro do banco sai traduzido", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "baseline_invalid" } });
    const state = await saveReportedBaselineAction(
      "academia-a",
      null,
      { status: "idle" },
      form({ newEnrollments: "1" }),
    );
    expect(state.message).toContain("Revise os números");
  });

  it("apagar usa a academia da URL", async () => {
    await clearReportedBaselineAction("academia-a", { status: "idle" });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("clear_reported_baseline", {
      p_academy_id: ACADEMY_ID,
    });
  });
});
