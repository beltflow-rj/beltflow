import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  METRIC_INFO,
  type MetricResult,
  RESULT_METRICS,
  type ResultMetric,
} from "@/lib/actions/metrics";

// Revisão antes do piloto: num mês de antes do BeltFlow não há registro, e o banco soma o vazio como
// zero. "Novas matrículas: 0" ou "Recebido: R$ 0,00" ali seria um antes e depois falso: a tela diz
// "sem dados". Um número de verdade (as matrículas da planilha com data) continua aparecendo.

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  pilotStartedOn: null as string | null,
  byMonth: new Map<string, unknown[]>(),
  informed: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/components/app/link-pending", () => ({
  LinkPending: () => createElement("i", null, "(espera)"),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: ACADEMY_ID, slug, name: "Academia Sintética" },
    membership: { role: "owner" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/actions", () => ({
  getAlertSettings: async () => ({ pilotStartedOn: mocks.pilotStartedOn }),
}));
vi.mock("@/lib/data/reported-baseline", () => ({
  getReportedBaseline: async () => mocks.informed,
}));
vi.mock("@/lib/data/results", () => ({
  getResults: async (_academyId: string, month: string) => mocks.byMonth.get(month) ?? [],
}));

const { default: ResultsPage } = await import("@/app/app/[academySlug]/results/page");

type Numbers = Partial<Record<ResultMetric, Partial<MetricResult>>>;

/** O que academy_results devolve: vazio é zero, e "novas matrículas" não tem denominador. */
const monthOf = (month: string, numbers: Numbers = {}) =>
  RESULT_METRICS.map((metric) => ({
    metric,
    numerator: 0,
    denominator: metric === "new_enrollments" ? null : 0,
    value: null,
    windowStart: `${month}-01`,
    windowEnd: `${month}-28`,
    dataPurged: false,
    ...numbers[metric],
  }));

/** O texto de cada cartão, pelo indicador. */
async function cards(month: string): Promise<Record<ResultMetric, string>> {
  const html = renderToStaticMarkup(
    await ResultsPage({
      params: Promise.resolve({ academySlug: "academia-a" }),
      searchParams: Promise.resolve({ month }),
    }),
  );
  return Object.fromEntries(
    html.split(/(?=<div[^>]*data-metric=")/).flatMap((part) => {
      const metric = /data-metric="([a-z_]+)"/.exec(part)?.[1];
      const seen = part
        .replace(/<[^>]+>/g, " ")
        .replace(/[\s\u00a0]+/g, " ")
        .trim();
      return metric ? [[metric, seen]] : [];
    }),
  ) as Record<ResultMetric, string>;
}

const label = (metric: ResultMetric) => METRIC_INFO[metric].label;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-02-10T15:00:00Z") });
  mocks.pilotStartedOn = "2027-01-11";
  mocks.informed = null;
  mocks.byMonth = new Map([
    ["2026-12-01", monthOf("2026-12")],
    ["2027-01-01", monthOf("2027-01")],
  ]);
});
afterAll(() => {
  vi.useRealTimers();
});

it("Ver os registros avisa que está carregando: a lista de um mês cheio pode demorar", async () => {
  const seen = await cards("2027-01");
  for (const metric of RESULT_METRICS)
    expect(seen[metric]).toContain(`Ver os registros de ${label(metric)} (espera)`);
});

describe("ao lado de cada número, o mês de antes do BeltFlow", () => {
  it("sem nenhum registro: os oito dizem sem dados, nenhum diz zero", async () => {
    const seen = await cards("2027-01");
    expect(Object.keys(seen)).toEqual([...RESULT_METRICS]);
    for (const metric of RESULT_METRICS)
      expect(seen[metric]).toContain("Antes do BeltFlow sem dados (dezembro de 2026)");
  });

  it("a regra é por indicador: 3 matrículas da planilha aparecem, e o resto segue sem dados", async () => {
    mocks.byMonth.set("2026-12-01", monthOf("2026-12", { new_enrollments: { numerator: 3 } }));
    const seen = await cards("2027-01");
    expect(seen.new_enrollments).toContain("Antes do BeltFlow 3 (dezembro de 2026)");
    for (const metric of RESULT_METRICS.filter((m) => m !== "new_enrollments"))
      expect(seen[metric]).toContain("Antes do BeltFlow sem dados (dezembro de 2026)");
  });

  it("zero com registro é número: três lembretes e nada recebido é R$ 0,00", async () => {
    mocks.byMonth.set(
      "2026-12-01",
      monthOf("2026-12", { paid_after_reminder: { denominator: 3 } }),
    );
    expect((await cards("2027-01")).paid_after_reminder).toContain(
      "Antes do BeltFlow R$ 0,00 (dezembro de 2026)",
    );
  });

  it("no mês em que a academia já usa o BeltFlow, zero é zero", async () => {
    const seen = await cards("2027-01");
    expect(seen.new_enrollments).toContain("Novas matrículas 0 Nenhuma matrícula nova no mês.");
    expect(seen.graduations).toContain(
      "Avaliações realizadas 0 Nenhuma graduação aprovada no mês.",
    );
    expect(seen.paid_after_reminder).toContain("Recebido após lembrete R$ 0,00");
  });
});

describe("os números informados pela academia (Sprint 12)", () => {
  const informed = {
    updatedAt: "2027-01-20T12:00:00+00:00",
    period: "novembro de 2026",
    source: null,
    attendanceRate: 62.5,
    delinquencyRate: null,
    overdueCount: null,
    dueCount: null,
    newEnrollments: 5,
    activeStudents: null,
    leftStudents: null,
    adminHours: 10,
    adminHoursNow: null,
    adminHoursNowOn: null,
  };
  const REPORTED = "Antes, informado pela academia";

  it("sem medida de antes, aparece o informado no lugar do sem dados, com o rótulo e o período", async () => {
    mocks.informed = informed;
    const seen = await cards("2027-01");
    expect(seen.attendance_rate).toContain(`${REPORTED} 62,5% (novembro de 2026)`);
    expect(seen.attendance_rate).not.toContain("Antes do BeltFlow sem dados");
    expect(seen.retention).toContain("Antes do BeltFlow sem dados");
    expect(seen.retention).not.toContain(REPORTED);
  });

  it("com os dois, o medido continua como estava, e o informado vai separado", async () => {
    mocks.informed = informed;
    mocks.byMonth.set("2026-12-01", monthOf("2026-12", { new_enrollments: { numerator: 3 } }));
    const seen = await cards("2027-01");
    expect(seen.new_enrollments).toContain(
      `Antes do BeltFlow 3 (dezembro de 2026) ${REPORTED} 5 (novembro de 2026)`,
    );
  });

  it("o número do mês não muda", async () => {
    mocks.informed = informed;
    expect((await cards("2027-01")).new_enrollments).toContain("Novas matrículas 0 ");
  });

  it("abrindo um mês de antes, o informado não aparece como se fosse dele", async () => {
    mocks.informed = informed;
    for (const text of Object.values(await cards("2026-12"))) expect(text).not.toContain(REPORTED);
  });

  it("sem a data de início também vale: é de antes do mesmo jeito", async () => {
    mocks.informed = informed;
    mocks.pilotStartedOn = null;
    expect((await cards("2027-01")).attendance_rate).toContain(`${REPORTED} 62,5%`);
  });

  it("diz de onde o número saiu, quando a academia contou", async () => {
    mocks.informed = { ...informed, source: "caderno do mestre" };
    expect((await cards("2027-01")).attendance_rate).toContain("De onde saiu: caderno do mestre");
  });
});

describe("abrindo o próprio mês de antes", () => {
  it("sem registro: sem dados no número, e o motivo no lugar do nada no mês", async () => {
    const seen = await cards("2026-12");
    for (const metric of RESULT_METRICS)
      expect(seen[metric]).toContain(
        `${label(metric)} Sem dados Nada registrado no BeltFlow neste mês.`,
      );
  });

  it("o número de verdade continua", async () => {
    mocks.byMonth.set("2026-12-01", monthOf("2026-12", { new_enrollments: { numerator: 3 } }));
    const seen = await cards("2026-12");
    expect(seen.new_enrollments).toContain("Novas matrículas 3 ");
    expect(seen.new_enrollments).not.toContain("Sem dados");
    expect(seen.graduations).toContain("Avaliações realizadas Sem dados");
  });
});

it("sem a data de início, o app não sabe o que é antes: o mês vazio segue com zero", async () => {
  mocks.pilotStartedOn = null;
  const seen = await cards("2026-12");
  expect(seen.new_enrollments).toContain("Novas matrículas 0 Nenhuma matrícula nova no mês.");
  expect(seen.new_enrollments).not.toContain("Antes do BeltFlow");
});
