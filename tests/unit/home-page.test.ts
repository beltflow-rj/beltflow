import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Visão geral: as chamadas abertas de outros dias pedem para fechar, menos na academia somente
// leitura (suspensa ou encerrada), em que o banco recusa o fechamento.

const mocks = vi.hoisted(() => ({ readOnly: false, fullName: "Rafael Dono" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", name: "Academia A", slug: "academia-a" },
    membership: { id: "m", role: "owner" },
    user: { id: "u", email: "dono@beltflow.test", fullName: mocks.fullName },
  }),
  getTeam: async () => [],
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => {},
  alertCounts: async () => ({ total: 0, byKind: {} }),
  listAlerts: async () => [],
}));
vi.mock("@/lib/data/attendance", () => ({
  listDaySlots: async () => ({ slots: [] }),
  listOpenSessionsBefore: async () => [{}, {}],
}));
vi.mock("@/lib/data/leads", () => ({
  getLeadsSummary: async () => {
    throw new Error("fora do teste");
  },
}));
vi.mock("@/lib/data/onboarding", () => ({
  academyOnboarding: async () => null,
  onboardingVisible: () => false,
}));
vi.mock("@/lib/data/portal-access", () => ({ countGuardiansWaiting: async () => 0 }));
vi.mock("@/lib/data/students", () => ({
  countStudents: async () => 0,
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/subscription", () => ({ isAcademyReadOnly: async () => mocks.readOnly }));
vi.mock("@/features/onboarding/actions", () => ({ dismissOnboardingAction: async () => {} }));
vi.mock("@/components/onboarding/dismiss-form", () => ({ DismissOnboardingForm: () => null }));
vi.mock("@/components/classes/day-slot-card", () => ({ DaySlotSummary: () => null }));
vi.mock("@/components/classes/day-slot-open-form", () => ({ DaySlotOpenForm: () => null }));
vi.mock("@/components/leads/home-card", () => ({
  LeadsHomeCard: () => null,
  LeadsSpamNotice: () => null,
}));
vi.mock("@/components/finance/dashboard/dashboard-cards", () => ({ AcademyDashboard: () => null }));
vi.mock("@/app/app/[academySlug]/graduation/home-card", () => ({
  GraduationHomeCard: () => null,
  GraduationHomeCardLoading: () => null,
}));

const { default: AcademyHomePage } = await import("@/app/app/[academySlug]/page");

const render = async () =>
  renderToStaticMarkup(
    await AcademyHomePage({
      params: Promise.resolve({ academySlug: "academia-a" }),
      searchParams: Promise.resolve({}),
    }),
  );
const ASK = "2 chamadas de outros dias continuam abertas. Feche-as";

beforeEach(() => {
  mocks.readOnly = false;
  mocks.fullName = "Rafael Dono";
});

describe("chamadas abertas de outros dias no Início do dono", () => {
  it("academia em dia: pede para fechar", async () => {
    expect(await render()).toContain(ASK);
  });

  it("academia somente leitura: não pede o que o banco recusaria", async () => {
    mocks.readOnly = true;
    expect(await render()).not.toContain(ASK);
  });
});

it("quem entrou sem nome vê o aviso com o caminho; quem tem nome, não", async () => {
  expect(await render()).not.toContain("Falta o seu nome");
  mocks.fullName = "";
  const html = await render();
  expect(html).toContain("Falta o seu nome");
  expect(html).toMatch(/<a[^>]*href="\/account"[^>]*>Preencher em Minha conta<\/a>/);
});
