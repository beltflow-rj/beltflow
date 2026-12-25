import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LeadDetailData } from "@/components/leads/types";

// Revisão antes do piloto: virar aluno apaga as observações, as notas e os resultados dos contatos do
// interessado. A tela diz antes de salvar, e na ficha do convertido não oferece uma observação que o
// banco recusaria.

const LEAD = "77777777-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({ lead: {} as object, classes: [] as object[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", name: "Academia Demo", slug: "academia-demo" },
    membership: { id: "m", role: "owner", permissions: [] },
  }),
}));
vi.mock("@/lib/data/actions", () => ({
  leadAlerts: async () => [],
  getMessageTemplates: async () => [],
}));
vi.mock("@/lib/data/classes", () => ({
  listTrialClassOptions: async () => mocks.classes,
  listEnrollmentClasses: async () => mocks.classes,
}));
vi.mock("@/lib/data/finance", () => ({
  listPlans: async () => ({ active: [], archived: [] }),
  getFinanceSettings: async () => ({ defaultDueDay: 10 }),
}));
vi.mock("@/lib/data/leads", () => ({
  getLead: async () => mocks.lead,
  listLeadEvents: async () => [],
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
  listGuardians: async () => [
    { id: "g1", fullName: "Ana (fictícia)", phone: null, email: "ana@beltflow.test" },
  ],
}));
vi.mock("@/features/leads/actions", () => {
  const action = async () => ({ status: "idle" });
  return {
    addLeadEventAction: action,
    convertLeadAction: action,
    deleteLeadAction: action,
    releaseSpamLeadAction: action,
    updateLeadStageAction: action,
  };
});

const { default: LeadPage } = await import("@/app/app/[academySlug]/leads/[leadId]/page");
const { default: ConvertLeadPage } =
  await import("@/app/app/[academySlug]/leads/[leadId]/convert/page");

const lead = (changes: Partial<LeadDetailData>): LeadDetailData => ({
  id: LEAD,
  fullName: "Interessada (fictício)",
  phone: "11988887777",
  email: null,
  forMinor: false,
  participantFirstName: null,
  participantAge: 30,
  stage: "contacted",
  source: "walk_in",
  trialOn: null,
  trialClassName: null,
  createdAt: "2026-12-20T12:00:00Z",
  message: null,
  preferredPeriod: null,
  interestClassId: null,
  interestClassName: null,
  trialClassId: null,
  lostReason: null,
  convertedStudentId: null,
  anonymizedAt: null,
  suspectedSpam: false,
  lastActivityAt: "2026-12-20T12:00:00Z",
  ...changes,
});

const props = {
  params: Promise.resolve({ academySlug: "academia-demo", leadId: LEAD }),
  searchParams: Promise.resolve({}),
};
const ERASED = "foram apagados quando a pessoa virou aluno";

beforeEach(() => {
  mocks.lead = lead({});
  mocks.classes = [];
});

describe("aula experimental na ficha (ensaio, site-3)", () => {
  // 25/12/2026 é sexta-feira; a turma só tem aula segunda e quinta.
  const night = {
    id: "c1",
    name: "Adulto noite",
    schedules: [
      { weekday: 1, startTime: "20:00", endTime: "21:00" },
      { weekday: 4, startTime: "20:00", endTime: "21:00" },
    ],
  };
  const scheduled = (trialOn: string) =>
    lead({ stage: "trial_scheduled", trialOn, trialClassId: "c1", trialClassName: "Adulto noite" });

  it("a escolha da turma mostra os dias e horários", async () => {
    mocks.classes = [night];
    const html = renderToStaticMarkup(await LeadPage(props));
    expect(html).toContain("Adulto noite (Seg e Qui, 20:00–21:00)");
    expect(html).not.toContain("Esta turma não tem aula neste dia");
  });

  it("a aula marcada mostra o horário do dia", async () => {
    mocks.classes = [night];
    mocks.lead = scheduled("2099-12-24"); // quinta-feira
    const html = renderToStaticMarkup(await LeadPage(props));
    expect(html).toContain("24/12/2099, Adulto noite, 20:00–21:00");
    expect(html).not.toContain("Esta turma não tem aula neste dia");
  });

  it("num dia fora da grade, avisa sem impedir", async () => {
    mocks.classes = [night];
    mocks.lead = scheduled("2099-12-25"); // sexta-feira
    const html = renderToStaticMarkup(await LeadPage(props));
    expect(html).toContain("Esta turma não tem aula neste dia (sexta-feira).");
    const button = html.slice(0, html.indexOf("Remarcar aula")).split("<button").pop();
    expect(button).not.toContain('disabled=""');
  });
});

describe("ficha do interessado", () => {
  it("em aberto: aceita observação, e diz até quando ela fica", async () => {
    const html = renderToStaticMarkup(await LeadPage(props));
    expect(html).toContain("Registrar observação");
    expect(html).toContain("Fica no histórico até a pessoa virar aluno.");
    expect(html).not.toContain(ERASED);
  });

  it("virou aluno: sem o formulário de observação, e diz o que saiu", async () => {
    mocks.lead = lead({ stage: "converted", convertedStudentId: STUDENT, fullName: null });
    const html = renderToStaticMarkup(await LeadPage(props));
    expect(html).not.toContain("Registrar observação");
    expect(html).toContain(ERASED);
    expect(html).toContain("Ver a ficha do aluno");
  });

  it("dados apagados pelo prazo: continua sem o formulário", async () => {
    mocks.lead = lead({ anonymizedAt: "2026-12-20T12:00:00Z", fullName: null });
    expect(renderToStaticMarkup(await LeadPage(props))).not.toContain("Registrar observação");
  });
});

describe("Virou aluno", () => {
  it("mostra a turma pedida, sem marcar; a arquivada, fora da lista, não aparece", async () => {
    mocks.classes = [{ id: "c1", name: "Infantil", minAge: null, maxAge: null }];
    mocks.lead = lead({ interestClassId: "c1", interestClassName: "Infantil" });
    const html = renderToStaticMarkup(await ConvertLeadPage(props));
    expect(html).toContain("Pediu: Infantil");
    expect(html).not.toMatch(/<input(?=[^>]*name="classIds")(?=[^>]*checked)/);
    mocks.lead = lead({ interestClassId: "c2", interestClassName: "Antiga" });
    expect(renderToStaticMarkup(await ConvertLeadPage(props))).not.toMatch(/Pediu|Antiga/);
    mocks.lead = lead({});
    expect(renderToStaticMarkup(await ConvertLeadPage(props))).not.toContain("Pediu");
  });

  it.each([true, false])(
    "diz antes de salvar o que será apagado (criança: %s)",
    async (forMinor) => {
      mocks.lead = lead({ forMinor });
      const html = renderToStaticMarkup(await ConvertLeadPage(props));
      expect(html).toContain(
        "a mensagem, as observações e os resultados dos contatos dele são apagados. Se precisar de algo, copie antes de salvar.",
      );
      // Turma e responsável entram aqui: a tela não manda mais fazer isso depois.
      expect(html).not.toContain("coloque o aluno numa turma");
      expect(html).toContain("A foto entra depois, na ficha do aluno.");
      expect(html).toContain("O aluno já se matriculou?");
    },
  );

  it("criança: o responsável vem preenchido e com a marca, sem a lista de já cadastrados", async () => {
    mocks.lead = lead({ forMinor: true, participantFirstName: "Theo" });
    const html = renderToStaticMarkup(await ConvertLeadPage(props));
    expect(html).toMatch(/<input(?=[^>]*name="guardianFullName")/);
    expect(html).not.toContain("Já cadastrado");
    expect(html).not.toContain("Ana (fictícia)");
    // Adulto: o bloco só abre se a data de nascimento for de menor.
    mocks.lead = lead({});
    expect(renderToStaticMarkup(await ConvertLeadPage(props))).not.toContain("guardianFullName");
  });
});
