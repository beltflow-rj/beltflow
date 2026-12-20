import { describe, expect, it } from "vitest";

import {
  ACCENT_PALETTE,
  canIssueFor,
  certificatePdfPath,
  certificatesOfGraduation,
  certificatePeriod,
  certificatePreviewPath,
  certificatesPrintPath,
  groupByDate,
  hasActiveCertificate,
  issuableCount,
  toStudentCertificates,
  normalizeHex,
  parseExtraSignatures,
  periodText,
  splitCandidates,
  TEMPLATE_OPTIONS,
  batchIssuedFlash,
  chosenColorText,
  pendingCountText,
  singleIssuedFlash,
} from "@/components/certificates/view";
import { ACCENT_CONTRAST_WARN, contrastWithWhite } from "@/lib/certificates/settings-schema";

const TODAY = "2026-12-19";

describe("certificatePeriod", () => {
  it("sem parâmetros: os últimos 90 dias, hoje incluído", () => {
    expect(certificatePeriod({}, TODAY)).toEqual({
      from: "2026-09-21",
      to: TODAY,
      isDefault: true,
      rejected: false,
    });
  });

  it("período válido", () => {
    expect(certificatePeriod({ from: "2026-01-01", to: "2026-06-30" }, TODAY)).toEqual({
      from: "2026-01-01",
      to: "2026-06-30",
      isDefault: false,
      rejected: false,
    });
  });

  it("só o início: até hoje", () => {
    expect(certificatePeriod({ from: "2026-12-01" }, TODAY)).toMatchObject({
      from: "2026-12-01",
      to: TODAY,
      rejected: false,
    });
  });

  it("só o fim: 90 dias antes dele", () => {
    expect(certificatePeriod({ to: "2026-03-31" }, TODAY)).toMatchObject({
      from: "2026-01-01",
      to: "2026-03-31",
    });
  });

  it("lê o primeiro valor quando vem repetido", () => {
    expect(certificatePeriod({ from: ["2026-12-01", "x"] }, TODAY).from).toBe("2026-12-01");
  });

  it.each<[{ from?: string; to?: string }, string]>([
    [{ from: "2026-12-10", to: "2026-12-01" }, "invertido"],
    [{ from: "2026-12-01", to: "2026-12-20" }, "no futuro"],
    [{ from: "2025-01-01", to: "2026-12-01" }, "longo demais"],
    [{ from: "2026-02-30" }, "data que não existe"],
    [{ from: "ontem" }, "formato"],
  ])("recusa %o (%s) e volta ao padrão", (params) => {
    expect(certificatePeriod(params, TODAY)).toMatchObject({
      from: "2026-09-21",
      to: TODAY,
      isDefault: true,
      rejected: true,
    });
  });

  it("aceita exatamente 366 dias", () => {
    expect(certificatePeriod({ from: "2025-12-19", to: TODAY }, TODAY).rejected).toBe(false);
    expect(certificatePeriod({ from: "2025-12-18", to: TODAY }, TODAY).rejected).toBe(true);
  });

  it("texto do período", () => {
    expect(periodText({ from: "2026-09-21", to: TODAY })).toBe("De 21/09/2026 a 19/12/2026");
  });
});

const row = (
  graduationId: string,
  studentName: string,
  graduatedOn: string,
  certificateId: string | null = null,
  revoked = false,
  certifiable = true,
) => ({ graduationId, studentName, graduatedOn, certificateId, revoked, certifiable });

describe("lista por data", () => {
  const items = [
    row("g1", "Bruno", "2026-12-10"),
    row("g2", "Ana", "2026-12-10", "c2"),
    row("g3", "Carla", "2026-11-05", "c3", true),
    row("g4", "Álvaro", "2026-12-10"),
    row("g5", "Davi", "2026-12-15", "c5"),
  ];

  it("certificado cancelado (revoked) conta como sem certificado", () => {
    expect(hasActiveCertificate(items[2]!)).toBe(false);
    expect(hasActiveCertificate(items[1]!)).toBe(true);
    expect(hasActiveCertificate(items[4]!)).toBe(true);
    expect(hasActiveCertificate(items[0]!)).toBe(false);
  });

  it("agrupa da data mais recente para a mais antiga, com nomes em ordem (acentos em pt-BR)", () => {
    const groups = groupByDate(items);
    expect(groups.map((g) => g.date)).toEqual(["2026-12-15", "2026-12-10", "2026-11-05"]);
    expect(groups[1]!.items.map((i) => i.studentName)).toEqual(["Álvaro", "Ana", "Bruno"]);
  });

  it("separa as seções", () => {
    const { pending, issued } = splitCandidates(items);
    expect(pending.map((g) => [g.date, g.items.map((i) => i.graduationId)])).toEqual([
      ["2026-12-10", ["g4", "g1"]],
      ["2026-11-05", ["g3"]],
    ]);
    expect(issued.map((g) => [g.date, g.items.map((i) => i.graduationId)])).toEqual([
      ["2026-12-15", ["g5"]],
      ["2026-12-10", ["g2"]],
    ]);
  });

  it("lista vazia", () => {
    expect(splitCandidates([])).toEqual({ pending: [], issued: [] });
  });

  it("emitir só o certificável sem ativo; o grau com a marca desligada fica sem 'Emitir' (20261224000300)", () => {
    const degreeActive = row("g6", "Eva", "2026-12-10", "c6", false, false);
    const degreeRevoked = row("g7", "Gil", "2026-12-10", "c7", true, false);
    expect(canIssueFor(items[0]!)).toBe(true);
    expect(canIssueFor(items[2]!)).toBe(true);
    expect(canIssueFor(items[1]!)).toBe(false);
    expect(canIssueFor(degreeActive)).toBe(false);
    expect(canIssueFor(degreeRevoked)).toBe(false);
    // O ativo de grau continua em "Emitidos"; o cancelado, em "Sem certificado", sem contar no lote.
    const { pending, issued } = splitCandidates([...items, degreeActive, degreeRevoked]);
    expect(issued.find((g) => g.date === "2026-12-10")!.items.map((i) => i.graduationId)).toEqual([
      "g2",
      "g6",
    ]);
    const pendingDay = pending.find((g) => g.date === "2026-12-10")!.items;
    expect(pendingDay.map((i) => i.graduationId)).toEqual(["g4", "g1", "g7"]);
    expect(issuableCount(pendingDay)).toBe(2);
  });
});

describe("modelo", () => {
  it("três modelos, na ordem do contrato", () => {
    expect(TEMPLATE_OPTIONS.map((t) => [t.key, t.label])).toEqual([
      ["classic", "Clássico"],
      ["modern", "Moderno"],
      ["minimal", "Minimalista"],
    ]);
  });

  it("paleta de 6 cores da marca, no formato do banco, todas com 4,5:1 no branco", () => {
    expect(ACCENT_PALETTE).toHaveLength(6);
    for (const c of ACCENT_PALETTE) {
      expect(c.hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(contrastWithWhite(c.hex), c.label).toBeGreaterThanOrEqual(ACCENT_CONTRAST_WARN);
    }
    // Só cores da identidade v3: o azul #1D4ED8 (fora da marca) saiu.
    expect(ACCENT_PALETTE.map((c) => c.hex)).toEqual([
      "#1B3A6B",
      "#0E1726",
      "#1F5FC7",
      "#6B3FB8",
      "#6E4423",
      "#C1121F",
    ]);
    expect(new Set(ACCENT_PALETTE.map((c) => c.hex)).size).toBe(6);
  });

  it("cor escolhida: o nome da paleta ou 'personalizada (#hex)'", () => {
    expect(chosenColorText("#1B3A6B")).toBe("Cor escolhida: Azul tatame");
    expect(chosenColorText("#1E40AF")).toBe("Cor escolhida: personalizada (#1E40AF)");
    expect(chosenColorText(null)).toMatch(/^Cor escolhida: nenhuma/);
  });

  it("contagens e confirmações da lista", () => {
    expect(pendingCountText(2, 2)).toBe("2 graduações");
    expect(pendingCountText(2, 1)).toBe("2 graduações, 1 para emitir");
    expect(batchIssuedFlash(3, "16/12/2026")).toBe(
      "3 certificados de 16/12/2026 emitidos. Eles estão em Emitidos, mais abaixo.",
    );
    expect(batchIssuedFlash(1, "16/12/2026")).toBe(
      "1 certificado de 16/12/2026 emitido. Ele está em Emitidos, mais abaixo.",
    );
    expect(batchIssuedFlash(0, "16/12/2026")).toMatch(/^Nenhum certificado novo/);
    expect(singleIssuedFlash("2026-0004", "Ana Souza")).toBe(
      "Certificado nº 2026-0004 de Ana Souza emitido. Ele está em Emitidos.",
    );
  });

  it.each([
    ["#1d4ed8", "#1D4ED8"],
    ["1D4ED8", "#1D4ED8"],
    ["  #abcdef ", "#ABCDEF"],
    ["#ABC", null],
    ["#GGGGGG", null],
    ["", null],
    ["##1D4ED8", null],
  ])("normalizeHex(%j) = %j", (input, expected) => {
    expect(normalizeHex(input)).toBe(expected);
  });

  it("assinaturas extras: só objetos {name, role}, no máximo 2", () => {
    expect(parseExtraSignatures(null)).toEqual([]);
    expect(
      parseExtraSignatures([
        { name: "A", role: "Professor", extra: 1 },
        { name: 2, role: "x" },
        { name: "B", role: "Mestre" },
        { name: "C", role: "Mestre" },
      ]),
    ).toEqual([
      { name: "A", role: "Professor" },
      { name: "B", role: "Mestre" },
    ]);
  });
});

describe("endereços", () => {
  it("PDF, impressão e prévia", () => {
    expect(certificatePdfPath("demo", "abc")).toBe("/app/demo/certificates/abc/pdf");
    expect(certificatesPrintPath("demo", "2026-12-10")).toBe(
      "/app/demo/certificates/print?date=2026-12-10",
    );
    expect(certificatePreviewPath("demo", 2)).toBe(
      "/app/demo/settings/certificate/preview?version=2",
    );
  });
});

describe("ficha", () => {
  it("toStudentCertificates: certificáveis e nomes só no certificado da linha", () => {
    const base = { issuedBy: "u", issuedAt: "2026-01-01T00:00:00Z", revocationReason: null };
    const r = toStudentCertificates([
      {
        graduationId: "g1",
        certifiable: true,
        certificateId: "b",
        issuedByName: "Mestre",
        revokedByName: null,
        certificates: [
          { ...base, id: "b", graduationId: "g1", number: "2026-0002", revokedAt: null },
          {
            ...base,
            id: "a",
            graduationId: "g1",
            number: "2026-0001",
            revokedAt: "2026-01-02T00:00:00Z",
          },
        ],
      },
      {
        graduationId: "g2",
        certifiable: true,
        certificateId: null,
        issuedByName: null,
        revokedByName: null,
        certificates: [],
      },
    ]);
    expect([...r.certifiable]).toEqual(["g1", "g2"]);
    expect(r.records.map((c) => [c.id, c.issuerName ?? null])).toEqual([
      ["b", "Mestre"],
      ["a", null],
    ]);
  });

  it("toStudentCertificates: os nomes da DAL valem para todos os certificados, cancelados inclusive", () => {
    const base = { issuedBy: "u", issuedAt: "2026-01-01T00:00:00Z", revocationReason: null };
    const r = toStudentCertificates(
      [
        {
          graduationId: "g1",
          certifiable: true,
          certificateId: "b",
          issuedByName: "Mestre",
          revokedByName: null,
          certificates: [
            { ...base, id: "b", graduationId: "g1", number: "2026-0002", revokedAt: null },
            {
              ...base,
              id: "a",
              graduationId: "g1",
              number: "2026-0001",
              revokedAt: "2026-01-02T00:00:00Z",
              issuedByName: "Professora",
              revokedByName: "Dono",
            },
          ],
        },
      ],
      [
        {
          ...base,
          id: "z",
          graduationId: "g9",
          number: "2026-0009",
          revokedAt: "2026-01-03T00:00:00Z",
          issuedByName: "Dono",
          revokedByName: null,
        },
      ],
    );
    expect(r.records.map((c) => [c.id, c.issuerName, c.revokerName])).toEqual([
      ["b", "Mestre", null],
      ["a", "Professora", "Dono"],
      ["z", "Dono", null],
    ]);
  });

  it("toStudentCertificates: o grau já emitido com a marca desligada traz o certificado, sem entrar nos certificáveis", () => {
    const base = { issuedBy: "u", issuedAt: "2026-01-01T00:00:00Z", revocationReason: null };
    const r = toStudentCertificates([
      {
        graduationId: "g1",
        certifiable: false,
        certificateId: "a",
        issuedByName: "Mestre",
        revokedByName: null,
        certificates: [
          { ...base, id: "a", graduationId: "g1", number: "2026-0001", revokedAt: null },
        ],
      },
    ]);
    expect([...r.certifiable]).toEqual([]);
    expect(r.records.map((c) => [c.id, c.issuerName ?? null])).toEqual([["a", "Mestre"]]);
  });

  it("certificatesOfGraduation: o ativo e os cancelados, o mais novo antes", () => {
    const base = { issuedBy: "u", issuedAt: "2026-01-01T00:00:00Z", revocationReason: null };
    const records = [
      {
        ...base,
        id: "a",
        graduationId: "g1",
        number: "2026-0001",
        revokedAt: "2026-02-01T00:00:00Z",
      },
      { ...base, id: "b", graduationId: "g1", number: "2026-0002", revokedAt: null },
      {
        ...base,
        id: "c",
        graduationId: "g1",
        number: "2026-0003",
        revokedAt: "2026-03-01T00:00:00Z",
      },
      { ...base, id: "d", graduationId: "g2", number: "2026-0004", revokedAt: null },
    ];
    const g1 = certificatesOfGraduation(records, "g1");
    expect(g1.active?.id).toBe("b");
    expect(g1.revoked.map((r) => r.id)).toEqual(["c", "a"]);
    expect(certificatesOfGraduation(records, "g3")).toEqual({ active: null, revoked: [] });
  });
});
