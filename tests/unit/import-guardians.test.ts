import { afterEach, describe, expect, it, vi } from "vitest";

import { parseCsv } from "@/lib/import/csv";
import {
  childEmailCount,
  childHoldsEmail,
  conflictText,
  emailsToReread,
  importEmails,
  type KnownGuardian,
  type KnownStudent,
  moveChildEmails,
  movedEmailNote,
  registeredBefore,
  rowIsMinor,
  rowNotes,
  sharedPlaces,
  sheetEmails,
  studentsOutsideSheet,
  type TeamEmail,
  teamOwner,
} from "@/lib/import/guardians";
import {
  autoMapColumns,
  DUPLICATE_EXISTING,
  DUPLICATE_IN_FILE,
  GUARDIAN_EXISTING,
  GUARDIAN_NOT_LEGAL,
  type ImportOutcome,
  type ImportRow,
  normalizeImportPhone,
  prepareImportRows,
} from "@/lib/import/students";

// Sprint 16, parte B: de quem é a ficha do responsável quando a planilha repete um e-mail. A mesma regra está em
// public.import_students (parte L do teste supabase/tests/database/61_import_classes_plans.sql).

const TODAY = "2027-02-06";
const KID = "2018-05-10";
const EMAIL = "familia@exemplo.test";
/** A linha 1 da planilha é o cabeçalho. */
const lineOf = (rowNumber: number) => rowNumber + 1;

const kid = (
  full_name: string,
  guardian: string,
  phone = "",
  extra: ImportRow = {},
): ImportRow => ({
  full_name,
  birth_date: KID,
  guardian_full_name: guardian,
  guardian_email: EMAIL,
  guardian_phone: phone,
  guardian_relationship: "mother",
  ...extra,
});
const adult = (full_name: string, email = EMAIL, extra: ImportRow = {}): ImportRow => ({
  full_name,
  birth_date: "1990-05-10",
  email,
  ...extra,
});

/** A conta da prévia: sem `outcomes`, o banco cria todos. `moved`: com a caixa do e-mail da criança marcada. */
function check(
  sheet: ImportRow[],
  {
    known = [],
    students = [],
    team = [],
    outcomes = {},
    errorKeys = {},
    moved = false,
  }: {
    known?: KnownGuardian[];
    students?: KnownStudent[];
    team?: TeamEmail[];
    outcomes?: Record<number, ImportOutcome>;
    errorKeys?: Record<number, string>;
    moved?: boolean;
  } = {},
) {
  const child = moved ? moveChildEmails(sheet, TODAY) : null;
  const rows = child?.rows ?? sheet;
  const results = rows.map((_, index) => ({
    rowNumber: index + 1,
    outcome: outcomes[index + 1] ?? ("create" as const),
    errorKey: errorKeys[index + 1] ?? null,
  }));
  const emails = importEmails(rows, results, known, TODAY, { students, team, child });
  type Options = { done?: boolean; personal?: boolean };
  const at = (rowNumber: number, options: Options) =>
    [
      emails,
      rows[rowNumber - 1]!,
      results[rowNumber - 1]!,
      { done: false, lineOf, today: TODAY, ...options },
    ] as const;
  return {
    ...emails,
    rows,
    /** "Carla Prado, 21999990001": quem fica na ficha do aluno da linha. */
    kept: (rowNumber: number) => {
      const guardian = emails.guardians.get(rowNumber);
      return guardian && `${guardian.fullName}, ${guardian.phone ?? "sem telefone"}`;
    },
    texts: emails.conflicts.map(
      (conflict) => `${conflict.email}: ${conflictText(conflict, lineOf)}`,
    ),
    notes: (rowNumber: number, options: Options = {}) => rowNotes(...at(rowNumber, options)),
    /** O que a caixa fez com o e-mail da linha. */
    movedNote: (rowNumber: number, options: Options = {}) =>
      movedEmailNote(...at(rowNumber, options)),
  };
}

const LIA = kid("Lia Prado", "Carla Prado", "21999990001");
const DAVI = kid("Davi Rocha", "Jorge Rocha", "21988880002", { guardian_relationship: "father" });
const CARLA: KnownGuardian = { email: EMAIL, fullName: "Carla Prado", phone: "5521999990001" };

describe("quem fica com o e-mail", () => {
  it("o da primeira linha: o nome e o telefone do segundo não entram", () => {
    const { kept, texts, notes } = check([LIA, DAVI]);
    expect(kept(1)).toBe("Carla Prado, 21999990001");
    expect(kept(2)).toBe("Carla Prado, 21999990001");
    expect(texts).toEqual([
      "familia@exemplo.test: fica Carla Prado (linha 2), e não entra Jorge Rocha (linha 3).",
    ]);
    expect(notes(1)).toEqual([]);
    expect(notes(2)).toEqual([
      "Jorge Rocha, (21) 98888-0002, não entra: este e-mail é de Carla Prado, na linha 2. O parentesco que fica, pai, é o de Jorge Rocha: confira o de Carla Prado.",
    ]);
  });

  it("a ficha que a academia já tem ganha da planilha, também quando o parentesco é avó ou outro", () => {
    const rows = [
      LIA,
      { ...DAVI, guardian_relationship: "grandparent" },
      kid("Nina Rocha", "Jorge Rocha", "", { guardian_relationship: "other" }),
    ];
    const known = [{ ...CARLA, fullName: "Carla Prado Lima" }];
    const { kept, texts, notes } = check(rows, {
      known,
      outcomes: { 2: "create_inactive_minor", 3: "create_inactive_minor" },
    });
    for (const line of [1, 2, 3]) expect(kept(line)).toBe("Carla Prado Lima, 5521999990001");
    expect(texts).toEqual([
      "familia@exemplo.test: fica Carla Prado Lima (já tem ficha na academia), e não entram Carla Prado (linha 2) e Jorge Rocha (linhas 3 e 4).",
    ]);
    expect(notes(3)).toEqual([
      "Jorge Rocha não entra: este e-mail é de Carla Prado Lima, que já tem ficha na academia. O parentesco que fica, outro, é o de Jorge Rocha: confira o de Carla Prado Lima.",
    ]);
  });

  it.each<[string, ImportOutcome]>([
    ["com erro", "error"],
    ["repetida na planilha ou de quem já está cadastrado", "duplicate"],
    ["de quem só é completado", "completed"],
  ])("a linha %s não conta, nem como a primeira", (_, outcome) => {
    const rows = [kid("Zeca", "Ninguém", "21977770003"), LIA, DAVI];
    const { kept, texts } = check(rows, { outcomes: { 1: outcome } });
    expect(kept(1)).toBeUndefined();
    expect(kept(3)).toBe("Carla Prado, 21999990001");
    expect(texts).toEqual([
      "familia@exemplo.test: fica Carla Prado (linha 3), e não entra Jorge Rocha (linha 4).",
    ]);
  });

  it("o responsável de um adulto não conta: o banco o ignora", () => {
    const { kept, texts } = check([
      kid("Rui", "Ninguém", "21977770003", { birth_date: "1990-05-10" }),
      LIA,
      DAVI,
    ]);
    expect(kept(3)).toBe("Carla Prado, 21999990001");
    expect(texts[0]).toContain("fica Carla Prado (linha 3), e não entra Jorge Rocha (linha 4)");
  });

  it("o nascimento que daqui não se lê não faz da criança um adulto: o banco a criou", () => {
    const rows = [{ ...LIA, birth_date: `${KID}\u200b` }, DAVI];
    const { kept, texts } = check(rows);
    expect(kept(1)).toBe("Carla Prado, 21999990001");
    expect(kept(2)).toBe("Carla Prado, 21999990001");
    expect(texts).toHaveLength(1);
    const results = [{ rowNumber: 1, outcome: "create" as const }];
    expect([...sheetEmails(rows, results, TODAY).guardians]).toEqual([EMAIL]);
  });

  it("o menor que entra inativo também cria a ficha do responsável", () => {
    const avo = kid("Neto", "Avó Rosa", "", { guardian_relationship: "grandparent" });
    const { texts } = check([avo, DAVI], { outcomes: { 1: "create_inactive_minor" } });
    expect(texts[0]).toContain("fica Avó Rosa (linha 2)");
  });

  it("o e-mail é comparado como no banco: sem maiúscula, espaço nem caractere invisível", () => {
    const { texts } = check([LIA, { ...DAVI, guardian_email: " FAMILIA\u200b@Exemplo.test " }]);
    expect(texts).toHaveLength(1);
    expect(check([LIA, { ...DAVI, guardian_email: "outra@exemplo.test" }]).texts).toEqual([]);
  });

  it("sem e-mail são duas fichas, e nada se perde", () => {
    const { kept, texts, notes } = check([LIA, { ...DAVI, guardian_email: "" }]);
    expect(kept(2)).toBe("Jorge Rocha, 21988880002");
    expect(texts).toEqual([]);
    expect(notes(2)).toEqual([]);
  });

  it("sem e-mail, irmãos com o mesmo nome e telefone ficam com a grafia da primeira linha", () => {
    const { kept, texts } = check([
      kid("Um", "José Silva", "21999990001", { guardian_email: "" }),
      kid("Dois", "JOSE  SILVA", "21999990001", { guardian_email: "" }),
      kid("Três", "JOSE  SILVA", "21988880002", { guardian_email: "" }),
    ]);
    expect(kept(2)).toBe("José Silva, 21999990001");
    expect(kept(3)).toBe("JOSE  SILVA, 21988880002");
    expect(texts).toEqual([]);
  });
});

describe("a mesma pessoa escrita de outro jeito", () => {
  it("acento, maiúscula e espaço não contam; nome do meio conta", () => {
    expect(check([kid("A", "Maria Souza"), kid("B", "MARÍA  SOUZA")]).conflicts).toEqual([]);
    expect(check([kid("A", "Maria Souza"), kid("B", "Maria de Souza")]).texts).toEqual([
      "familia@exemplo.test: fica Maria Souza (linha 2), e não entra Maria de Souza (linha 3).",
    ]);
  });

  it("outro telefone: a linha diz qual não entra, e o aviso do alto não aparece", () => {
    const { conflicts, notes, kept } = check([LIA, kid("Theo", "carla prado", "21988880002")]);
    expect(conflicts).toEqual([]);
    expect(kept(2)).toBe("Carla Prado, 21999990001");
    expect(notes(2)).toEqual(["O telefone (21) 98888-0002 não entra: vale o da linha 2."]);
  });

  it("a primeira linha sem telefone não ganha o da segunda", () => {
    expect(
      check([kid("Lia", "Carla Prado"), kid("Theo", "Carla Prado", "21988880002")]).notes(2),
    ).toEqual([
      "O telefone (21) 98888-0002 não entra: Carla Prado fica como está na linha 2, sem telefone.",
    ]);
  });

  it("nem a ficha que a academia já tem", () => {
    const { notes } = check([kid("Lia", "Carla Prado", "21988880002")], {
      known: [{ ...CARLA, phone: null }],
    });
    expect(notes(1)).toEqual([
      "O telefone (21) 98888-0002 não entra: a ficha de Carla Prado fica como está.",
    ]);
  });

  it("o mesmo número com e sem o +55 não é outro telefone", () => {
    expect(check([kid("Lia", "Carla Prado", "21999990001")], { known: [CARLA] }).notes(1)).toEqual(
      [],
    );
    expect(
      check([
        kid("Lia", "Carla Prado", "2133334444"),
        kid("Theo", "Carla Prado", "552133334444"),
      ]).notes(2),
    ).toEqual([]);
    // Dois números de fora do Brasil: nenhum tem link de discar, e continuam sendo dois.
    expect(
      check([
        kid("Lia", "Carla Prado", "351912345678"),
        kid("Theo", "Carla Prado", "351912345679"),
      ]).notes(2),
    ).toHaveLength(1);
  });

  it("outro nome com o mesmo telefone: só o nome não entra", () => {
    expect(check([LIA, kid("Davi", "Jorge Rocha", "5521999990001")]).notes(2)).toEqual([
      "Jorge Rocha não entra: este e-mail é de Carla Prado, na linha 2. O parentesco que fica, mãe, é o de Jorge Rocha: confira o de Carla Prado.",
    ]);
  });
});

describe("de quem é o parentesco que fica", () => {
  it("sem parentesco na planilha, não há o que conferir", () => {
    const rows = [LIA, kid("Davi", "Jorge Rocha", "", { guardian_relationship: "" })];
    expect(check(rows).notes(2)).toEqual([
      "Jorge Rocha não entra: este e-mail é de Carla Prado, na linha 2.",
    ]);
  });
});

describe("muita gente com o mesmo e-mail", () => {
  it("40 crianças: um item, com três nomes e quantos faltam", () => {
    const rows = Array.from({ length: 40 }, (_, i) => kid(`Aluno ${i}`, `Pessoa ${i + 1}`));
    expect(check(rows).texts).toEqual([
      "familia@exemplo.test: fica Pessoa 1 (linha 2), e não entram Pessoa 2 (linha 3), Pessoa 3 (linha 4), Pessoa 4 (linha 5) e mais 36.",
    ]);
  });

  it("o mesmo nome em várias linhas é um só, com as linhas", () => {
    const jorge = (n: number) => kid(`Filho ${n}`, n % 2 ? "Jorge Rocha" : "JORGE ROCHA");
    expect(check([LIA, jorge(1), jorge(2)]).texts[0]).toContain(
      "e não entra Jorge Rocha (linhas 3 e 4).",
    );
    expect(check([LIA, ...[1, 2, 3, 4, 5].map(jorge)]).texts[0]).toContain(
      "Jorge Rocha (linhas 3, 4, 5 e outras 2).",
    );
  });

  it("um item por e-mail, na ordem da planilha", () => {
    const other = { guardian_email: "outra@exemplo.test" };
    const { conflicts } = check([
      kid("A", "Ana", "", other),
      LIA,
      DAVI,
      kid("B", "Bia", "", other),
    ]);
    expect(conflicts.map(({ email, keptName }) => [email, keptName])).toEqual([
      [EMAIL, "Carla Prado"],
      ["outra@exemplo.test", "Ana"],
    ]);
  });
});

describe("alunos adultos com o mesmo e-mail", () => {
  it("contam os adultos que entram; a linha com erro e a repetida na planilha, não", () => {
    const rows = [
      adult("Ana"),
      adult("Bia", " FAMILIA@exemplo.test"),
      adult("Caio"),
      adult("Duda", "duda@exemplo.test"),
    ];
    expect(check(rows).shared).toEqual([{ email: EMAIL, rowNumbers: [1, 2, 3], registered: [] }]);
    expect(
      check(rows, {
        outcomes: { 1: "error", 3: "duplicate" },
        errorKeys: { 3: DUPLICATE_IN_FILE },
      }).shared,
    ).toEqual([]);
    // O e-mail do próprio menor não é o do portal dele: quem entra é o responsável.
    expect(check([adult("Ana"), { ...LIA, email: EMAIL }]).shared).toEqual([]);
  });

  it("três alunos primeiro e a planilha inteira depois: quem já entrou também conta", () => {
    const rows = [adult("Ana"), adult("Bia"), adult("ANA "), adult("Caio"), adult("Duda")];
    // A Ana, já cadastrada, está em duas linhas; a Bia só ganha o que falta na ficha.
    const answers = {
      outcomes: { 1: "duplicate", 2: "completed", 3: "duplicate" },
      errorKeys: { 1: DUPLICATE_EXISTING, 3: DUPLICATE_EXISTING },
    } as const;
    const { shared, notes } = check(rows, answers);
    expect(shared).toEqual([{ email: EMAIL, rowNumbers: [1, 2, 4, 5], registered: [] }]);
    expect(notes(4)).toEqual(["Este e-mail também está nas linhas 2, 3 e 6."]);
    // A ficha de quem já está cadastrado não muda: o aviso fica em quem entra.
    for (const line of [1, 2, 3]) expect(notes(line)).toEqual([]);
    // E ninguém entrando, não há o que corrigir.
    expect(check(rows.slice(0, 3), answers).shared).toEqual([]);
  });

  it("a linha diz onde mais o e-mail está", () => {
    const rows = Array.from({ length: 6 }, (_, i) => adult(`Aluno ${i}`));
    expect(check(rows.slice(0, 2)).notes(1)).toEqual(["Este e-mail também está na linha 3."]);
    expect(check(rows).notes(3)).toEqual([
      "Este e-mail também está nas linhas 2, 3, 5 e outras 2.",
    ]);
    // Uma a mais cabe: nada de "e outra".
    expect(check(rows.slice(0, 5)).notes(1)).toEqual([
      "Este e-mail também está nas linhas 3, 4, 5 e 6.",
    ]);
  });

  it("o pai que treina, com o mesmo e-mail no filho, está certo assim: nenhum aviso", () => {
    const { conflicts, shared, notes } = check([
      adult("Jorge Rocha"),
      { ...DAVI, guardian_phone: "" },
    ]);
    expect([conflicts, shared, notes(1), notes(2)]).toEqual([[], [], [], []]);
  });
});

describe("18 anos ou mais com responsável na planilha", () => {
  const NOTE = "Tem 18 anos ou mais: o responsável da planilha não entra.";
  const grown = (extra: ImportRow) => adult("Rui", "", extra);

  it("basta um dado dele; o parentesco sozinho não é ninguém", () => {
    for (const extra of [
      { guardian_full_name: "Rosa" },
      { guardian_email: EMAIL },
      { guardian_phone: "21999990001" },
    ])
      expect(check([grown(extra)]).notes(1)).toEqual([NOTE]);
    expect(check([grown({ guardian_relationship: "mother" })]).notes(1)).toEqual([]);
    expect(check([LIA]).notes(1)).toEqual([]);
  });

  it.each(["-", "x", "XXX", "não tem", "N/A", "Nenhum", "não se aplica", "Sem responsável", "?"])(
    "%j preenche a célula, e não é ninguém",
    (nobody) => {
      const table = parseCsv(
        `Aluno;Nasc.;Responsável;Parentesco;Telefone do responsável;E-mail do responsável\nRui;10/05/1990;${Array(4).fill(nobody).join(";")}`,
      );
      const { rows } = prepareImportRows(table, autoMapColumns(table.headers));
      expect(check(rows).notes(1)).toEqual([]);
    },
  );

  it("nome curto, ou parecido com um desses, ainda é de alguém", () => {
    for (const name of ["Jô", "Xavier", "Nenê", "Ele mesmo e a mãe", "Propriano"])
      expect(check([grown({ guardian_full_name: name })]).notes(1), name).toEqual([NOTE]);
  });

  // Conferência (com-aviso-conta-o-proprio-aluno): 30 adultos assim escondiam o telefone errado de um.
  it("o próprio aluno, sem contato ou com o dele: nada se perde, e nada a dizer", () => {
    const own = { guardian_full_name: "RUI", phone: "20999990001", email: "rui@exemplo.test" };
    for (const extra of [
      {},
      ...["O próprio", "a própria", "PRÓPRIO.", "Ele mesmo", "ela mesma"].map((name) => ({
        guardian_full_name: name,
      })),
      { guardian_phone: "5520999990001" },
      { guardian_email: "RUI@exemplo.test" },
      { guardian_phone: "20999990001", guardian_email: "rui@exemplo.test" },
    ])
      expect(check([grown({ ...own, ...extra })]).notes(1), JSON.stringify(extra)).toEqual([]);
    // O contato que a ficha dele não tem se perde com o responsável.
    for (const extra of [
      { guardian_phone: "20988880002" },
      { guardian_email: "outro@exemplo.test" },
      { guardian_phone: "20999990001", phone: "" },
      { guardian_email: "rui@exemplo.test", email: "" },
      { guardian_full_name: "Rui Filho" },
    ])
      expect(check([grown({ ...own, ...extra })]).notes(1), JSON.stringify(extra)).toEqual([NOTE]);
  });

  it("sai junto com o erro da linha, e não na de quem já está cadastrado", () => {
    const rows = [grown({ guardian_full_name: "Rosa" })];
    expect(check(rows, { outcomes: { 1: "error" } }).notes(1)).toEqual([NOTE]);
    for (const outcome of ["duplicate", "completed"] as const)
      expect(check(rows, { outcomes: { 1: outcome } }).notes(1)).toEqual([]);
  });
});

describe("telefone com dígito a mais, que o banco aceita", () => {
  it.each([
    ["(20) 3333-4444 (2)", "(20) 33334-4442"],
    ["(20) 3333-4444 / 2", "(20) 33334-4442"],
    ["(20) 3333-4444/45", "203333444445"],
    ["(20) 3333-4444 18h", "203333444418"],
    ["(20) 99999-0001 2º contato", "209999900012"],
    ["20999990001,00", "2099999000100"],
    ["Tel. 1: (20) 99999-0001", "120999990001"],
    ["(20) 89999-0001", "(20) 89999-0001"],
    ["+55 (20) 3333-4444 (2)", "(20) 33334-4442"],
    ["351 912 345 678", "351912345678"],
  ])("%s: a linha mostra o número que vai para a ficha", (cell, shown) => {
    const phone = normalizeImportPhone(cell);
    const { notes } = check([kid("Lia", "Carla Prado", phone), adult("Rui", "", { phone })]);
    expect(notes(1)).toEqual([
      `O telefone do responsável, ${shown}, parece ter dígito a mais ou trocado. Confira.`,
    ]);
    expect(notes(2)).toEqual([
      `O telefone do aluno, ${shown}, parece ter dígito a mais ou trocado. Confira.`,
    ]);
    // Nos arquivos baixados, sem o número.
    expect(notes(1, { personal: false })).toEqual([
      "O telefone do responsável parece ter dígito a mais ou trocado. Confira.",
    ]);
    expect(notes(2, { personal: false, done: true })).toEqual([
      "O telefone do aluno parece ter dígito a mais ou trocado. Confira.",
    ]);
  });

  it("o número daqui inteiro, com e sem o +55, e o de outro país com o +: nada", () => {
    for (const cell of [
      "(20) 99999-0001",
      "(20) 3333-4444",
      "020 99999-0001",
      "+55 (20) 99999-0001",
      "55 20 3333-4444",
      "(55) 99999-0001",
      "+351 912 345 678",
      "+1 212 555 0100",
    ]) {
      const phone = normalizeImportPhone(cell);
      const { notes } = check([kid("Lia", "Carla Prado", phone), adult("Rui", "", { phone })]);
      expect([notes(1), notes(2)], cell).toEqual([[], []]);
    }
  });

  it("só o que a linha grava, ou gravaria sem o erro dela", () => {
    const odd = "20333344442";
    // Quem fica é o da linha 2 ou o da ficha: o telefone errado desta linha não vai para lugar nenhum.
    const lost = check([LIA, kid("Theo", "Carla Prado", odd)]).notes(2);
    expect(lost).toEqual(["O telefone (20) 33334-4442 não entra: vale o da linha 2."]);
    expect(check([kid("Theo", "Carla Prado", odd)], { known: [CARLA] }).notes(1)).toHaveLength(1);
    // O responsável do adulto é ignorado.
    expect(
      check([adult("Rui", "", { guardian_full_name: "Rosa", guardian_phone: odd })]).notes(1),
    ).toEqual(["Tem 18 anos ou mais: o responsável da planilha não entra."]);
    const rows = [kid("Lia", "Carla Prado", odd, { phone: odd })];
    expect(check(rows, { outcomes: { 1: "error" } }).notes(1)).toHaveLength(2);
    expect(check(rows, { outcomes: { 1: "create_inactive_minor" } }).notes(1)).toHaveLength(2);
    for (const outcome of ["duplicate", "completed"] as const)
      expect(check(rows, { outcomes: { 1: outcome } }).notes(1)).toEqual([]);
  });

  it("sem e-mail, irmãos com o mesmo número de fora dividem a ficha, com e sem o +", () => {
    const { kept } = check([
      kid("Um", "José Silva", normalizeImportPhone("+351 912 345 678"), { guardian_email: "" }),
      kid("Dois", "JOSE SILVA", normalizeImportPhone("351 912 345 678"), { guardian_email: "" }),
    ]);
    expect(kept(2)).toBe(kept(1));
  });
});

describe("a idade é a do dia da academia", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("18 anos hoje já é adulto; amanhã, ainda não", () => {
    expect(rowIsMinor({ birth_date: "2009-02-06" }, TODAY)).toBe(false);
    expect(rowIsMinor({ birth_date: "2009-02-07" }, TODAY)).toBe(true);
    expect(rowIsMinor({ birth_date: "ontem" }, TODAY)).toBeNull();
    expect(rowIsMinor({}, TODAY)).toBeNull();
  });

  it("sem o dia da academia, vale o de Brasília", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 22h30 do dia 5 em Brasília.
    vi.setSystemTime(new Date("2027-02-06T01:30:00Z"));
    expect(rowIsMinor({ birth_date: "2009-02-06" }, null)).toBe(true);
    vi.setSystemTime(new Date("2027-02-06T03:30:00Z"));
    expect(rowIsMinor({ birth_date: "2009-02-06" }, null)).toBe(false);
  });
});

describe("sheetEmails: de quem a prévia precisa saber se já é de alguém", () => {
  const rows = [
    LIA,
    { ...DAVI, email: "davi@exemplo.test", guardian_email: "FAMILIA@exemplo.test" },
    kid("Erro", "X", "", { guardian_email: "erro@exemplo.test" }),
    kid("Rui", "X", "", {
      email: "RUI@exemplo.test\u200b",
      guardian_email: "ignorado@exemplo.test",
      birth_date: "1990-01-01",
    }),
    kid("Sem", "X", "21999990001", { guardian_email: "" }),
    adult("Já cadastrada", "ja@exemplo.test"),
    adult("Já completada", "completa@exemplo.test"),
  ];
  const outcomes = ["create", "create", "error", "create", "create", "duplicate", "completed"];
  const results = outcomes.map((outcome, i) => ({
    rowNumber: i + 1,
    outcome: outcome as ImportOutcome,
  }));

  it("os dos responsáveis dos menores que entram e os dos adultos que entram, uma vez cada", () => {
    const { guardians, adults } = sheetEmails(rows, results, TODAY);
    expect([...guardians]).toEqual([EMAIL]);
    expect([...adults]).toEqual(["rui@exemplo.test"]);
  });

  it("para a equipe, também o da criança e o da linha com erro; o de quem não muda, não", () => {
    expect([...sheetEmails(rows, results, TODAY).all].sort()).toEqual([
      "davi@exemplo.test",
      "erro@exemplo.test",
      EMAIL,
      "rui@exemplo.test",
    ]);
  });
});

// Uso do app (adulto-ja-cadastrado-fora-da-planilha): quem manda só os alunos novos não via o aviso.
describe("adulto novo com o e-mail de um aluno já cadastrado", () => {
  const BRUNO = { email: EMAIL, fullName: "Bruno Lima" };

  it("conta quem só tem ficha, e a linha diz de quem é", () => {
    const { shared, notes } = check([adult("Vera")], { students: [BRUNO] });
    expect(shared).toEqual([{ email: EMAIL, rowNumbers: [1], registered: ["Bruno Lima"] }]);
    expect(notes(1)).toEqual(["Este e-mail também está na ficha de Bruno Lima."]);
    // No arquivo baixado, sem o nome.
    expect(notes(1, { personal: false })).toEqual([
      "O e-mail do aluno também está na ficha de outro aluno.",
    ]);
    expect(check([adult("Vera", "vera@exemplo.test")], { students: [BRUNO] }).shared).toEqual([]);
  });

  it("junto com as linhas da planilha, e com três nomes quando são muitos", () => {
    const { shared, notes } = check([adult("Vera"), adult("Ana")], { students: [BRUNO] });
    expect(sharedPlaces(shared[0]!, lineOf)).toBe("nas linhas 2 e 3 e na ficha de Bruno Lima");
    expect(notes(1)).toEqual(["Este e-mail também está na linha 3 e na ficha de Bruno Lima."]);
    const many = ["Ana", "Bia", "Caio", "Davi", "Eva"].map((fullName) => ({ ...BRUNO, fullName }));
    const crowd = check([adult("Vera")], { students: many });
    expect(crowd.notes(1)).toEqual([
      "Este e-mail também está na ficha de Ana, Bia, Caio e mais 2.",
    ]);
    expect(crowd.notes(1, { personal: false })).toEqual([
      "O e-mail do aluno também está na ficha de outros 5 alunos.",
    ]);
  });

  it("ninguém entrando com ele, nada a dizer", () => {
    for (const outcome of ["duplicate", "completed", "error"] as const)
      expect(
        check([adult("Vera")], { students: [BRUNO], outcomes: { 1: outcome } }).shared,
      ).toEqual([]);
    // O e-mail da criança não é o de nenhuma conta.
    expect(check([{ ...LIA, email: EMAIL }], { students: [BRUNO] }).shared).toEqual([]);
  });

  describe("studentsOutsideSheet", () => {
    const registered = { ...BRUNO, birthDate: "1987-08-22" };
    const inSheet = (extra: ImportRow = {}) =>
      adult("BRUNO  LIMA", EMAIL, { birth_date: "1987-08-22", ...extra });
    const outside = (
      rows: ImportRow[],
      outcome: ImportOutcome = "duplicate",
      person = registered,
    ) =>
      studentsOutsideSheet(
        [person],
        rows,
        rows.map((_, i) => ({ rowNumber: i + 1, outcome })),
        TODAY,
      );

    it("quem a planilha traz com o mesmo e-mail já conta pela linha dele", () => {
      expect(outside([adult("Vera")])).toEqual([BRUNO]);
      expect(outside([inSheet()])).toEqual([]);
      expect(outside([inSheet()], "completed")).toEqual([]);
    });

    it("na planilha sem o e-mail, com outro, ou numa linha com erro, vale a ficha", () => {
      expect(outside([inSheet({ email: "" })])).toEqual([BRUNO]);
      expect(outside([inSheet({ email: "outro@exemplo.test" })])).toEqual([BRUNO]);
      expect(outside([inSheet()], "error")).toEqual([BRUNO]);
    });

    it("a criança já cadastrada com o e-mail da mãe não conta: ele não é o da conta dela", () => {
      expect(outside([adult("Vera")], "create", { ...registered, birthDate: KID })).toEqual([]);
    });
  });
});

// Uso do app (email-da-academia-em-quem-fica): com o e-mail do mestre, ele não confirma a faixa da criança.
describe("e-mail de alguém da equipe", () => {
  const RAUL: TeamEmail = { email: EMAIL, name: "Raul Fontes", you: false };

  it("avisa mesmo uma vez só, no responsável e no aluno, com o nome", () => {
    const { team, notes } = check([LIA, adult("Rui")], { team: [RAUL] });
    expect(team).toEqual([{ ...RAUL, rowNumbers: [1, 2] }]);
    expect(notes(1)).toEqual([
      "O e-mail do responsável é de Raul Fontes, da equipe. Se for outra pessoa, apague o e-mail na planilha.",
    ]);
    expect(notes(2)).toEqual([
      "O e-mail do aluno é de Raul Fontes, da equipe. Se for outra pessoa, apague o e-mail na planilha.",
    ]);
    expect(notes(2, { done: true })).toEqual([
      "O e-mail do aluno é de Raul Fontes, da equipe. Se for outra pessoa, corrija o e-mail na ficha.",
    ]);
    // No arquivo baixado, sem o nome.
    expect(notes(1, { personal: false })).toEqual([
      "O e-mail do responsável é de alguém da equipe. Se for outra pessoa, apague o e-mail na planilha.",
    ]);
  });

  it("é o da ficha do banco: sem maiúscula nem caractere invisível, e também o da criança", () => {
    const { team } = check(
      [
        { ...LIA, email: " FAMILIA\u200b@Exemplo.test ", guardian_email: "" },
        kid("Theo", "Rosa", "", { guardian_email: "rosa@exemplo.test" }),
      ],
      { team: [RAUL] },
    );
    expect(team).toEqual([{ ...RAUL, rowNumbers: [1] }]);
  });

  it("na linha com erro também; na de quem já está cadastrado, e no responsável de um adulto, não", () => {
    const rows = [LIA, DAVI, adult("Ana"), adult("Rui", "", { guardian_email: EMAIL })];
    const { team, notes } = check(rows, {
      team: [RAUL],
      outcomes: { 1: "error", 2: "duplicate", 3: "completed" },
    });
    expect(team).toEqual([{ ...RAUL, rowNumbers: [1] }]);
    // Ela não entrou: não há ficha para corrigir.
    expect(notes(1, { done: true })[0]).toContain("apague o e-mail na planilha.");
    expect(notes(2)).toEqual([]);
    expect(notes(3)).toEqual([]);
    expect(notes(4)).toEqual(["Tem 18 anos ou mais: o responsável da planilha não entra."]);
    expect(check([adult("Ana", "ana@exemplo.test")], { team: [RAUL] }).team).toEqual([]);
  });

  it("repetido em duas famílias: a linha não diz que ele é de quem fica", () => {
    const { conflicts, notes } = check([LIA, DAVI], { team: [RAUL] });
    expect(conflicts).toHaveLength(1);
    expect(notes(2)).toEqual([
      "Jorge Rocha, (21) 98888-0002, não entra: este e-mail já está com Carla Prado, na linha 2. O parentesco que fica, pai, é o de Jorge Rocha: confira o de Carla Prado.",
      "O e-mail do responsável é de Raul Fontes, da equipe. Se for outra pessoa, apague o e-mail na planilha.",
    ]);
    expect(notes(2, { done: true })[0]).toBe(
      "Jorge Rocha, (21) 98888-0002, não entrou: este e-mail já estava com Carla Prado, na linha 2. O parentesco que ficou, pai, é o de Jorge Rocha: confira o de Carla Prado.",
    );
  });

  it("em vários adultos, um aviso só por linha: o de quem ele é", () => {
    const { shared, team, notes } = check([adult("Ana"), adult("Bia")], {
      team: [RAUL],
      students: [{ email: EMAIL, fullName: "Raul Fontes" }],
    });
    expect(shared).toEqual([]);
    expect(team[0]!.rowNumbers).toEqual([1, 2]);
    expect(notes(1)).toHaveLength(1);
  });

  it("quem importa vê que é ele, e a conta sem nome também tem frase", () => {
    expect(teamOwner({ name: "Raul Fontes", you: true })).toBe("de Raul Fontes (você), da equipe");
    expect(teamOwner({ name: "", you: true })).toBe("seu");
    expect(teamOwner({ name: "", you: false })).toBe("de alguém da equipe");
  });
});

// Uso do app (email-da-mae-na-linha-da-crianca): a mãe chegava à tela de convites "Sem e-mail".
describe("e-mail da mãe na linha da criança", () => {
  const lia = kid("Lia", "Rosa Areiúna", "20999993010", { email: EMAIL, guardian_email: "" });
  const NOTE =
    "O e-mail fica na ficha da criança, e o responsável não poderá ser convidado para o portal.";

  it("a linha diz que o e-mail fica com a criança, que o responsável não poderá ser convidado e o que fazer", () => {
    const { notes } = check([lia]);
    expect(notes(1)).toEqual([`${NOTE} Se é dele, marque a caixa no alto.`]);
    // O arquivo não tem a caixa.
    expect(notes(1, { personal: false })).toEqual([NOTE]);
    for (const personal of [true, false])
      expect(notes(1, { done: true, personal })).toEqual([
        "O e-mail ficou na ficha da criança. Para convidar o responsável para o portal, preencha o e-mail na ficha dele.",
      ]);
  });

  it("a linha com erro avisa na prévia; no resultado, ela não gravou e-mail nenhum", () => {
    const { notes } = check([lia], { outcomes: { 1: "error" } });
    expect(notes(1)[0]).toContain(NOTE);
    expect(notes(1, { done: true })).toEqual([]);
  });

  it("no responsável, sai da criança, e a mesma mãe de três filhos é uma ficha só", () => {
    const { rows, guardians, conflicts, notes } = check(
      [lia, { ...lia, full_name: "Téo" }, { ...lia, full_name: "Ian" }],
      { moved: true },
    );
    expect(rows[0]).not.toHaveProperty("email");
    expect(rows[0]).toMatchObject({ guardian_full_name: "Rosa Areiúna", guardian_email: EMAIL });
    expect(guardians.get(3)).toMatchObject({ email: EMAIL, from: 1, lostName: null });
    expect(conflicts).toEqual([]);
    expect(notes(1)).toEqual([]);
  });

  it("depois da escolha, os avisos de e-mail repetido valem para o resultado", () => {
    const rows = [lia, { ...lia, full_name: "Caio", guardian_full_name: "Joana Reis" }];
    expect(check(rows).conflicts).toEqual([]);
    const { texts, movedNote } = check(rows, { moved: true });
    expect(texts).toEqual([
      "familia@exemplo.test: fica Rosa Areiúna (linha 2), e não entra Joana Reis (linha 3).",
    ]);
    // O e-mail foi para a ficha de quem fica com ele.
    expect(movedNote(2)?.text).toBe("O e-mail saiu da ficha de Caio e foi para Rosa Areiúna.");
  });

  it.each<[string, ImportRow]>([
    ["o responsável já tem e-mail", { guardian_email: "rosa@exemplo.test" }],
    ["a criança está sem e-mail", { email: "" }],
    ["não há responsável", { guardian_full_name: "" }],
    ["é um adulto", { birth_date: "1990-05-10" }],
    ["o nascimento não se lê", { birth_date: "ontem" }],
  ])("não muda a linha quando %s", (_, extra) => {
    const row = { ...lia, ...extra };
    expect(childHoldsEmail(row, TODAY)).toBe(false);
    const { rows, notes, movedNote } = check([row], { moved: true });
    expect(rows[0]).toBe(row);
    expect(movedNote(1)).toBeNull();
    expect(notes(1).join(" ")).not.toContain("na ficha da criança");
  });

  // Conferência (caixa-divide-a-mae-em-duas-fichas): com o e-mail só na linha de um irmão, nasciam duas mães.
  describe("vale para todas as linhas do mesmo responsável", () => {
    const sibling = (full_name: string, extra: ImportRow = {}): ImportRow => ({
      ...lia,
      full_name,
      email: "",
      ...extra,
    });
    const guardianEmails = (rows: ImportRow[]) =>
      check(rows, { moved: true }).rows.map((row) => row.guardian_email || null);

    it("o irmão sem e-mail, com o mesmo nome e telefone, ganha o dela: uma ficha só", () => {
      const { rows, guardians, movedNote } = check(
        [sibling("Caio"), lia, sibling("Ian", { guardian_full_name: "ROSA  AREIUNA" })],
        { moved: true },
      );
      expect(rows.map((row) => row.guardian_email)).toEqual([EMAIL, EMAIL, EMAIL]);
      expect([1, 2, 3].map((line) => guardians.get(line)?.from)).toEqual([1, 1, 1]);
      // Só a Lia tinha e-mail: das outras fichas não saiu nada.
      expect([1, 2, 3].map((line) => movedNote(line)?.text ?? null)).toEqual([
        null,
        "O e-mail saiu da ficha de Lia e foi para Rosa Areiúna.",
        null,
      ]);
    });

    it.each<[string, ImportRow]>([
      ["outro telefone", { guardian_phone: "20988880002" }],
      ["outro nome", { guardian_full_name: "Rosa Lima" }],
      // O nome sozinho não junta ninguém no banco: duas Rosas podem ser duas mães.
      ["sem telefone", { guardian_phone: "" }],
      ["18 anos ou mais", { birth_date: "1990-05-10" }],
    ])("com %s, não", (_, extra) => {
      expect(guardianEmails([lia, sibling("Caio", extra)])).toEqual([EMAIL, null]);
    });

    it("sem telefone nas duas, cada criança leva o e-mail da linha dela, como duas pessoas", () => {
      const alone = { ...lia, guardian_phone: "" };
      expect(
        guardianEmails([alone, { ...alone, full_name: "Caio", email: "outra@exemplo.test" }]),
      ).toEqual([EMAIL, "outra@exemplo.test"]);
    });

    it("o e-mail que o banco recusa não estraga a linha do irmão", () => {
      expect(guardianEmails([{ ...lia, email: "errado@" }, sibling("Caio")])).toEqual([
        "errado@",
        null,
      ]);
      // E não conta como um segundo e-mail dela.
      expect(guardianEmails([lia, { ...lia, email: "errado@" }, sibling("Caio")])).toEqual([
        EMAIL,
        "errado@",
        EMAIL,
      ]);
    });

    it("desmarcada, ou sem nenhuma criança com e-mail, a planilha fica como veio", () => {
      const own = sibling("Caio", { guardian_email: "rosa@exemplo.test" });
      expect(guardianEmails([own, sibling("Ian")])).toEqual(["rosa@exemplo.test", null]);
      expect(check([lia, sibling("Caio")]).rows[1]).toEqual(sibling("Caio"));
    });

    it("dois e-mails para a mesma pessoa: nenhum muda de lugar, e todas as linhas dela dizem", () => {
      const sheet = [
        { ...lia, email: "lia@exemplo.test" },
        { ...lia, full_name: "Téo", email: "teo@exemplo.test" },
        sibling("Ian"),
        kid("Bia", "Vera Prado", "20999993011", { email: EMAIL, guardian_email: "" }),
      ];
      const { rows, guardians, notes, movedNote } = check(sheet, { moved: true });
      expect(rows.slice(0, 3)).toEqual(sheet.slice(0, 3));
      expect(guardians.get(3)).toMatchObject({ from: 1, email: null });
      const two =
        "A coluna do aluno tem dois e-mails para Rosa Areiúna: confira de quem é cada um.";
      for (const line of [1, 2, 3]) {
        expect(notes(line)).toEqual([two]);
        expect(movedNote(line)).toBeNull();
      }
      expect(movedNote(4)).not.toBeNull();
      expect(notes(4)).toEqual([]);
      // Depois de gravar, o e-mail continua na criança, e o conserto é na ficha.
      expect(notes(1, { done: true })).toEqual([
        two,
        "O e-mail ficou na ficha da criança. Para convidar o responsável para o portal, preencha o e-mail na ficha dele.",
      ]);
      expect(notes(3, { done: true })).toEqual([two]);
      expect(notes(1, { personal: false })).toEqual([
        "A coluna do aluno tem dois e-mails para o mesmo responsável: confira de quem é cada um.",
      ]);
    });

    it("um deles na coluna dela, ou três: a frase conta o que a planilha tem", () => {
      const own = sibling("Caio", { guardian_email: "rosa@exemplo.test" });
      const { rows, notes } = check([own, lia], { moved: true });
      expect(rows).toEqual([own, lia]);
      for (const line of [1, 2])
        expect(notes(line)).toEqual([
          "A planilha tem dois e-mails para Rosa Areiúna: confira de quem é cada um.",
        ]);
      const three = ["a", "b", "c"].map((name) => ({ ...lia, email: `${name}@exemplo.test` }));
      expect(check(three, { moved: true }).notes(1)[0]).toContain("tem 3 e-mails para");
      // O mesmo e-mail nas duas colunas é um só.
      expect(guardianEmails([{ ...own, guardian_email: EMAIL.toUpperCase() }, lia])).toEqual([
        EMAIL.toUpperCase(),
        EMAIL,
      ]);
    });

    it("na linha com erro, a frase é da prévia; na de quem já está cadastrado, nenhuma", () => {
      const sheet = ["a", "b", "c"].map((name) => ({ ...lia, email: `${name}@exemplo.test` }));
      const { notes } = check(sheet, { moved: true, outcomes: { 1: "error", 2: "duplicate" } });
      expect([1, 2].map((line) => notes(line).length)).toEqual([1, 0]);
      expect(notes(1, { done: true })).toEqual([]);
    });
  });

  // Conferência (caixa-leva-o-email-do-adolescente): o e-mail do próprio aluno virava o do responsável sem aviso.
  describe("a linha de onde o e-mail saiu", () => {
    const bruna = (birth_date: string, full_name = "Bruna Reis"): ImportRow => ({
      ...lia,
      full_name,
      birth_date,
      guardian_full_name: "Sandra Lima",
    });
    const LEFT = "O e-mail saiu da ficha de Bruna e foi para Sandra Lima.";

    it("a partir dos 13 anos pede para conferir; antes, só conta o que mudou", () => {
      // Faz 13 hoje; faz amanhã.
      expect(check([bruna("2014-02-06")], { moved: true }).movedNote(1)).toEqual({
        text: `${LEFT} Confira se não é de Bruna.`,
        check: true,
      });
      expect(check([bruna("2014-02-07")], { moved: true }).movedNote(1)).toEqual({
        text: LEFT,
        check: false,
      });
      expect(check([bruna("2014-02-06")]).movedNote(1)).toBeNull();
    });

    it("igual depois de gravar, e sem nenhum nome no arquivo", () => {
      const { movedNote } = check([bruna("2010-03-20")], { moved: true });
      expect(movedNote(1, { done: true })).toEqual(movedNote(1));
      expect(movedNote(1, { personal: false })?.text).toBe(
        "O e-mail saiu da ficha do aluno e foi para a do responsável. Confira se não é do aluno.",
      );
    });

    it("a linha com erro só avisa na prévia; a de quem já está cadastrado, nunca", () => {
      const sheet = [1, 2, 3].map((n) => bruna("2010-03-20", `Bruna ${n}`));
      const { movedNote } = check(sheet, {
        moved: true,
        outcomes: { 1: "error", 2: "duplicate", 3: "completed" },
      });
      expect([1, 2, 3].map((line) => movedNote(line) !== null)).toEqual([true, false, false]);
      expect(movedNote(1, { done: true })).toBeNull();
    });

    it("sem nome na linha, ou com o ponto no fim do nome, a frase continua inteira", () => {
      const text = (row: ImportRow) => check([row], { moved: true }).movedNote(1)!.text;
      expect(text(bruna("2010-03-20", ""))).toBe(
        "O e-mail saiu da ficha do aluno e foi para Sandra Lima. Confira se não é do aluno.",
      );
      expect(text({ ...bruna("2018-03-20"), guardian_full_name: "José Reis Jr." })).toBe(
        "O e-mail saiu da ficha de Bruna e foi para José Reis Jr.",
      );
    });
  });

  it("conta as crianças em que a escolha muda algo: a com erro sim, a já cadastrada não", () => {
    const rows = Array.from({ length: 5 }, () => lia);
    const outcomes = ["create", "create_inactive_minor", "error", "duplicate", "completed"];
    const results = outcomes.map((outcome, i) => ({
      rowNumber: i + 1,
      outcome: outcome as ImportOutcome,
    }));
    expect(childEmailCount(rows, results, TODAY)).toBe(3);
    // A ficha que já existe não muda: a linha dela não fala disso.
    const { notes } = check(rows, { outcomes: { 4: "duplicate", 5: "completed" } });
    expect([notes(4), notes(5)]).toEqual([[], []]);
  });
});

// Conferência (duas-pessoas-resultado-mostra-outro-responsavel).
describe("o banco diz que o responsável já estava cadastrado, e não deu para ler quem é", () => {
  const AFTER =
    "A ficha ficou com o responsável que já estava cadastrado com o mesmo e-mail. Confira quem é na ficha do aluno.";
  const errorKeys = { 2: GUARDIAN_EXISTING };

  it("a linha diz isso, na tela e no arquivo, e nome nenhum aparece no lugar", () => {
    // A primeira é avó: dela, o banco não diz que a ficha já existia.
    const rows = [{ ...LIA, guardian_relationship: "grandparent" }, DAVI];
    const { kept, conflicts, notes } = check(rows, { errorKeys });
    for (const line of [1, 2]) {
      expect(kept(line)).toBe(", sem telefone");
      expect(notes(line, { done: true })).toEqual([AFTER]);
      expect(notes(line, { done: true, personal: false })).toEqual([AFTER]);
    }
    expect(notes(2)).toEqual([
      "A ficha fica com o responsável que já está cadastrado com o mesmo e-mail.",
    ]);
    expect(conflicts).toEqual([]);
  });

  it("lido, vale o nome dele", () => {
    const { kept, notes } = check([LIA, DAVI], { errorKeys, known: [CARLA] });
    expect(kept(2)).toBe("Carla Prado, 5521999990001");
    expect(notes(2, { done: true })).toEqual([
      "Jorge Rocha, (21) 98888-0002, não entrou: este e-mail era de Carla Prado, que já tinha ficha na academia. O parentesco que ficou, pai, é o de Jorge Rocha: confira o de Carla Prado.",
    ]);
  });

  it("o e-mail que a caixa tirou da criança também não ganha o nome da planilha", () => {
    const { movedNote } = check([{ ...DAVI, email: EMAIL, guardian_email: "" }], {
      moved: true,
      errorKeys: { 1: GUARDIAN_EXISTING },
    });
    expect(movedNote(1, { done: true })?.text).toBe(
      "O e-mail saiu da ficha de Davi e foi para a do responsável.",
    );
  });
});

// O resultado usa o que o banco tinha ao gravar. O que ele devolve de cada linha diz quem reler, e quem já existia.
describe("os responsáveis lidos depois de gravar", () => {
  const avo = (full_name: string, guardian: string, phone: string, email = "avo@exemplo.test") =>
    kid(full_name, guardian, phone, {
      guardian_relationship: "grandparent",
      guardian_email: email,
    });
  /** As linhas gravadas, com o que o banco disse do responsável de cada uma. */
  const saved = (rows: ImportRow[], errorKeys: (string | null)[]) => {
    const results = rows.map((_, i) => ({
      rowNumber: i + 1,
      outcome: errorKeys[i] === GUARDIAN_NOT_LEGAL ? "create_inactive_minor" : "create",
      errorKey: errorKeys[i],
    })) as Parameters<typeof registeredBefore>[2];
    return {
      emails: [...emailsToReread(rows, results)],
      before: (...read: KnownGuardian[]) =>
        registeredBefore(read, rows, results, TODAY).map(({ fullName }) => fullName),
    };
  };

  it("lê os que já existiam e os de avó ou outro, em que o banco só diz isso", () => {
    const rows = [
      LIA,
      avo("Neto", "Rosa", "21977770003", " AVO@exemplo.test"),
      avo("Ivo", "Zilda", "21966660004", ""),
      kid("Ana", "Vera", "", { guardian_email: "vera@exemplo.test" }),
    ];
    const answers = [GUARDIAN_EXISTING, GUARDIAN_NOT_LEGAL, GUARDIAN_NOT_LEGAL, null];
    expect(saved(rows, answers).emails).toEqual([EMAIL, "avo@exemplo.test"]);
    expect(saved(rows.slice(3), [null]).emails).toEqual([]);
  });

  it("quem o banco disse que já existia, existia, mesmo igual ao da planilha", () => {
    const same = { email: EMAIL, fullName: "Carla Prado", phone: "21999990001" };
    expect(saved([LIA], [GUARDIAN_EXISTING]).before(same)).toEqual(["Carla Prado"]);
  });

  it("com a avó, quem é igual ao da primeira linha com o e-mail nasceu dela; outro, já existia", () => {
    const email = "avo@exemplo.test";
    const { before } = saved(
      // O responsável do adulto não conta, nem como o da primeira linha.
      [
        adult("Rui", "", { guardian_full_name: "Rosa Lima", guardian_email: email }),
        avo("Neto", "Rosa Nunes", "+351912345678"),
        avo("Ivo", "Zilda", "21966660004"),
      ],
      [null, GUARDIAN_NOT_LEGAL, GUARDIAN_NOT_LEGAL],
    );
    expect(before({ email, fullName: "ROSA  NUNES", phone: "351912345678" })).toEqual([]);
    expect(before({ email, fullName: "Rosa Lima", phone: null })).toEqual(["Rosa Lima"]);
    // O nome é o mesmo, ou o telefone, e a ficha é outra: a tela mostra o que está nela.
    expect(before({ email, fullName: "Rosa Nunes", phone: null })).toEqual(["Rosa Nunes"]);
    expect(before({ email, fullName: "Noa", phone: "351912345678" })).toEqual(["Noa"]);
    expect(before({ email, fullName: "Zilda", phone: "21966660004" })).toEqual(["Zilda"]);
  });
});

describe("depois de gravar e nos arquivos baixados", () => {
  const phoneOnly = kid("Theo", "Carla Prado", "21988880002");
  const cases: [string, ImportRow[], KnownGuardian[], string, string, string][] = [
    [
      "outro nome",
      [LIA, DAVI],
      [],
      "Jorge Rocha, (21) 98888-0002, não entrou: este e-mail era de Carla Prado, na linha 2. O parentesco que ficou, pai, é o de Jorge Rocha: confira o de Carla Prado.",
      "O e-mail do responsável é o mesmo da linha 2, e vale o responsável da linha 2.",
      "O e-mail do responsável é o mesmo da linha 2, e vale o responsável da linha 2.",
    ],
    [
      "outro nome, com ficha na academia",
      [LIA, DAVI],
      [CARLA],
      "Jorge Rocha, (21) 98888-0002, não entrou: este e-mail era de Carla Prado, que já tinha ficha na academia. O parentesco que ficou, pai, é o de Jorge Rocha: confira o de Carla Prado.",
      "O e-mail do responsável já é de outra ficha da academia, e vale essa ficha.",
      "O e-mail do responsável já é de outra ficha da academia, e vale essa ficha.",
    ],
    [
      "outro telefone",
      [LIA, phoneOnly],
      [],
      "O telefone (21) 98888-0002 não entrou: valeu o da linha 2.",
      "O telefone do responsável não entra: vale o da linha 2.",
      "O telefone do responsável não entrou: vale o da linha 2.",
    ],
    [
      "a primeira sem telefone",
      [kid("Lia", "Carla Prado"), phoneOnly],
      [],
      "O telefone (21) 98888-0002 não entrou: Carla Prado ficou como está na linha 2, sem telefone.",
      "O telefone do responsável não entra: vale o responsável da linha 2, sem telefone.",
      "O telefone do responsável não entrou: vale o responsável da linha 2, sem telefone.",
    ],
    [
      "outro telefone, com ficha na academia",
      [LIA, phoneOnly],
      [CARLA],
      "O telefone (21) 98888-0002 não entrou: a ficha de Carla Prado ficou como estava.",
      "O telefone do responsável não entra: vale a ficha que a academia já tem.",
      "O telefone do responsável não entrou: vale a ficha que a academia já tem.",
    ],
  ];

  it.each(cases)("%s", (_, rows, known, after, preview, result) => {
    const { notes } = check(rows, { known });
    expect(notes(2, { done: true })).toEqual([after]);
    expect(notes(2, { personal: false })).toEqual([preview]);
    expect(notes(2, { personal: false, done: true })).toEqual([result]);
    for (const file of [preview, result])
      expect(file).not.toMatch(/Carla|Jorge|exemplo\.test|\d{4}-\d{4}/);
  });

  it("o adulto: o responsável que ficou de fora e o e-mail repetido", () => {
    const { notes } = check([adult("Ana", EMAIL, { guardian_full_name: "Rosa" }), adult("Bia")]);
    expect(notes(1, { personal: false, done: true })).toEqual([
      "Tem 18 anos ou mais: o responsável da planilha não entrou.",
      "O e-mail do aluno também está na linha 3.",
    ]);
  });
});
