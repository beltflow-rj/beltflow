import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LeadDetailData } from "@/components/leads/types";

// Revisão antes do piloto: virar aluno apaga as observações, as notas e os resultados dos contatos do
// interessado. A tela diz antes de salvar, e na ficha do convertido não oferece uma observação que o
// banco recusaria.

const LEAD = "77777777-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({ lead: {} as object }));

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
vi.mock("@/lib/data/classes", () => ({ listClassOptions: async () => [] }));
vi.mock("@/lib/data/leads", () => ({
  getLead: async () => mocks.lead,
  listLeadEvents: async () => [],
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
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
  it.each([true, false])(
    "diz antes de salvar o que será apagado (criança: %s)",
    async (forMinor) => {
      mocks.lead = lead({ forMinor });
      const html = renderToStaticMarkup(await ConvertLeadPage(props));
      expect(html).toContain(
        "a mensagem, as observações e os resultados dos contatos dele são apagados. Se precisar de algo, copie antes de salvar.",
      );
      expect(html).toContain("coloque o aluno numa turma, na ficha dele.");
    },
  );
});
