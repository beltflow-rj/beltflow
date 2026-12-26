import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

// Sprint 16 — a Visão geral diz quantos responsáveis entraram no portal e esperam a conferência do vínculo. A peça sozinha:
// portal-waiting-notice.test.ts; as outras partes da página: home-page.test.ts.

const mocks = vi.hoisted(() => ({
  role: "owner",
  waiting: 0 as number | Error,
  asked: [] as string[][],
}));

vi.mock("@/lib/data/notices", () => ({ noticeInviteText: async () => null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/portal-access", () => ({
  countGuardiansWaiting: async (academyId: string, viewer: { id: string; email: string }) => {
    mocks.asked.push([academyId, viewer.id, viewer.email]);
    if (mocks.waiting instanceof Error) throw mocks.waiting;
    return mocks.waiting;
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", name: "Academia A", slug: "academia-a" },
    membership: { id: "m", role: mocks.role, permissions: [] },
    user: { id: "u", email: "dono@beltflow.test", fullName: "Rafael Dono" },
  }),
  getTeam: async () => [],
}));

// As outras partes, vazias. Uma leitura que entrar na página depois não chega ao banco: ela falha sozinha.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    throw new Error("fora do teste");
  },
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => {},
  alertCounts: async () => ({ total: 0, byKind: {} }),
  listAlerts: async () => [],
  linkedInstructorId: async () => null,
}));
vi.mock("@/lib/data/attendance", async (original) => ({
  ...(await original<object>()),
  listDaySlots: async () => ({ slots: [], off: [], offPeriods: [] }),
  listOpenSessionsBefore: async () => [],
}));
vi.mock("@/lib/data/leads", () => ({ getLeadsSummary: async () => ({ spamCount: 0 }) }));
vi.mock("@/lib/data/onboarding", () => ({
  academyOnboarding: async () => null,
  onboardingVisible: () => false,
}));
vi.mock("@/lib/data/students", () => ({
  countStudents: async () => 0,
  countToComplete: async () => 0,
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/subscription", () => ({ isAcademyReadOnly: async () => false }));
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

const render = async (role: string) => {
  mocks.role = role;
  return renderToStaticMarkup(
    await AcademyHomePage({
      params: Promise.resolve({ academySlug: "academia-a" }),
      searchParams: Promise.resolve({}),
    }),
  );
};

beforeEach(() => {
  mocks.waiting = 2;
  mocks.asked = [];
});

it("dono e administrador veem quantos são; some quando chega a zero", async () => {
  for (const role of ["owner", "admin"])
    expect(await render(role), role).toContain("2 responsáveis já entraram no portal");
  // A conta deixa de fora quem está usando: a leitura precisa saber quem é.
  expect(mocks.asked).toEqual(Array(2).fill(["a", "u", "dono@beltflow.test"]));
  mocks.waiting = 0;
  expect(await render("owner")).not.toContain("no portal");
});

it("para o professor e o financeiro, nem a contagem é feita", async () => {
  for (const role of ["instructor", "financial"])
    expect(await render(role), role).not.toContain("no portal");
  expect(mocks.asked).toEqual([]);
});

it("a contagem falhou: a página fica de pé e diz isso", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.waiting = new Error("banco fora");
  const html = await render("owner");
  expect(html).toContain("Não foi possível ver agora se algum responsável espera");
  expect(html).toContain("Agenda de hoje");
  error.mockRestore();
});
