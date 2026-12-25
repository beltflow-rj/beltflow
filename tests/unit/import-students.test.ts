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
  importedText,
  importGains,
  type ImportLinkNames,
  importResultCsv,
  type ImportRow,
  importRowLinks,
  importTemplateCsv,
  missingRequiredFields,
  normalizeImportBelt,
  normalizeImportDate,
  normalizeImportDegree,
  normalizeImportDueDay,
  normalizeImportRelationship,
  normalizeImportStatus,
  normalizeLabel,
  unusedColumns,
  normalizeImportPhone,
} from "@/lib/import/students";
import { BELTS, RELATIONSHIP_LABELS } from "@/lib/students/domain";

// Sprint 10a (plano, seção 3; contrato 10a, seção 2): campos do modelo, ligação de colunas e a
// normalização de cada linha para as chaves de public.import_students. Valor desconhecido segue como
// veio, para o banco devolver o erro dele. Sprint 10d (contrato 10d, seção 5): turma, plano,
// vencimento e datas da faixa, e quem já está cadastrado ganhando só o que falta.

/** Uma linha do resultado como o banco devolve, sem turma, plano nem faixa. */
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
  classesAdded: 0,
  planLinked: false,
  beltFilled: false,
});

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

  // Sprint 16: o banco tira estes caracteres (private.squish_text) e aceita a data; a prévia lia outra coisa.
  it.each([
    ["espaço de largura zero", "\u200b"],
    ["não separador de largura zero", "\u200c"],
    ["separador de largura zero", "\u200d"],
    ["junção de palavras", "\u2060"],
    ["BOM", "\ufeff"],
    ["controle", "\u0001"],
    ["controle do Windows", "\u0085"],
    ["espaço que não quebra", "\u00a0"],
  ])("tira o que ninguém vê: %s", (_, hidden) => {
    for (const date of ["18/12/2010", "2010-12-18"])
      expect(normalizeImportDate(`${hidden}${date}${hidden}`)).toBe("2010-12-18");
  });

  it("também no meio da data, quando o caractere não ocupa lugar", () => {
    expect(normalizeImportDate("18/\u200b12/2010")).toBe("2010-12-18");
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
    expect(normalizeImportStatus("Cancelado")).toBe("Cancelado");
    expect(normalizeImportStatus("")).toBe("");
  });

  it.each(["Trancado", "TRANCADA", "Afastado", "Afastada", "Matrícula trancada", "Licença"])(
    "%s entra como afastado (D-10d-7)",
    (value) => {
      expect(normalizeImportStatus(value)).toBe("on_leave");
      expect(importRowDetails({ status: normalizeImportStatus(value) }).statusLabel).toBe(
        "Afastado",
      );
    },
  );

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

describe("normalizeImportDueDay", () => {
  it.each([
    ["10", 10],
    ["05", 5],
    ["dia 10", 10],
    ["Dia 5", 5],
    ["15/01/2027", 15],
    ["2027-01-31", 31],
  ])("%s → %s", (input, expected) => {
    expect(normalizeImportDueDay(input)).toBe(expected);
  });

  it("vazio é null; o que não é um dia segue como veio, e o banco recusa se houver plano", () => {
    expect(normalizeImportDueDay(" ")).toBeNull();
    for (const value of ["todo dia 10 do mês", "31/02/2027", "10 e 20", "à vista"])
      expect(normalizeImportDueDay(value)).toBe(value);
    // 32 é um número: quem diz que não existe é a regra (1 a 31), não o formato.
    expect(normalizeImportDueDay("32")).toBe(32);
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

// Sprint 16, uso do app (traco-celula-vazia): muita planilha põe um traço, ou "não tem", onde não há dado.
describe("célula que diz que não tem", () => {
  const COLUMNS =
    "Nome;Nascimento;E-mail;Telefone;Data de matrícula;Situação;Faixa;Grau;Na faixa desde;Último grau em;Responsável;E-mail do responsável;Telefone do responsável;Parentesco;Turma;Plano;Vencimento";
  /** As linhas como vão para o banco, com a turma e o plano de cada uma. */
  const read = (...lines: string[]) => {
    const table = parseCsv([COLUMNS, ...lines].join("\n"));
    return prepareImportRows(table, autoMapColumns(table.headers));
  };
  /** Uma criança com o mesmo valor nas quinze colunas que não são obrigatórias. */
  const childWith = (value: string) =>
    `Kim Lagunar;24/06/2018;${Array.from({ length: 15 }, () => value).join(";")}`;

  it.each(["-", "--", "–", "—", "- -", " - ", "\u2212", "‑", "\u00ad", "\u200b", "—\u00a0—"])(
    "só traços (%j) é célula vazia em qualquer coluna",
    (dash) => {
      const { rows, names } = read(childWith(dash));
      expect(rows).toEqual([{ full_name: "Kim Lagunar", birth_date: "2018-06-24" }]);
      expect(names).toEqual([{ className: "", planName: "" }]);
    },
  );

  it("no nome e no nascimento também: a linha pede o que falta", () => {
    const { rows } = read("-;—;ana@exemplo.test;;;;;;;;;;;;;;");
    expect(rows).toEqual([{ email: "ana@exemplo.test" }]);
    expect(
      importRowMessages(rows[0]!, {
        outcome: "error",
        errorKey: "import_name_invalid",
        errorMessage: "Nome inválido.",
      }),
    ).toEqual(["Falta o nome completo.", "Falta a data de nascimento."]);
  });

  it.each([
    "x",
    "XXX",
    "n/a",
    "N.A.",
    "NÃO TEM",
    "não possui",
    "não há",
    "não se aplica",
    "Nenhum",
    "sem",
    "sem responsável",
    "sem e-mail",
    "não tem telefone",
    "nenhum celular",
  ])("%j vale como vazio no contato e no responsável, e só neles", (nothing) => {
    const { rows, names } = read(childWith(nothing));
    const [row] = rows as [ImportRow];
    for (const key of [
      "email",
      "phone",
      "guardian_full_name",
      "guardian_email",
      "guardian_phone",
      "guardian_relationship",
    ] as const)
      expect(row, key).not.toHaveProperty(key);
    // Nas outras colunas, quem diz que não entendeu é o banco.
    expect(row).toMatchObject({ status: nothing, belt: nothing, degree: nothing });
    expect(names).toEqual([{ className: nothing, planName: nothing }]);
  });

  // Conferência (parentesco-nenhum-vira-responsavel-legal): a vizinha virava responsável legal da criança.
  describe("no parentesco, ao lado de um responsável de verdade", () => {
    /** Uma criança com este nome, e-mail, telefone e parentesco do responsável. */
    const relationship = (...cells: [string, string, string, string]) =>
      read(`Kim Lagunar;24/06/2018;;;;;;;;;${cells.join(";")};;;`).rows[0]!.guardian_relationship;

    it.each(["Nenhum", "não tem", "sem", "x", "n/a"])("%j não é uma célula vazia", (word) => {
      for (const [name, email, phone] of [
        ["Zilda", "", "(20) 99999-5700"],
        ["Zilda", "", ""],
        ["-", "zilda@exemplo.test", "não tem"],
        ["", "", "(20) 99999-5700"],
      ] as const)
        expect(relationship(name, email, phone, word), `${name}|${email}|${phone}`).toBe(word);
      // Sem ninguém na linha, continua sendo.
      for (const nobody of ["", "-", "não tem"])
        expect(relationship(nobody, nobody, nobody, word)).toBeUndefined();
    });

    it("e a linha pede um parentesco que existe; o traço continua vazio", () => {
      const row = read("Kim;24/06/2018;;;;;;;;;Zilda;;(20) 99999-5700;Nenhum;;;").rows[0]!;
      expect(
        importRowMessages(row, {
          outcome: "error",
          errorKey: "import_guardian_invalid",
          errorMessage: "Frase geral.",
        }),
      ).toEqual([
        "Parentesco desconhecido. Use Mãe, Pai, Responsável legal, Avó ou avô, ou Outro.",
      ]);
      for (const dash of ["-", "—", ""])
        expect(relationship("Zilda", "", "(20) 99999-5700", dash)).toBeUndefined();
    });
  });

  it("o que parece com um desses continua sendo um dado", () => {
    const { rows } = read(
      "Ana;10/05/1990;xavier@exemplo.test;(20) 99999-0001;;;;;;;Nana;;;Outro;;;",
    );
    expect(rows[0]).toMatchObject({
      email: "xavier@exemplo.test",
      phone: "20999990001",
      guardian_full_name: "Nana",
      guardian_relationship: "other",
    });
    // Um número com "sem" ou "x" no meio não é "não tem".
    expect(normalizeImportPhone("20 99999-0001 sem whatsapp")).toBe("20999990001");
    expect(read("Ana;10/05/1990;?;;;;;;;;;;;;;;").rows[0]).toMatchObject({ email: "?" });
  });

  it("coluna só com traços não é uma coluna que sobrou", () => {
    const table = parseCsv("Aluno;Nasc.;CPF;Obs\nAna;10/05/1990;-;—\nBia;11/05/1991;;x\n");
    expect(unusedColumns(table, autoMapColumns(table.headers))).toEqual(["Obs"]);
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
      result(1, "create"),
      result(2, "create_inactive_minor"),
      result(3, "duplicate"),
      { ...result(4, "error", "import_belt_invalid"), errorMessage: "Faixa desconhecida." },
    ];
    expect(importCounts(preview)).toEqual({
      create: 1,
      createInactiveMinor: 1,
      completed: 0,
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
      { done: true },
    );
    expect(csv.split("\r\n")[0]).toBe(
      "\uFEFFLinha;Nome completo;Data de nascimento;Resultado;Motivo;Turma;Plano",
    );
    // Sem as linhas da planilha, a linha 1 é o cabeçalho: o 1º aluno está na linha 2 (UX-M2).
    expect(csv).toContain("4;'=HYPERLINK(1);;Já cadastrado (pulado);;;\r\n");
    expect(csv).toContain(
      "5;Dan;;Não importado (erro);Faixa desconhecida. Falta a data de nascimento.;;\r\n",
    );
  });

  it("o CSV do resultado traz a turma e o plano que o aluno ganhou, e por que não ganhou", () => {
    const names: ImportLinkNames = {
      classes: { k: "Kids", n: "Adulto; noite" },
      plans: { p: "Mensal" },
      defaultDueDay: 10,
    };
    const linked: ImportRow = { class_ids: ["k", "n"], plan_id: "p" };
    const csv = importResultCsv(
      [
        { full_name: "Ana", ...linked },
        { full_name: "Bia", ...linked, status: "on_leave" },
        { full_name: "Caio", ...linked },
      ],
      [
        { ...result(1, "create"), classesAdded: 2, planLinked: true },
        { ...result(2, "create"), classesAdded: 2 },
        result(3, "duplicate", DUPLICATE_EXISTING),
      ],
      { done: true, names },
    );
    expect(csv).toContain('2;Ana;;Criado;;"Kids, Adulto; noite";Mensal\r\n');
    expect(csv).toMatch(/3;Bia;;Criado;"Fica sem plano: [^"]+";"Kids, Adulto; noite";\r\n/);
    expect(csv).toContain("4;Caio;;Já cadastrado (pulado);;;\r\n");
  });
});

// Rodada de correções da 10a (revisão de UX): linha de exemplo, linha do Excel, repetidos, prévia.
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

  it("pulado, o exemplo não troca a turma nem o plano de quem está embaixo dele", () => {
    const table = parseCsv(importTemplateCsv());
    const student = (cells: Record<string, string>) => table.headers.map((h) => cells[h] ?? "");
    table.rows.push(
      student({ "Nome completo": "Ana", Turma: "Kids", Plano: "Mensal" }),
      student({ "Nome completo": "Bia", Turma: "Adulto noite" }),
    );
    const { rows, names, exampleLine } = prepareImportRows(table, autoMapColumns(table.headers));
    expect(exampleLine).toBe(2);
    expect(rows.map((row, i) => [row.full_name, names[i]])).toEqual([
      ["Ana", { className: "Kids", planName: "Mensal" }],
      ["Bia", { className: "Adulto noite", planName: "" }],
    ]);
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
      beltSince: null,
      degreeSince: null,
      statusLabel: "Ativo",
      phone: null,
      email: null,
      enrolledOn: null,
      guardian: "Carla Lopes (mãe)",
      guardianContact: null,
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

  it("mostra o contato e as datas como se escrevem aqui; o que não é um nem outro, como veio", () => {
    expect(
      importRowDetails({
        phone: "21999990000",
        email: "ana@exemplo.test",
        enrolled_on: "2024-02-01",
        belt_since: "2024-08-15",
        degree_since: "ano passado",
        guardian_full_name: "Carla Lopes",
        guardian_phone: "2133334444",
        guardian_email: "carla@exemplo.test",
      }),
    ).toMatchObject({
      phone: "(21) 99999-0000",
      email: "ana@exemplo.test",
      enrolledOn: "01/02/2024",
      beltSince: "15/08/2024",
      degreeSince: "ano passado",
      guardian: "Carla Lopes (responsável legal)",
      guardianContact: "(21) 3333-4444, carla@exemplo.test",
    });
    // Com o zero antes do DDD, a planilha entra com o número que disca (ensaio, abuso-2).
    expect(normalizeImportPhone("021 980031021")).toBe("21980031021");
    // Coluna errada no telefone: a pessoa vê o que ia para a ficha.
    expect(importRowDetails({ phone: "12345678901234" }).phone).toBe("12345678901234");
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

  it("o grau que a própria faixa já diz não é aviso", () => {
    // Nas faixas vermelhas a regra não conta graus: a vermelha e preta é o 7º, a vermelha, 9º ou 10º.
    const rule = { red_black: 0, red_white: 0, red: 0, black: 6 };
    expect(degreeWarning({ belt: "red_black", degree: 7 }, rule)).toBeNull();
    expect(degreeWarning({ belt: "red_white", degree: 8 }, rule)).toBeNull();
    for (const degree of [9, 10]) expect(degreeWarning({ belt: "red", degree }, rule)).toBeNull();
    expect(degreeWarning({ belt: "red_black", degree: 8 }, rule)).toContain("não tem grau");
    expect(degreeWarning({ belt: "black", degree: 7 }, rule)).toContain("vai até o 6º grau");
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

// Sprint 10d (contrato 10d, seções 4 e 5).
describe("quem já está cadastrado ganha só o que falta (D-10d-2)", () => {
  const completed = (gains: Partial<ImportPreviewRow>) => ({ ...result(1, "completed"), ...gains });

  it.each<[Partial<ImportPreviewRow>, string]>([
    [{ classesAdded: 1 }, "Já cadastrado: ganha turma"],
    [{ classesAdded: 3, planLinked: true }, "Já cadastrado: ganha 3 turmas e plano"],
    [
      { classesAdded: 1, planLinked: true, beltFilled: true },
      "Já cadastrado: ganha turma, plano e faixa",
    ],
    // O banco não tem marca para as datas: completado sem mais nada ganhou só elas.
    [{}, "Já cadastrado: ganha datas da faixa"],
  ])("%o", (gains, label) => {
    expect(importRowLabel(completed(gains), false)).toBe(label);
    expect(importRowLabel(completed(gains), true)).toBe(label.replace("ganha", "ganhou"));
  });

  it("conta à parte dos criados e dos pulados", () => {
    expect(importCounts([result(1, "create"), completed({}), result(3, "duplicate")])).toEqual({
      create: 1,
      createInactiveMinor: 0,
      completed: 1,
      duplicate: 1,
      duplicateExisting: 1,
      duplicateInFile: 0,
      error: 0,
      toCreate: 1,
      total: 3,
    });
  });

  it("a ficha inativa é pulada com o motivo dela, e não como repetida", () => {
    const rows = [{ full_name: "Ana", birth_date: "1990-05-10" }];
    const [row] = annotateDuplicates(rows, [
      result(1, "duplicate", "import_duplicate_inactive"),
    ]) as [ImportPreviewRow];
    expect(importCounts([row])).toMatchObject({ duplicateExisting: 1, duplicateInFile: 0 });
    expect(importRowLabel(row, false)).toBe(
      "Já cadastrado e inativo: a turma e o plano ficam para quando ele voltar (pulado).",
    );
  });

  it.each([
    [99, 3, "99 alunos importados e 3 completados"],
    [1, 1, "1 aluno importado e 1 completado"],
    [0, 3, "3 alunos completados"],
    [0, 1, "1 aluno completado"],
    [1000, 0, "1.000 alunos importados"],
    [0, 0, "0 alunos importados"],
  ])("%i criados e %i completados: %s", (toCreate, completedCount, text) => {
    expect(importedText({ toCreate, completed: completedCount })).toBe(text);
  });
});

describe("importGains", () => {
  it("soma quem ganhou turma e plano, e quem entrou agora sem um dos dois", () => {
    expect(
      importGains(
        [],
        [
          { ...result(1, "create"), classesAdded: 2, planLinked: true },
          { ...result(2, "create"), classesAdded: 1 },
          result(3, "create_inactive_minor"),
          { ...result(4, "completed"), planLinked: true },
          { ...result(5, "completed"), beltFilled: true },
          result(6, "duplicate", DUPLICATE_EXISTING),
          result(7, "error", "import_name_invalid"),
        ],
      ),
    ).toEqual({
      withClass: 2,
      withPlan: 2,
      withoutClass: 1,
      withoutPlan: 2,
      // O menor inativo não entra em turma nem recebe plano agora.
      classToLink: 0,
      planToLink: 1,
      // Os dois que entraram treinando; o menor inativo ainda não.
      beltsToCheck: 2,
      beltsFilled: 1,
    });
  });

  it("o afastado pode ir para uma turma, mas não receber plano", () => {
    const rows: ImportRow[] = [{ status: "on_leave", plan_id: "p" }, { status: "active" }];
    expect(importGains(rows, [result(1, "create"), result(2, "create")])).toMatchObject({
      withoutPlan: 2,
      classToLink: 2,
      planToLink: 1,
    });
  });

  it("ficha que ganhou faixa: só é certo que está na lista quando a linha traz turma ou plano", () => {
    const filled = (rowNumber: number) => ({ ...result(rowNumber, "completed"), beltFilled: true });
    const rows: ImportRow[] = [{ class_ids: ["k"] }, { plan_id: "p" }, { belt: "blue" }];
    expect(importGains(rows, [filled(1), filled(2), filled(3)])).toMatchObject({
      beltsToCheck: 2,
      beltsFilled: 1,
    });
  });
});

describe("importRowLinks: a turma, o plano e o vencimento que o aluno recebe", () => {
  const names: ImportLinkNames = {
    classes: { k: "Kids", n: "Adulto noite" },
    plans: { p: "Mensal adulto" },
    defaultDueDay: 5,
  };
  const row: ImportRow = { class_ids: ["n", "k"], plan_id: "p", due_day: 10 };
  const both = { classesAdded: 2, planLinked: true, beltFilled: false };
  const none = { classesAdded: 0, planLinked: false, beltFilled: false };

  it("o nome de cada um, e o dia da planilha ou o padrão da academia", () => {
    expect(importRowLinks(row, { outcome: "create", ...both }, names)).toEqual({
      classes: ["Adulto noite", "Kids"],
      plan: "Mensal adulto",
      dueDay: "dia 10",
      note: null,
    });
    const { due_day: _day, ...noDay } = row;
    expect(importRowLinks(noDay, { outcome: "create", ...both }, names).dueDay).toBe(
      "dia 5, o padrão da academia",
    );
  });

  it("o banco manda: o que ele não deu não aparece, e a linha diz por quê", () => {
    // Menor que entra inativo: nem turma nem plano, e o próximo passo.
    const minor = importRowLinks(row, { outcome: "create_inactive_minor", ...none }, names);
    expect(minor).toMatchObject({ classes: [], plan: null, dueDay: null });
    expect(minor.note).toContain("mude o status para Ativo na ficha e envie a planilha de novo");
    // Afastado: na turma, sem plano.
    const away = importRowLinks(row, { outcome: "create", ...both, planLinked: false }, names);
    expect(away).toMatchObject({ classes: ["Adulto noite", "Kids"], plan: null });
    // Não promete nada a quem se afastar depois: esse continua com o plano.
    expect(away.note).toContain("já vem afastado na planilha, então não é cobrado");
    // O banco só liga o plano da planilha a quem está ativo.
    expect(away.note).toContain("mude o status para Ativo na ficha e, depois, ligue o plano");
  });

  it("sem turma e sem plano na linha não há o que explicar", () => {
    for (const outcome of ["create", "create_inactive_minor"] as const)
      expect(importRowLinks({}, { outcome, ...none }, names).note).toBeNull();
  });

  it("quem já tem plano é completado só com a turma, sem explicação errada", () => {
    expect(
      importRowLinks(row, { outcome: "completed", ...both, planLinked: false }, names),
    ).toEqual({ classes: ["Adulto noite", "Kids"], plan: null, dueDay: null, note: null });
  });
});

describe("unusedColumns", () => {
  const table = parseCsv(
    "Aluno;Nasc.;CPF;Observações;;Vazia;Vencimento;CPF\nAna;10/05/1990;1;x;y;;10;2\nBia;11/05/1991;;;;;;\n",
  );

  it("diz o nome das colunas que ninguém usou; a que não tem nada escrito não conta", () => {
    expect(unusedColumns(table, autoMapColumns(table.headers))).toEqual([
      "CPF (coluna 3)",
      "Observações",
      "Coluna 5",
      "CPF (coluna 8)",
    ]);
  });

  it("a coluna ligada a um campo que não vale nesta importação também conta", () => {
    expect(unusedColumns(table, autoMapColumns(table.headers), ["due_day"])).toContain(
      "Vencimento",
    );
  });

  it("no modelo não sobra nenhuma", () => {
    const template = parseCsv(importTemplateCsv());
    expect(unusedColumns(template, autoMapColumns(template.headers))).toEqual([]);
  });
});

// O banco aceita, ou recusa, do mesmo jeito (private.import_email_ok): a linha com outro erro não acusa um e-mail certo.
describe("e-mail numa linha com outro erro", () => {
  const messages = (email: string) =>
    importRowMessages(
      { full_name: "Ana Souza", birth_date: "27/3/01", email },
      { outcome: "error", errorKey: "import_birth_date_invalid", errorMessage: "Data inválida." },
    );

  it("o caractere que ninguém vê não é um erro", () => {
    for (const hidden of ["\u200b", "\u200d", "\ufeff"])
      expect(messages(`ana${hidden}@exemplo.test${hidden}`)).toEqual(["Data inválida."]);
  });

  it("até 254 caracteres; com mais um, o banco recusa", () => {
    const email = (length: number) => `${"a".repeat(length - "@exemplo.test".length)}@exemplo.test`;
    expect(messages(email(254))).toEqual(["Data inválida."]);
    expect(messages(email(255))).toEqual(["Data inválida.", "E-mail do aluno inválido."]);
  });
});

describe("telefone com +55 numa linha com outro erro (ensaio, abuso-3)", () => {
  const messages = (extra: ImportRow) =>
    importRowMessages(
      { full_name: "Ana Souza", birth_date: "27/3/01", ...extra },
      { outcome: "error", errorKey: "import_birth_date_invalid", errorMessage: "Data inválida." },
      "2026-12-22",
    );

  it("não acusa o telefone que o app aceita, do aluno nem do responsável", () => {
    expect(messages({ phone: "5521980261182" })).toEqual(["Data inválida."]);
    expect(messages({ guardian_full_name: "Carla", guardian_phone: "5521980261182" })).toEqual([
      "Data inválida.",
    ]);
  });

  it("o curto demais continua acusado", () => {
    expect(messages({ phone: "980261182" })).toHaveLength(2);
  });
});

describe("telefone com ramal ou texto junto (Sprint 16)", () => {
  it("letra entre dígitos: vai como veio, porque juntar o ramal daria outro número", () => {
    // 21333344442 tem 11 dígitos: o banco aceitaria.
    expect(normalizeImportPhone(" (21) 3333-4444 ramal 2 ")).toBe("(21) 3333-4444 ramal 2");
    for (const phone of [
      "2133334444 R.12",
      "(21) 3333-4444 ramal\n2",
      "(21) 3333-4444 após as 18",
      "WhatsApp: (21) 3333-4444 ramal 2",
      "(0xx21) 3333-4444 ramal 2",
      // O 0xx é o do começo: aqui o zero é o último dígito do número.
      "(21) 3333-4440 xx2",
    ])
      expect(normalizeImportPhone(phone)).toBe(phone);
  });

  it("o 0xx e o texto antes do número não mudam qual é", () => {
    for (const phone of [
      "(0xx21) 99999-0001",
      "0XX21 99999-0001",
      "0 xx 21 99999-0001",
      "(0xx) 21 99999-0001",
      "0xx (21) 99999-0001 Ana",
      "WhatsApp: (21) 99999-0001",
      "mãe 21 99999-0001",
      "Cel. (0xx21) 99999-0001",
    ])
      expect(normalizeImportPhone(phone), phone).toBe("21999990001");
  });

  it("texto depois do número inteiro, espaço e pontuação continuam passando", () => {
    for (const phone of [
      "(21) 99999-0001 Ana",
      "(21) 99999-0001 (mãe)",
      "21.99999.0001",
      "021 99999 0001",
    ])
      expect(normalizeImportPhone(phone)).toBe("21999990001");
    expect(normalizeImportPhone("+55 (21) 99999-0001 Ana")).toBe("5521999990001");
    // Sem número nenhum, como antes.
    expect(normalizeImportPhone("não tem")).toBe("não tem");
  });

  const row = (extra: ImportRow): ImportRow => ({
    full_name: "Lia Prado",
    birth_date: "2018-05-10",
    guardian_full_name: "Carla Prado",
    guardian_phone: "21999990001",
    ...extra,
  });
  const messages = (extra: ImportRow, errorKey: string, errorMessage: string) =>
    importRowMessages(row(extra), { outcome: "error", errorKey, errorMessage }, "2026-12-22");

  it("a linha diz por quê no lugar da frase geral do banco, do aluno e do responsável", () => {
    expect(
      messages({ phone: "(21) 3333-4444 ramal 2" }, "import_phone_invalid", "Frase geral."),
    ).toEqual(["Telefone com ramal ou texto junto: deixe só o número, com DDD."]);
    expect(
      messages(
        { guardian_phone: "(21) 3333-4444 ramal 2" },
        "import_guardian_invalid",
        "Frase geral.",
      ),
    ).toEqual(["Telefone do responsável com ramal ou texto junto: deixe só o número, com DDD."]);
    // Com outro erro na linha, sai junto com ele.
    expect(
      messages({ phone: "2133334444 r2" }, "import_birth_date_invalid", "Data inválida."),
    ).toEqual(["Data inválida.", "Telefone com ramal ou texto junto: deixe só o número, com DDD."]);
  });

  it("o número de outro país guarda o +, sem virar erro nem mudar o que a prévia mostra", () => {
    expect(normalizeImportPhone("+351 912 345 678")).toBe("+351912345678");
    expect(normalizeImportPhone("WhatsApp: (+1) 212 555-0100")).toBe("+12125550100");
    expect(importRowDetails({ phone: "+351912345678" }).phone).toBe("351912345678");
    for (const extra of [{ phone: "+351912345678" }, { guardian_phone: "+351912345678" }])
      expect(messages(extra, "import_birth_date_invalid", "Data inválida.")).toEqual([
        "Data inválida.",
      ]);
  });

  // Uso do app (dois-telefones-na-celula): os dígitos dos dois, juntos, eram um número que não existe na planilha.
  it.each([
    "(20) 99999-1006 / (20) 3333-1006",
    "99999-2009 / 3333-2009",
    "20999991007 ou 2033331007",
    "(20) 99999-1006 e 3333-1006",
    "(20) 99999-1006, (20) 3333-1006",
    "(20) 99999-1006 - (20) 3333-1006",
    "20999991006 20999991007",
    "(0xx20) 99999-1006 / (0xx20) 3333-1006",
    "+55 20 99999-1006 / +55 20 3333-1006",
  ])(
    "dois telefones na célula: aparece como veio, e a frase pede para deixar um só (%s)",
    (cell) => {
      expect(normalizeImportPhone(cell)).toBe(cell);
      expect(importRowDetails({ phone: cell }).phone).toBe(cell);
      expect(messages({ phone: cell }, "import_phone_invalid", "Frase geral.")).toEqual([
        "Telefone com mais de um número: deixe um só, com DDD.",
      ]);
      expect(messages({ guardian_phone: cell }, "import_guardian_invalid", "Frase geral.")).toEqual(
        ["Telefone do responsável com mais de um número: deixe um só, com DDD."],
      );
    },
  );

  it("um número só continua como estava: com ramal, com dígito a mais ou comprido demais", () => {
    for (const cell of ["(21) 3333-4444 ramal 1234", "+55 (21) 3333-4444 ramal 1234"])
      expect(messages({ phone: cell }, "import_phone_invalid", "Frase geral."), cell).toEqual([
        "Telefone com ramal ou texto junto: deixe só o número, com DDD.",
      ]);
    expect(normalizeImportPhone("(20) 3333-4444/45")).toBe("203333444445");
    expect(normalizeImportPhone("20999990001,00")).toBe("2099999000100");
    // O que não chega a ser um número, ou passa de um, também aparece como veio.
    for (const cell of [
      "99999-1008",
      "0055 (21) 99999-0001",
      "(20) 3333-4444 / 4445",
      "(20) 3333-4444 / 333-4445",
    ]) {
      expect(normalizeImportPhone(cell)).toBe(cell);
      expect(messages({ phone: cell }, "import_phone_invalid", "Telefone inválido."), cell).toEqual(
        ["Telefone inválido."],
      );
    }
  });

  it("a prévia mostra o que veio, e o número com +55 como fica na ficha", () => {
    expect(
      importRowDetails(row({ guardian_phone: "(21) 3333-4444 ramal 2" })).guardianContact,
    ).toBe("(21) 3333-4444 ramal 2");
    expect(importRowDetails({ phone: "5521999990001" }).phone).toBe("+55 (21) 99999-0001");
  });
});

describe("datas da faixa e vencimento errados saem com os outros problemas da linha", () => {
  const today = "2026-12-22";
  const messages = (extra: ImportRow) =>
    importRowMessages(
      { full_name: "Ana Souza", birth_date: "1995-03-15", phone: "123", ...extra },
      { outcome: "error", errorKey: "import_phone_invalid", errorMessage: "Telefone inválido." },
      today,
    );
  const dates = expect.stringContaining("Data da faixa inválida");
  const dueDay = "Vencimento inválido. Use um dia de 1 a 31.";

  it.each<[string, ImportRow]>([
    ["no futuro", { belt_since: "2026-12-23" }],
    ["antes do nascimento", { degree_since: "1995-03-14" }],
    ["grau antes da faixa", { belt_since: "2025-05-02", degree_since: "2025-05-01" }],
    ["o que não é data", { belt_since: "2024" }],
  ])("data da faixa: %s", (_label, extra) => {
    expect(messages(extra)).toEqual(["Telefone inválido.", dates]);
  });

  it("datas certas, inclusive no mesmo dia, não são problema", () => {
    expect(messages({ belt_since: "2025-05-01", degree_since: "2025-05-01" })).toEqual([
      "Telefone inválido.",
    ]);
  });

  it("o vencimento só é conferido na linha com plano", () => {
    for (const due_day of [0, 32, "à vista"]) {
      expect(messages({ due_day, plan_id: "p" })).toEqual(["Telefone inválido.", dueDay]);
      expect(messages({ due_day })).toEqual(["Telefone inválido."]);
    }
    expect(messages({ due_day: 31, plan_id: "p" })).toEqual(["Telefone inválido."]);
  });

  it("afastado é uma situação que o banco aceita; o que não é situação continua sendo problema", () => {
    expect(messages({ status: "on_leave" })).toEqual(["Telefone inválido."]);
    expect(messages({ status: "Cancelado" })).toEqual([
      "Telefone inválido.",
      expect.stringContaining("Situação desconhecida."),
    ]);
  });
});
