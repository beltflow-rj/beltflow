import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/import/csv";
import {
  autoMapColumns,
  buildImportRows,
  duplicatedColumns,
  emptyMapping,
  IMPORT_FIELDS,
  importCounts,
  importResultCsv,
  importTemplateCsv,
  missingRequiredFields,
  normalizeImportBelt,
  normalizeImportDate,
  normalizeImportDegree,
  normalizeImportRelationship,
  normalizeImportStatus,
  normalizeLabel,
} from "@/lib/import/students";
import { BELTS, RELATIONSHIP_LABELS } from "@/lib/students/domain";

// Sprint 10a (plano, seção 3; contrato 10a, seção 2): campos do modelo, ligação de colunas e a
// normalização de cada linha para as chaves de public.import_students. Valor desconhecido segue como
// veio, para o banco devolver o erro dele.

describe("normalizeImportDate", () => {
  it.each([
    ["18/12/2010", "2010-12-18"],
    ["8/1/2010", "2010-01-08"],
    ["08.01.2010", "2010-01-08"],
    ["2010-12-18", "2010-12-18"],
    ["2010-1-8", "2010-01-08"],
    [" 18/12/2010 ", "2010-12-18"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeImportDate(input)).toBe(expected);
  });

  it("forma desconhecida segue como veio (o banco devolve import_birth_date_invalid)", () => {
    expect(normalizeImportDate("dezembro de 2010")).toBe("dezembro de 2010");
    expect(normalizeImportDate("18/12/10")).toBe("18/12/10");
  });
});

describe("normalizeImportBelt", () => {
  it("todos os rótulos do sistema viram o código", () => {
    for (const belt of BELTS) {
      expect(normalizeImportBelt(belt.label)).toBe(belt.value);
      expect(normalizeImportBelt(belt.label.toUpperCase())).toBe(belt.value);
      expect(normalizeImportBelt(belt.value)).toBe(belt.value);
    }
  });

  it.each([
    ["Cinza/branca", "grey_white"],
    ["cinza-branca", "grey_white"],
    ["  azul  ", "blue"],
    ["Marrom", "brown"],
    ["Vermelha e preta", "red_black"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeImportBelt(input)).toBe(expected);
  });

  it("desconhecida segue como veio; vazia é vazia", () => {
    expect(normalizeImportBelt("Roxinha")).toBe("Roxinha");
    expect(normalizeImportBelt("")).toBe("");
  });
});

describe("normalizeImportStatus e normalizeImportRelationship", () => {
  it("situação", () => {
    expect(normalizeImportStatus("Ativo")).toBe("active");
    expect(normalizeImportStatus("ATIVA")).toBe("active");
    expect(normalizeImportStatus("Experimental")).toBe("experimental");
    expect(normalizeImportStatus("Trancado")).toBe("Trancado");
    expect(normalizeImportStatus("")).toBe("");
  });

  it("parentesco: os rótulos do sistema e os do modelo", () => {
    for (const [code, label] of Object.entries(RELATIONSHIP_LABELS))
      expect(normalizeImportRelationship(label)).toBe(code);
    expect(normalizeImportRelationship("Mãe")).toBe("mother");
    expect(normalizeImportRelationship("pai")).toBe("father");
    expect(normalizeImportRelationship("Responsável legal")).toBe("legal_guardian");
    expect(normalizeImportRelationship("Avô/Avó")).toBe("grandparent");
    expect(normalizeImportRelationship("Avó")).toBe("grandparent");
    expect(normalizeImportRelationship("Outro")).toBe("other");
    expect(normalizeImportRelationship("Padrinho")).toBe("Padrinho");
  });
});

describe("normalizeImportDegree", () => {
  it.each([
    ["2", 2],
    ["2º", 2],
    ["2° grau", 2],
    ["10", 10],
  ])("%s → %s", (input, expected) => {
    expect(normalizeImportDegree(input)).toBe(expected);
  });

  it("vazio é null; texto segue como veio", () => {
    expect(normalizeImportDegree("")).toBeNull();
    expect(normalizeImportDegree("dois")).toBe("dois");
  });
});

describe("ligação das colunas", () => {
  it("os rótulos do modelo ligam sozinhos, sem acento e sem maiúsculas", () => {
    const headers = IMPORT_FIELDS.map((f) => normalizeLabel(f.label).toUpperCase());
    const mapping = autoMapColumns(headers);
    IMPORT_FIELDS.forEach((field, index) => expect(mapping[field.key]).toBe(index));
    expect(missingRequiredFields(mapping)).toEqual([]);
  });

  it("apelidos comuns e colunas fora de ordem", () => {
    const mapping = autoMapColumns(["Celular", "Aluno", "Nascimento", "Faixa atual", "Observação"]);
    expect(mapping.phone).toBe(0);
    expect(mapping.full_name).toBe(1);
    expect(mapping.birth_date).toBe(2);
    expect(mapping.belt).toBe(3);
    expect(mapping.email).toBeNull();
  });

  it("sem nome ou sem data de nascimento: faltam os obrigatórios", () => {
    expect(missingRequiredFields(autoMapColumns(["Coluna A", "Data de nascimento"]))).toEqual([
      "full_name",
    ]);
  });

  it("a mesma coluna em dois campos é acusada", () => {
    const mapping = { ...emptyMapping(), full_name: 0, guardian_full_name: 0, birth_date: 1 };
    expect(duplicatedColumns(mapping)).toEqual([0]);
  });
});

describe("buildImportRows", () => {
  it("normaliza cada campo, descarta o vazio e mantém a ordem do arquivo", () => {
    const table = parseCsv(
      [
        "Nome completo;Data de nascimento;E-mail;Telefone;Situação;Faixa;Grau;Nome do responsável;Parentesco",
        " Ana  Souza ;15/03/2014;ANA@EXEMPLO.TEST;(21) 99999-0000;Experimental;Cinza e branca;1º;Rita Souza;Mãe",
        "Bruno Lima;2001-07-30;;;;;;;",
      ].join("\r\n"),
    );
    const rows = buildImportRows(table, autoMapColumns(table.headers));
    expect(rows).toEqual([
      {
        full_name: "Ana Souza",
        birth_date: "2014-03-15",
        email: "ana@exemplo.test",
        phone: "21999990000",
        status: "experimental",
        belt: "grey_white",
        degree: 1,
        guardian_full_name: "Rita Souza",
        guardian_relationship: "mother",
      },
      { full_name: "Bruno Lima", birth_date: "2001-07-30" },
    ]);
  });
});

describe("modelo e resultado", () => {
  it("modelo: BOM, `;`, CRLF, os rótulos em português e uma linha sintética", () => {
    const csv = importTemplateCsv();
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe(IMPORT_FIELDS.map((f) => f.label).join(";"));
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe("");
    expect(lines[1]).toContain("Exemplo");
    // O próprio modelo é lido e ligado sozinho.
    const table = parseCsv(csv);
    expect(missingRequiredFields(autoMapColumns(table.headers))).toEqual([]);
    expect(buildImportRows(table, autoMapColumns(table.headers))[0]?.belt).toBe("grey_white");
  });

  it("contagens e o CSV do resultado (com a proteção contra fórmula)", () => {
    const preview = [
      { rowNumber: 1, outcome: "create", errorKey: null, errorMessage: null, studentId: null },
      {
        rowNumber: 2,
        outcome: "create_inactive_minor",
        errorKey: null,
        errorMessage: null,
        studentId: null,
      },
      { rowNumber: 3, outcome: "duplicate", errorKey: null, errorMessage: null, studentId: null },
      {
        rowNumber: 4,
        outcome: "error",
        errorKey: "import_belt_invalid",
        errorMessage: "Faixa desconhecida.",
        studentId: null,
      },
    ] as const;
    expect(importCounts(preview)).toEqual({
      create: 1,
      createInactiveMinor: 1,
      duplicate: 1,
      error: 1,
      toCreate: 2,
      total: 4,
    });
    const csv = importResultCsv(
      [
        { full_name: "Ana" },
        { full_name: "Bia" },
        { full_name: "=HYPERLINK(1)" },
        { full_name: "Dan" },
      ],
      preview,
      true,
    );
    expect(csv).toContain("3;'=HYPERLINK(1);;Já existia (pulado);");
    expect(csv).toContain("4;Dan;;Não importado (erro);Faixa desconhecida.");
  });
});
