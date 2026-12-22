import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/import/csv";
import {
  autoMapColumns,
  duplicatedColumns,
  IMPORT_FIELDS,
  type ImportFieldKey,
  importRowDetails,
  importRowProblems,
  missingRequiredFields,
  normalizeLabel,
  PARENT_COLUMN_NAMES,
  prepareImportRows,
} from "@/lib/import/students";

// Revisão antes do piloto (C6): os nomes de coluna que as planilhas das academias usam ("Nasc.",
// "Cel. responsável", "Tel. mãe") ligam sozinhos ao campo certo, um nome nunca serve a dois campos, e o
// responsável de uma criança nunca é a mistura de duas pessoas.

/** Os campos ligados e o nome da coluna de cada um. */
function linked(headers: string[]): Partial<Record<ImportFieldKey, string>> {
  return Object.fromEntries(
    Object.entries(autoMapColumns(headers)).flatMap(([key, index]) =>
      index === null ? [] : [[key, headers[index]]],
    ),
  );
}

describe("nomes de coluna reconhecidos", () => {
  it.each<[ImportFieldKey, string[]]>([
    [
      "birth_date",
      [
        "Nasc.",
        "Dt. nasc.",
        "Data nasc.",
        "Data de nasc.",
        "DT NASCIMENTO",
        "Data do nascimento",
        "Nascimento do aluno",
        "Data de nascimento do aluno",
      ],
    ],
    [
      "guardian_phone",
      [
        "Cel. responsável",
        "Celular do responsável",
        "Fone do responsável",
        "Fone responsável",
        "Tel. do responsável",
        "WhatsApp do responsável",
        "Telefone / WhatsApp do responsável",
        "Cel. resp.",
        "Tel. mãe",
        "Tel. da mãe",
        "Celular da mãe",
        "WHATSAPP MÃE",
        "Tel. pai",
        "Celular do pai",
      ],
    ],
    [
      "guardian_email",
      ["E-mail responsável", "Email do responsável", "E-mail da mãe", "E-mail do pai"],
    ],
    [
      "guardian_full_name",
      ["Responsável", "Nome do responsável", "Nome completo do responsável", "Responsável legal"],
    ],
    ["phone", ["Cel.", "Celular do aluno", "Tel. aluno", "Celular/WhatsApp", "Fone"]],
    ["email", ["Email", "E-mail do aluno"]],
    [
      "enrolled_on",
      [
        "Matrícula",
        "Data da matrícula",
        "Dt. matrícula",
        "Início",
        "Data de início",
        "Data de entrada",
        "Data de ingresso",
        "Aluno desde",
      ],
    ],
    // Sprint 10d: turma, plano, vencimento e as datas da faixa.
    [
      "class_name",
      ["Turma", "Turmas", "Nome da turma", "Turma do aluno", "Turma/Horário", "Horário"],
    ],
    [
      "plan_name",
      [
        "Plano",
        "Nome do plano",
        "Mensalidade",
        "Mensalidade (R$)",
        "Valor",
        "Valor R$",
        "Valor da mensalidade",
      ],
    ],
    [
      "due_day",
      ["Vencimento", "Venc.", "Dia de vencimento", "Data de vencimento", "Dia do pagamento"],
    ],
    ["belt_since", ["Na faixa desde", "Faixa desde", "Data da faixa", "Dt. faixa"]],
    ["degree_since", ["Último grau em", "Data do último grau", "Grau desde"]],
  ])("%s, mesmo quando é a única coluna", (field, headers) => {
    for (const header of headers) expect(linked([header]), header).toEqual({ [field]: header });
  });

  it("uma planilha comum liga inteira, sem a etapa de ligar colunas", () => {
    const headers = ["Aluno", "Dt. nasc.", "Cel.", "Mãe", "Celular da mãe", "Faixa", "Início"];
    expect(linked(headers)).toEqual({
      full_name: "Aluno",
      birth_date: "Dt. nasc.",
      phone: "Cel.",
      guardian_full_name: "Mãe",
      guardian_phone: "Celular da mãe",
      belt: "Faixa",
      enrolled_on: "Início",
    });
    expect(missingRequiredFields(autoMapColumns(headers))).toEqual([]);
  });

  it("o horário e a mensalidade só valem sem a turma e o plano ao lado", () => {
    expect(linked(["Aluno", "Horário", "Turma", "Valor", "Plano"])).toEqual({
      full_name: "Aluno",
      class_name: "Turma",
      plan_name: "Plano",
    });
    expect(linked(["Aluno", "Horário", "Mensalidade"])).toEqual({
      full_name: "Aluno",
      class_name: "Horário",
      plan_name: "Mensalidade",
    });
  });

  it("vale o nome inteiro, nunca um pedaço dele", () => {
    for (const header of [
      "Nascido em",
      "Data de nascimento do responsável",
      "Data de nascimento da mãe",
      "Telefone de emergência",
      "Responsável financeiro",
      // Pode ser o número do grau: a pessoa liga se for a data.
      "Último grau",
      "Forma de pagamento",
      "Observação",
      "",
    ])
      expect(linked([header]), header).toEqual({});
  });
});

describe("um nome, um campo só", () => {
  const names: [ImportFieldKey, string][] = [
    ...IMPORT_FIELDS.flatMap((field) =>
      [normalizeLabel(field.label), ...field.aliases, ...(field.lastResort ?? [])].map(
        (name): [ImportFieldKey, string] => [field.key, name],
      ),
    ),
    ...PARENT_COLUMN_NAMES.flatMap((columns) =>
      (Object.entries(columns) as [ImportFieldKey, string[]][]).flatMap(([key, list]) =>
        list.map((name): [ImportFieldKey, string] => [key, name]),
      ),
    ),
  ];

  it("nenhum nome aparece em dois campos", () => {
    const fields = new Map<string, Set<ImportFieldKey>>();
    for (const [key, name] of names) fields.set(name, (fields.get(name) ?? new Set()).add(key));
    expect([...fields].filter(([, keys]) => keys.size > 1)).toEqual([]);
  });

  it("a coluna da mãe nunca é a do pai", () => {
    const [mother, father] = PARENT_COLUMN_NAMES.map((columns) => Object.values(columns).flat());
    expect(mother!.filter((name) => father!.includes(name))).toEqual([]);
  });

  it("os apelidos já estão sem acento, maiúscula e pontuação (senão nunca casariam)", () => {
    expect(names.filter(([, name]) => normalizeLabel(name) !== name || name === "")).toEqual([]);
  });

  it("cada campo liga a uma coluna, e cada coluna a um campo, com todos os nomes na planilha", () => {
    const mapping = autoMapColumns(names.map(([, name]) => name));
    expect(Object.values(mapping).every((index) => index !== null)).toBe(true);
    expect(duplicatedColumns(mapping)).toEqual([]);
  });
});

describe("a coluna Matrícula", () => {
  it("ao lado da Data de matrícula é o número do aluno (o arquivo que o BeltFlow exporta)", () => {
    expect(
      linked(["Matrícula", "Nome completo", "Data de nascimento", "Data de matrícula"]),
    ).toMatchObject({ enrolled_on: "Data de matrícula" });
    expect(linked(["Matrícula", "Aluno", "Início"])).toMatchObject({ enrolled_on: "Início" });
  });

  it("sozinha, continua sendo a data", () => {
    expect(linked(["Aluno", "Matrícula"])).toMatchObject({ enrolled_on: "Matrícula" });
  });
});

describe("as colunas da mãe e do pai", () => {
  const guardian = (headers: string[]) => {
    const { guardian_full_name, guardian_phone, guardian_email } = linked(["Aluno", ...headers]);
    return [guardian_full_name ?? null, guardian_phone ?? null, guardian_email ?? null];
  };

  it.each<[string, string[], (string | null)[]]>([
    ["a mãe com o contato dela", ["Mãe", "Tel. mãe"], ["Mãe", "Tel. mãe", null]],
    ["quem tem contato, o pai", ["Mãe", "Pai", "Tel. pai"], ["Pai", "Tel. pai", null]],
    [
      "a mãe e o pai completos: quem vem primeiro",
      ["Nome do pai", "Cel. pai", "Nome da mãe", "Cel. mãe", "E-mail da mãe"],
      ["Nome do pai", "Cel. pai", null],
    ],
    [
      "as colunas do responsável valem antes",
      ["Mãe", "Tel. mãe", "Responsável", "Tel. do responsável"],
      ["Responsável", "Tel. do responsável", null],
    ],
    [
      "o responsável com o único telefone da planilha",
      ["Responsável", "Tel. mãe"],
      ["Responsável", "Tel. mãe", null],
    ],
    [
      "a mãe com o telefone do responsável",
      ["Mãe", "Tel. do responsável"],
      ["Mãe", "Tel. do responsável", null],
    ],
    [
      "a mãe com o telefone dela e o e-mail do responsável",
      ["Mãe", "Tel. mãe", "E-mail do responsável"],
      ["Mãe", "Tel. mãe", "E-mail do responsável"],
    ],
    ["só o telefone da mãe", ["Tel. mãe"], [null, "Tel. mãe", null]],
    // Não dá para saber de quem é: fica sem ligar, e a pessoa escolhe.
    ["o nome da mãe com o telefone do pai", ["Mãe", "Tel. pai"], [null, null, null]],
    ["dois telefones sem nome", ["Tel. mãe", "Tel. pai"], [null, null, null]],
    [
      "o responsável com dois telefones",
      ["Responsável", "Tel. mãe", "Tel. pai"],
      ["Responsável", null, null],
    ],
    [
      "a mãe e o pai com um telefone do responsável",
      ["Mãe", "Pai", "Tel. do responsável"],
      [null, "Tel. do responsável", null],
    ],
    [
      "a mãe completa, o pai e um e-mail do responsável",
      ["Mãe", "Tel. mãe", "Pai", "E-mail do responsável"],
      ["Mãe", "Tel. mãe", null],
    ],
    // Nome sem contato: o banco recusaria a linha. Sem responsável, o menor entra inativo.
    ["os nomes sem nenhum contato", ["Mãe", "Pai"], [null, null, null]],
  ])("%s", (_label, headers, expected) => {
    expect(guardian(headers)).toEqual(expected);
  });

  it("em nenhuma combinação o nome, o contato e o parentesco são de pessoas diferentes", () => {
    const columns = [
      "Responsável",
      "Tel. do responsável",
      "E-mail do responsável",
      "Parentesco",
      "Mãe",
      "Tel. mãe",
      "E-mail da mãe",
      "Pai",
      "Tel. pai",
      "E-mail do pai",
    ];
    const ownerOf = (header: string) =>
      /mãe/i.test(header) ? "mãe" : /pai/i.test(header) ? "pai" : "responsável";
    for (let mask = 0; mask < 2 ** columns.length; mask += 1) {
      const headers = columns.filter((_, i) => mask & (1 << i));
      const label = headers.join(", ");
      const chosen = guardian(headers);
      const people = new Set(chosen.filter((header) => header !== null).map(ownerOf));
      const parents = [...people].filter((owner) => owner !== "responsável");
      const withRelationship = headers.includes("Parentesco");
      // O "Responsável" pode ser a mãe ou o pai, e completa um deles. Com "Parentesco" pode ser uma avó:
      // aí é tudo de uma pessoa só.
      expect(withRelationship ? people.size : parents.length, label).toBeLessThanOrEqual(1);
      expect(duplicatedColumns(autoMapColumns(headers)), label).toEqual([]);
      // O nome da mãe (ou do pai) nunca fica sozinho: a linha inteira daria erro.
      if (chosen[0] !== null && ownerOf(chosen[0]!) !== "responsável")
        expect(chosen[1] ?? chosen[2], label).not.toBeNull();
      // O parentesco só fica de fora quando a pessoa é a mãe ou o pai.
      expect(linked(headers).guardian_relationship ?? null, label).toBe(
        withRelationship && parents.length === 0 ? "Parentesco" : null,
      );
    }
  });
});

describe("a coluna Parentesco", () => {
  /** O responsável que a prévia mostra, os contatos que vão para a ficha dele e o que falta na linha. */
  const child = (headers: string, cells: string) => {
    const table = parseCsv(`Aluno;Nasc.;${headers}\nLia Prova;10/05/2018;${cells}\n`);
    const row = prepareImportRows(table, autoMapColumns(table.headers)).rows[0]!;
    return {
      guardian: importRowDetails(row).guardian,
      contacts: [row.guardian_phone, row.guardian_email].filter(Boolean),
      problems: importRowProblems(row).map((problem) => problem.message),
    };
  };
  const mother = "Ana Prova;(21) 99999-1111";
  const father = "Carlos Prova;(21) 98888-2222";
  const ana = {
    guardian: "Ana Prova (responsável legal)",
    contacts: ["21999991111"],
    problems: [],
  };

  it("fica com quem está em Responsável", () => {
    expect(
      child(
        "Responsável;Parentesco;Tel. do responsável;Mãe;Tel. mãe",
        `Rosa Prova;Avó;(21) 97777-3333;${mother}`,
      ),
    ).toEqual({ guardian: "Rosa Prova (avó ou avô)", contacts: ["21977773333"], problems: [] });
  });

  // Antes, a mãe entrava como pai, ou como avó (e aí a criança ficava inativa).
  it.each<[string, string, string]>([
    ["a mãe no lugar do pai", "Responsável;Parentesco;Mãe;Tel. mãe", `Carlos Prova;Pai;${mother}`],
    ["a mãe no lugar da avó", "Responsável;Parentesco;Mãe;Tel. mãe", `Rosa Prova;Avó;${mother}`],
    [
      "a mãe, com o pai também completo",
      "Responsável;Parentesco;Mãe;Tel. mãe;Pai;Tel. pai",
      `Carlos Prova;Pai;${mother};${father}`,
    ],
    [
      "a mãe, sem o e-mail que pode ser de outra pessoa",
      "E-mail do responsável;Parentesco;Mãe;Tel. mãe",
      `rosa.prova@beltflow.test;Avó;${mother}`,
    ],
    // O parentesco pode ser de alguém que a importação nem lê.
    [
      "a mãe, ao lado do contato de emergência",
      "Mãe;Tel. mãe;Contato de emergência;Parentesco",
      `${mother};Rosa Prova;Avó`,
    ],
  ])("não passa para %s", (_label, headers, cells) => {
    expect(child(headers, cells)).toEqual(ana);
  });

  it("nem para o pai", () => {
    expect(child("Pai;Tel. pai;Mãe;Tel. mãe;Parentesco", `${father};${mother};Mãe`)).toEqual({
      guardian: "Carlos Prova (responsável legal)",
      contacts: ["21988882222"],
      problems: [],
    });
  });

  it("com ela, o telefone da mãe não completa outra pessoa, nem o nome da mãe outro telefone", () => {
    expect(child("Responsável;Parentesco;Tel. mãe", "Carlos Prova;Pai;(21) 99999-1111")).toEqual({
      guardian: "Carlos Prova (pai)",
      contacts: [],
      problems: ["Falta o telefone ou o e-mail do responsável."],
    });
    expect(child("Mãe;Tel. do responsável;Parentesco", "Ana Prova;(21) 97777-3333;Avó")).toEqual({
      guardian: null,
      contacts: ["21977773333"],
      problems: ["Falta o nome do responsável."],
    });
  });
});
