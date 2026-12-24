import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: o percentual do portal só conta aula com a chamada fechada, e a página diz isso,
// para o próprio aluno e para o responsável (com o nome do aluno).

const mocks = vi.hoisted(() => ({
  relation: "self" as "self" | "guardian",
  attendance: {},
  entries: [] as unknown[],
}));
const NO_ATTENDANCE = {
  rate30d: null,
  rate90d: null,
  present30d: 0,
  absent30d: 0,
  present90d: 0,
  absent90d: 0,
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/portal", () => ({
  requirePortal: async () => ({
    student: { studentName: "Davi (fictício)", relation: mocks.relation },
  }),
}));
vi.mock("@/lib/data/portal", () => ({
  getPortalOverview: async () => ({
    today: "2026-12-22",
    attendance: { ...NO_ATTENDANCE, ...mocks.attendance },
  }),
  listPortalAttendance: async () => mocks.entries,
  portalAttendanceRangeFor: () => ({ from: "2026-09-23", to: "2026-12-22" }),
}));

const { default: PortalAttendancePage } =
  await import("@/app/portal/[academySlug]/frequencia/page");

describe("Frequência no portal", () => {
  it.each([
    ["self", "A sua presença nos treinos dos últimos 90 dias."],
    ["guardian", "A presença de Davi (fictício) nos treinos dos últimos 90 dias."],
  ] as const)("%s: diz de quem é e o que o percentual conta", async (relation, sentence) => {
    mocks.relation = relation;
    const page = await PortalAttendancePage({
      params: Promise.resolve({ academySlug: "demo" }),
      searchParams: Promise.resolve({}),
    });
    expect(renderToStaticMarkup(page)).toContain(
      `${sentence} O percentual conta só as aulas com a chamada fechada. Falta justificada não pesa na frequência.`,
    );
  });

  it("no cartão, a contagem segue a regra do percentual; a aula aberta fica só na lista", async () => {
    mocks.relation = "self";
    mocks.attendance = { rate90d: 0, absent90d: 1 };
    const entry = { startsAt: "19:00:00", className: "Adulto" };
    mocks.entries = [
      { ...entry, date: "2026-11-12", status: "present" }, // chamada ainda aberta
      { ...entry, date: "2026-11-11", status: "absent" },
    ];
    const html = renderToStaticMarkup(
      await PortalAttendancePage({
        params: Promise.resolve({ academySlug: "demo" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(html).toContain("0 presenças em 1 aula");
    expect(html).not.toContain("1 presença em 2 aulas");
    expect(html).toContain("Nenhuma presença ou falta em chamada fechada no período.");
    expect(html).toContain("Presente");
  });
});
