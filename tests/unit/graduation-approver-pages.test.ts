import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EligibilityRow } from "@/lib/graduation/domain";
import { OFFICIAL_BELT_RULES } from "@/lib/graduation/official-rules";

// Aprovar e confirmar (revisão antes do piloto): o que a página diz a cada papel sobre a ficha de
// professor. O dono resolve sozinho; o professor com a marca não edita a própria ficha.

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  profile: null as object | null,
  situation: "to_confirm" as string,
  row: {} as Partial<EligibilityRow>,
}));

const STUDENT = "22222222-0000-4000-8000-000000000002";

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a1", slug: "academia-demo", name: "Academia Demo" },
    membership: { id: "m1", role: mocks.role, permissions: ["graduation.approve"] },
    user: { id: "u1" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
  getStudent: async () => ({
    id: STUDENT,
    fullName: "Aluno Fictício",
    registrationNumber: 12,
    birthDate: "1996-05-10",
    status: "active",
    archived: false,
    declaredBelt: "blue",
    declaredDegree: 0,
  }),
}));
vi.mock("@/lib/data/graduation", () => ({
  getApproverProfile: async () => mocks.profile,
  getStudentGraduations: async () => [],
  getDeclaredBeltDates: async () => null,
  getStudentBelts: async () => new Map(),
  getEligibility: async (): Promise<Partial<EligibilityRow>[]> => [
    {
      studentId: STUDENT,
      situation: mocks.situation as EligibilityRow["situation"],
      birthDate: "1996-05-10",
      track: "adults",
      belt: "blue",
      degree: 0,
      beltSince: "2024-01-10",
      lastGraduatedOn: "2024-01-10",
      stepKind: "belt",
      targetLevelId: "adults-purple",
      targetBelt: "purple",
      targetDegree: 0,
      withinOfficial: true,
      withinAcademy: true,
      criteria: [],
      reductions: [],
      warnings: [],
      yearAge: 30,
      ...mocks.row,
    },
  ],
  getBeltSystems: async () => [
    {
      id: "adults",
      track: "adults",
      levels: OFFICIAL_BELT_RULES.filter((r) => r.track === "adults").map((r) => ({
        id: `adults-${r.belt}`,
        belt: r.belt,
        position: r.position,
        active: true,
        maxDegrees: r.officialMaxDegrees ?? 3,
      })),
    },
  ],
}));
const action = vi.hoisted(() => async () => ({ status: "idle" as const }));
vi.mock("@/features/graduation/actions", () => ({
  approveGraduationAction: action,
  confirmStartingBeltAction: action,
}));

const { default: ApprovePage } =
  await import("../../src/app/app/[academySlug]/graduation/[studentId]/approve/page");
const { default: ConfirmPage } =
  await import("../../src/app/app/[academySlug]/graduation/[studentId]/confirm/page");

const PAGES = [
  ["aprovar", ApprovePage, "ready"],
  ["confirmar", ConfirmPage, "to_confirm"],
] as const;

async function read(Page: (typeof PAGES)[number][1], role: string, situation: string) {
  mocks.role = role;
  mocks.situation = situation;
  const props = {
    params: Promise.resolve({ academySlug: "academia-demo", studentId: STUDENT }),
    searchParams: Promise.resolve({}),
  };
  return renderToStaticMarkup(await Page(props))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1");
}

beforeEach(() => {
  mocks.profile = null;
  mocks.row = {};
});

describe.each(PAGES)("%s: a ficha de professor de quem lê", (_, Page, situation) => {
  it("sem ficha: o dono lê o passo que falta, e o professor pede ao dono", async () => {
    const owner = await read(Page, "owner", situation);
    expect(owner).toContain("Em Professores, abra a sua ficha (ou cadastre uma)");
    expect(owner).not.toContain("Peça ao dono");
    expect(await read(Page, "instructor", situation)).toContain(
      "Peça ao dono para revisar a sua ficha em Professores.",
    );
  });

  it("com ficha: o nome que assina, e quem corrige se estiver errado", async () => {
    mocks.profile = { fullName: "Mestre Fictício", belt: "black", degree: 3, active: true };
    const owner = await read(Page, "owner", situation);
    expect(owner).toMatch(/Quem (assina|confirma): Mestre Fictício\./);
    expect(owner).toContain("Se estiver errado, corrija antes a sua ficha em Professores.");
    expect(await read(Page, "instructor", situation)).toContain(
      "Se estiver errado, peça antes ao dono para corrigir a sua ficha em Professores.",
    );
  });
});

describe("fim da trilha infantil antes dos 16 (sem passo à frente)", () => {
  beforeEach(() => {
    mocks.profile = { fullName: "Mestre Fictício", belt: "black", degree: 3, active: true };
    mocks.row = {
      birthDate: "2011-04-04",
      track: "kids",
      belt: "green_black",
      degree: 3,
      beltSince: "2025-10-01",
      lastGraduatedOn: "2026-09-01",
      stepKind: null,
      targetLevelId: null,
      targetBelt: null,
      targetDegree: null,
      yearAge: 15,
    };
  });

  it("aprovar mostra a faixa, as datas e a idade, e diz quando abre a passagem", async () => {
    const text = await read(ApprovePage, "owner", "no_step");
    expect(text).toContain("Na faixa desde 01/10/2025");
    expect(text).toContain("Última graduação 01/09/2026");
    expect(text).toContain("15 anos");
    expect(text).not.toContain("Não informad");
    expect(text).toContain(
      "Não há mais passo na trilha infantil. A passagem para o adulto abre em",
    );
  });

  it("confirmar não oferece Aprovar graduação", async () => {
    expect(await read(ConfirmPage, "owner", "no_step")).not.toContain("Aprovar graduação");
    expect(await read(ConfirmPage, "owner", "ready")).toContain("Aprovar graduação");
  });
});
