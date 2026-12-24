import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { StudentCertificates } from "@/components/certificates/view";
import type { CurrentBelt, DeclaredBeltDates, GraduationRecord } from "@/lib/data/graduation";
import type { EligibilityRow } from "@/lib/graduation/domain";

// A seção Graduação da ficha entrega à anulação o que ela vai desfazer (revisão antes do piloto):
// a confirmação da faixa de entrada volta para "Faixa a confirmar", e um certificado valendo é
// cancelado junto com a graduação. E o histórico dá à exceção o mesmo nome que ela tinha ao aprovar.

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a1", slug: "academia-demo", name: "Academia Demo" },
    membership: { id: "m1", role: "owner", permissions: [] },
    user: { id: "u1" },
  }),
}));
const readDates = vi.hoisted(() => vi.fn<() => Promise<DeclaredBeltDates | null>>());
vi.mock("@/lib/data/graduation", () => ({ getDeclaredBeltDates: readDates }));
const seen = vi.hoisted(() => [] as { startingPoint?: boolean; hasCertificate?: boolean }[]);
vi.mock("../../src/app/app/[academySlug]/students/[studentId]/void-graduation", () => ({
  VoidGraduation: (props: { startingPoint?: boolean; hasCertificate?: boolean }) => {
    seen.push(props);
    return null;
  },
}));
vi.mock("@/components/certificates/certificate-step", () => ({
  CertificateStep: () => null,
  RevokedCertificateLine: () => null,
}));

const { GraduationSection } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/graduation-section");

const record = (over: Partial<GraduationRecord> = {}): GraduationRecord => ({
  id: "g1",
  kind: "promotion",
  track: "adults",
  belt: "blue",
  degree: 0,
  graduatedOn: "2026-12-10",
  beltSince: null,
  priorKidsBelt: null,
  withinOfficial: true,
  withinAcademy: true,
  officialExceptions: [],
  justification: null,
  notes: null,
  approvedBy: "u1",
  approvedAt: "2026-12-10T12:00:00Z",
  approverName: "Mestre Fictício",
  approverBelt: "black",
  approverDegree: 1,
  voidedAt: null,
  voidReason: null,
  voiderName: null,
  ...over,
});
const certificate = (revokedAt: string | null) =>
  ({ id: "c1", graduationId: "g1", number: "2026-0001", issuedBy: "u1", revokedAt }) as never;

async function section(
  history: GraduationRecord[],
  certificates: StudentCertificates | null = null,
  { rows = [], current = null }: { rows?: EligibilityRow[]; current?: CurrentBelt | null } = {},
): Promise<string> {
  return renderToStaticMarkup(
    await GraduationSection({
      slug: "academia-demo",
      studentId: "s1",
      status: "active",
      rows,
      history,
      current,
      declaredBelt: null,
      declaredDegree: null,
      today: "2026-12-22",
      timeZone: "America/Sao_Paulo",
      canApprove: true,
      voidableId: history[0]?.id ?? null,
      certificates,
    }),
  );
}

async function voidStep(history: GraduationRecord, certificates: StudentCertificates | null) {
  seen.length = 0;
  await section([history], certificates);
  expect(seen).toHaveLength(1);
  return { startingPoint: seen[0]!.startingPoint, hasCertificate: seen[0]!.hasCertificate };
}

describe("ficha do aluno: o que a anulação avisa", () => {
  it("diz se é a confirmação da faixa de entrada e se há certificado valendo", async () => {
    const steps = (revokedAt: string | null): StudentCertificates => ({
      certifiable: new Set(["g1"]),
      records: [certificate(revokedAt)],
    });
    expect(await voidStep(record({ kind: "starting_point" }), steps(null))).toEqual({
      startingPoint: true,
      hasCertificate: true,
    });
    expect(await voidStep(record(), steps(null))).toEqual({
      startingPoint: false,
      hasCertificate: true,
    });
    // Já cancelado, ou a lista de certificados não carregou: nada a avisar.
    expect(await voidStep(record(), steps("2026-12-11T12:00:00Z"))).toEqual({
      startingPoint: false,
      hasCertificate: false,
    });
    expect(await voidStep(record(), null)).toEqual({ startingPoint: false, hasCertificate: false });
  });
});

describe("histórico: a exceção declarada com o nome que o mestre marcou", () => {
  const declared = (over: Partial<GraduationRecord>) =>
    record({ officialExceptions: ["prior_kids_grey_yellow_orange"], ...over });
  const start = (belt: GraduationRecord["belt"]) =>
    record({
      id: "g0",
      kind: "starting_point",
      belt,
      graduatedOn: "2025-06-01",
      approvedAt: "2026-12-01T12:00:00Z",
    });
  const EXCEPTION = /Exceção oficial declarada: ([^<]*)\./;

  it("da roxa para a marrom, só a laranja conta; da azul para a roxa, as três", async () => {
    const brown = await section([declared({ belt: "brown" }), start("purple")]);
    expect(EXCEPTION.exec(brown)?.[1]).toBe("Foi faixa laranja no infantil (antes do app)");
    const purple = await section([declared({ belt: "purple" }), start("blue")]);
    expect(EXCEPTION.exec(purple)?.[1]).toBe(
      "Foi faixa cinza, amarela ou laranja no infantil (antes do app)",
    );
  });
});

describe("sem próximo passo calculado: a ficha diz o que sabe", () => {
  const row = (over: Partial<EligibilityRow>): EligibilityRow => ({
    studentId: "s1",
    fullName: "Olga Fictícia",
    status: "active",
    birthDate: "2011-04-04",
    declaredBelt: "green_black",
    declaredDegree: 3,
    track: null,
    belt: null,
    degree: null,
    beltSince: null,
    lastGraduatedOn: null,
    stepKind: null,
    targetLevelId: null,
    targetBelt: null,
    targetDegree: null,
    situation: "to_confirm",
    withinOfficial: null,
    withinAcademy: null,
    criteria: [],
    reductions: [],
    warnings: [],
    yearAge: 15,
    ...over,
  });

  it("fim da trilha infantil: a data, a idade e quando abre a passagem, sem Aprovar graduação", async () => {
    readDates.mockClear();
    const html = await section([], null, {
      current: { track: "kids", belt: "green_black", degree: 3 },
      rows: [
        row({
          situation: "no_step",
          track: "kids",
          belt: "green_black",
          degree: 3,
          beltSince: "2025-10-01",
          lastGraduatedOn: "2026-09-01",
        }),
      ],
    });
    expect(html).toContain("desde 01/10/2025");
    expect(html).toContain("A passagem para o adulto abre em 2027, o ano em que o aluno faz 16.");
    expect(html).toContain("Idade no ano: 15.");
    expect(html).not.toContain("Aprovar graduação");
    expect(readDates).not.toHaveBeenCalled();
  });

  it("faixa a confirmar: as datas da planilha, a confirmar", async () => {
    readDates.mockResolvedValueOnce({ beltSince: "2025-03-15", degreeSince: null });
    expect(await section([], null, { rows: [row({})] })).toContain(
      "Pela planilha: na faixa desde 15/03/2025. A confirmar.",
    );
    readDates.mockResolvedValueOnce({ beltSince: "2025-03-15", degreeSince: "2026-01-10" });
    expect(await section([], null, { rows: [row({})] })).toContain(
      "Pela planilha: na faixa desde 15/03/2025, último grau em 10/01/2026. A confirmar.",
    );
  });

  it("sem data na planilha, ou se a leitura falhar, a seção continua igual", async () => {
    readDates.mockResolvedValueOnce(null);
    const html = await section([], null, { rows: [row({})] });
    expect(html).toContain("Confirmar faixa atual");
    expect(html).not.toContain("Pela planilha");
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    readDates.mockRejectedValueOnce(new Error("Falha ao carregar as datas da planilha."));
    expect(await section([], null, { rows: [row({})] })).toBe(html);
  });
});
