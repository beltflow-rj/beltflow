import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BeltSystem } from "@/lib/data/graduation";
import type { EligibilityRow } from "@/lib/graduation/domain";
import { type BeltColor, OFFICIAL_BELT_RULES } from "@/lib/graduation/official-rules";

// Revisão antes do piloto: a tela "Aprovar graduação" pergunta a situação e os destinos de uma data
// (checkGraduationDateAction). Quem faz 16 anos no ano só tem hoje a passagem para o adulto, e ainda
// recebe o passo infantil numa data de antes da virada (idade do ano, art. 2.2.1).

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const STUDENT = "22222222-0000-4000-8000-000000000002";
const DATE = "2026-12-20";

const mocks = vi.hoisted(() => ({
  role: "owner",
  permissions: [] as string[],
  getEligibility: vi.fn(),
  getBeltSystems: vi.fn(),
  getStudentBelts: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/academies", () => ({
  // Sem vínculo com a academia do slug: 404 (como o requireAcademy de verdade).
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return { academy: ACADEMY, membership: { role: mocks.role, permissions: mocks.permissions } };
  },
}));
vi.mock("@/lib/data/graduation", () => ({
  getEligibility: mocks.getEligibility,
  getBeltSystems: mocks.getBeltSystems,
  getStudentBelts: mocks.getStudentBelts,
}));

const { checkGraduationDateAction } =
  await import("../../src/app/app/[academySlug]/graduation/[studentId]/approve/check-date");

const SYSTEMS: BeltSystem[] = (["adults", "kids"] as const).map((track) => ({
  id: track,
  track,
  templateVersion: "ibjjf-3.3-2026-06",
  reviewedAt: null,
  levels: OFFICIAL_BELT_RULES.filter((r) => r.track === track).map((r) => ({
    id: `${track}-${r.belt}`,
    belt: r.belt,
    position: r.position,
    active: true,
    maxDegrees: r.officialMaxDegrees ?? 3,
    minMonthsInBelt: null,
    degreeMinMonths: null,
    beltMinClasses: null,
    degreeMinClasses: null,
    requireAllDegrees: false,
  })),
}));

/** Laranja e preta com 3 graus: em 2026 (15 anos no ano), o passo é a verde e branca. */
const TO_GREEN_WHITE: EligibilityRow = {
  studentId: STUDENT,
  fullName: "Aluno Fictício",
  status: "active",
  birthDate: "2011-04-04",
  declaredBelt: null,
  declaredDegree: null,
  track: "kids",
  belt: "orange_black",
  degree: 3,
  beltSince: "2025-11-20",
  lastGraduatedOn: "2026-08-20",
  stepKind: "belt",
  targetLevelId: "kids-green_white",
  targetBelt: "green_white" as BeltColor,
  targetDegree: 0,
  situation: "ready",
  withinOfficial: true,
  withinAcademy: true,
  criteria: [],
  reductions: [],
  warnings: [],
  yearAge: 15,
};

const NOTHING_READ = () => {
  expect(mocks.getEligibility).not.toHaveBeenCalled();
  expect(mocks.getBeltSystems).not.toHaveBeenCalled();
  expect(mocks.getStudentBelts).not.toHaveBeenCalled();
};

beforeEach(() => {
  mocks.role = "owner";
  mocks.permissions = [];
  mocks.getEligibility.mockReset().mockResolvedValue([TO_GREEN_WHITE]);
  mocks.getBeltSystems.mockReset().mockResolvedValue(SYSTEMS);
  mocks.getStudentBelts.mockReset().mockResolvedValue(new Map());
});

describe("checkGraduationDateAction", () => {
  it("devolve os passos e os destinos da data, lidos na academia do slug", async () => {
    const check = await checkGraduationDateAction(ACADEMY.slug, STUDENT, DATE);
    if (!check.ok) throw new Error("esperava a situação da data");
    expect(check.steps.map((s) => [s.levelId, s.situation])).toEqual([
      ["kids-green_white", "ready"],
    ]);
    const chosen = check.options.find((o) => o.key === check.defaultDestination);
    expect(chosen).toMatchObject({ belt: "green_white", computed: true });
    expect(check.options.map((o) => o.stepKind)).not.toContain("adult_transition");
    expect(mocks.getEligibility).toHaveBeenCalledWith(ACADEMY.id, STUDENT, DATE);
    expect(mocks.getBeltSystems).toHaveBeenCalledWith(ACADEMY.id);
    // A faixa atual veio nas linhas: não lê a lista da academia inteira.
    expect(mocks.getStudentBelts).not.toHaveBeenCalled();
  });

  it("sem passo calculado, a faixa atual vem de student_belts", async () => {
    mocks.getEligibility.mockResolvedValue([]);
    mocks.getStudentBelts.mockResolvedValue(
      new Map([[STUDENT, { track: "kids", belt: "green", degree: 3 }]]),
    );
    const check = await checkGraduationDateAction(ACADEMY.slug, STUDENT, DATE);
    if (!check.ok) throw new Error("esperava os destinos da data");
    expect(check.steps).toEqual([]);
    expect(check.options.map((o) => o.belt)).toEqual(["green_black"]);
    expect(mocks.getStudentBelts).toHaveBeenCalledWith(ACADEMY.id);
  });

  it("quem não aprova não lê nada; o professor com a marca lê", async () => {
    for (const role of ["admin", "instructor", "financial"]) {
      mocks.role = role;
      expect(await checkGraduationDateAction(ACADEMY.slug, STUDENT, DATE)).toEqual({ ok: false });
    }
    NOTHING_READ();
    mocks.role = "instructor";
    mocks.permissions = ["graduation.approve"];
    expect((await checkGraduationDateAction(ACADEMY.slug, STUDENT, DATE)).ok).toBe(true);
  });

  it("aluno ou data que não serve: nada é lido", async () => {
    for (const [student, date] of [
      ["nao-e-uuid", DATE],
      [STUDENT, "2026-02-30"],
      [STUDENT, "20/12/2026"],
      [STUDENT, ""],
      [STUDENT, null as unknown as string],
    ] as const)
      expect(await checkGraduationDateAction(ACADEMY.slug, student, date)).toEqual({ ok: false });
    NOTHING_READ();
  });

  it("falha de leitura não derruba a tela; academia de que a pessoa não é dá 404", async () => {
    mocks.getBeltSystems.mockRejectedValue(new Error("Falha ao carregar os critérios."));
    expect(await checkGraduationDateAction(ACADEMY.slug, STUDENT, DATE)).toEqual({ ok: false });
    await expect(checkGraduationDateAction("outra", STUDENT, DATE)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });
});
