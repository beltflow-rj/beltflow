import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/import/csv";
import {
  annotateDuplicates,
  autoMapColumns,
  buildImportRows,
  degreeWarning,
  DUPLICATE_EXISTING,
  DUPLICATE_IN_FILE,
  GUARDIAN_EXISTING,
  GUARDIAN_NOT_LEGAL,
  importRowDetails,
  importRowLabel,
  importRowMessages,
  type ImportPreviewRow,
  isTemplateExampleRow,
  prepareImportRows,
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
      duplicateExisting: 1,
      duplicateInFile: 0,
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
    // Sem as linhas da planilha, a linha 1 é o cabeçalho: o 1º aluno está na linha 2 (UX-M2).
    expect(csv).toContain("4;'=HYPERLINK(1);;Já cadastrado (pulado);");
    expect(csv).toContain("5;Dan;;Não importado (erro);Faixa desconhecida.");
  });
});

// Rodada de correções da 10a (revisão de UX): linha de exemplo, linha do Excel, repetidos, prévia.
const result = (
  rowNumber: number,
  outcome: ImportPreviewRow["outcome"],
  errorKey: string | null = null,
): ImportPreviewRow => ({
  rowNumber,
  outcome,
  errorKey,
  errorMessage: null,
  studentId: null,
});

describe("linha de exemplo do modelo (UX-A2)", () => {
  it("o modelo baixado e enviado sem mudar dá 0 alunos", () => {
    const table = parseCsv(importTemplateCsv());
    const mapping = autoMapColumns(table.headers);
    const prepared = prepareImportRows(table, mapping);
    expect(prepared.rows).toEqual([]);
    expect(prepared.exampleLine).toBe(2);
  });

  it("os alunos escritos embaixo do exemplo entram, com a linha do Excel", () => {
    const csv =
      importTemplateCsv() +
      "Ana Souza;15/03/2014;;;;;;;;;;\r\n\r\nBia Lima;01/02/2000;;;;;;;;;;\r\n";
    const table = parseCsv(csv);
    const prepared = prepareImportRows(table, autoMapColumns(table.headers));
    expect(prepared.rows.map((r) => r.full_name)).toEqual(["Ana Souza", "Bia Lima"]);
    // Cabeçalho na 1, exemplo na 2, Ana na 3, linha vazia na 4, Bia na 5.
    expect(prepared.lines).toEqual([3, 5]);
    expect(prepared.exampleLine).toBe(2);
  });

  it("uma linha com qualquer campo diferente do exemplo é um aluno", () => {
    const mapping = autoMapColumns(["Nome completo", "Data de nascimento"]);
    expect(
      isTemplateExampleRow(
        { full_name: "Aluno Exemplo da Silva", birth_date: "2014-03-15" },
        mapping,
      ),
    ).toBe(true);
    expect(
      isTemplateExampleRow(
        { full_name: "Aluno Exemplo da Silva", birth_date: "2014-03-16" },
        mapping,
      ),
    ).toBe(false);
  });
});

describe("parseCsv: a linha de cada registro na planilha (UX-M2)", () => {
  it("conta o cabeçalho e as linhas vazias; uma célula com quebra de linha é uma linha só", () => {
    const table = parseCsv('Nome;Data\n\nAna;"a\nb"\nBia;x\n');
    expect(table.lines).toEqual([3, 4]);
  });
});

describe("repetidos (UX-M1)", () => {
  const rows = [
    { full_name: "Rafael Teixeira", birth_date: "2010-01-01" },
    { full_name: "Carla", birth_date: "2011-01-01" },
    { full_name: "rafael  teixeira", birth_date: "2010-01-01" },
  ];

  it("a chave do banco separa repetido na planilha de já cadastrado", () => {
    const annotated = annotateDuplicates(rows, [
      result(1, "create"),
      result(2, "duplicate", DUPLICATE_EXISTING),
      result(3, "duplicate", DUPLICATE_IN_FILE),
    ]);
    expect(annotated[1]?.duplicateOf).toBeNull();
    expect(annotated[2]?.duplicateOf).toBe(1);
    expect(importCounts(annotated)).toMatchObject({ duplicateExisting: 1, duplicateInFile: 1 });
    expect(importRowLabel(annotated[1]!, false)).toBe("Já cadastrado (pulado)");
    expect(importRowLabel(annotated[2]!, false, (n) => n + 1)).toBe(
      "Repetido na planilha, igual à linha 2 (pulado)",
    );
  });

  it("nas linhas que entram, a chave explica o responsável (não legal, já cadastrado)", () => {
    expect(importRowLabel(result(1, "create_inactive_minor", GUARDIAN_NOT_LEGAL), false)).toBe(
      "Avô, avó ou outro parentesco não é responsável legal: entra inativo",
    );
    expect(importRowLabel(result(1, "create_inactive_minor"), false)).toBe(
      "Menor sem responsável legal: entra inativo",
    );
    expect(importRowLabel(result(1, "create", GUARDIAN_EXISTING), true)).toBe(
      "Criado, com o responsável que já estava cadastrado",
    );
    expect(importCounts([result(1, "create", GUARDIAN_EXISTING)])).toMatchObject({
      create: 1,
      error: 0,
    });
  });

  it("sem a chave, a repetição no arquivo é deduzida da ordem", () => {
    const annotated = annotateDuplicates(rows, [
      result(1, "duplicate"),
      result(2, "create"),
      result(3, "duplicate"),
    ]);
    expect(annotated[0]?.errorKey).toBe(DUPLICATE_EXISTING);
    expect(annotated[2]?.errorKey).toBe(DUPLICATE_IN_FILE);
  });
});

describe("prévia: faixa, situação, responsável e erros (UX-A3, UX-B3)", () => {
  it("mostra o responsável com o parentesco e avisa quando ele não é responsável legal", () => {
    expect(
      importRowDetails({
        full_name: "Ana",
        belt: "grey_white",
        degree: 1,
        guardian_full_name: "Carla Lopes",
        guardian_relationship: "mother",
      }),
    ).toEqual({
      belt: "grey_white",
      degree: 1,
      statusLabel: "Ativo",
      guardian: "Carla Lopes (mãe)",
      guardianNotLegal: false,
    });
    const grand = importRowDetails({
      guardian_full_name: "Zé",
      guardian_relationship: "grandparent",
    });
    expect(grand.guardianNotLegal).toBe(true);
    expect(
      importRowDetails({ guardian_full_name: "Zé", guardian_relationship: "other" })
        .guardianNotLegal,
    ).toBe(true);
    expect(importRowDetails({ status: "experimental" }).statusLabel).toBe("Experimental");
  });

  it("menor sem responsável legal: o rótulo da prévia", () => {
    expect(importRowLabel(result(1, "create_inactive_minor"), false)).toBe(
      "Menor sem responsável legal: entra inativo",
    );
  });

  it("grau acima do máximo da faixa na regra da academia vira aviso; sem regra, nada", () => {
    expect(degreeWarning({ belt: "brown", degree: 9 }, { brown: 4 })).toBe(
      "Marrom vai até o 4º grau na sua regra. Confira.",
    );
    expect(degreeWarning({ belt: "brown", degree: 4 }, { brown: 4 })).toBeNull();
    expect(degreeWarning({ belt: "brown", degree: 9 }, {})).toBeNull();
  });

  it("todos os erros da linha de uma vez, com 'Falta a data de nascimento'", () => {
    const messages = importRowMessages(
      { full_name: "Ana", email: "sem-arroba", belt: "Laranja escura" },
      { outcome: "error", errorKey: "import_birth_date_invalid", errorMessage: "Data inválida." },
    );
    expect(messages[0]).toBe("Falta a data de nascimento.");
    expect(messages).toContain("E-mail do aluno inválido.");
    expect(messages.some((m) => m.startsWith("Faixa desconhecida"))).toBe(true);
    expect(
      importRowMessages(
        { full_name: "Ana" },
        { outcome: "create", errorKey: null, errorMessage: null },
      ),
    ).toEqual([]);
  });
});
