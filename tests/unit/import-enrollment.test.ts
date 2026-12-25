import { describe, expect, it } from "vitest";

import { translateDbError } from "@/lib/errors";
import {
  type ImportOutcome,
  importResultCsv,
  type ImportRow,
  importRowMessages,
  missingEnrollmentNotice,
} from "@/lib/import/students";

// Revisão antes do piloto (C1, C2 e a decisão R8): a data de matrícula na importação. Sem ela, o banco
// usa a data de hoje e não conta o aluno em "Novas matrículas": a prévia avisa quantos são. No futuro,
// a linha é recusada (o banco decide; a tela junta o aviso aos outros problemas da linha).

const TODAY = "2026-12-22";
const student = (extra: ImportRow = {}): ImportRow => ({
  full_name: "Ana Souza",
  birth_date: "1995-03-15",
  ...extra,
});
const outcomes = (...list: ImportOutcome[]) =>
  list.map((outcome, index) => ({ rowNumber: index + 1, outcome }));

describe("missingEnrollmentNotice", () => {
  const dated = { enrolled_on: "2024-02-01" };

  it("todas as linhas com a data: nada", () => {
    expect(
      missingEnrollmentNotice(
        [student(dated), student(dated)],
        outcomes("create", "create_inactive_minor"),
        true,
      ),
    ).toBeNull();
  });

  it("uma linha sem a data", () => {
    expect(
      missingEnrollmentNotice([student(), student(dated)], outcomes("create", "create"), true),
    ).toBe(
      "1 linha está sem data de matrícula. O aluno entra com a data de hoje, mas não conta como matrícula nova em Resultados. Se a data é outra, preencha na planilha e envie de novo.",
    );
  });

  it("várias, com a contagem no formato brasileiro", () => {
    const rows = Array.from({ length: 1000 }, () => student());
    expect(
      missingEnrollmentNotice(rows, outcomes(...rows.map(() => "create" as const)), true),
    ).toBe(
      "1.000 linhas estão sem data de matrícula. Os alunos entram com a data de hoje, mas não contam como matrículas novas em Resultados. Se a data é outra, preencha na planilha e envie de novo.",
    );
  });

  it("sem coluna ligada à data, lembra que dá para ligar", () => {
    expect(
      missingEnrollmentNotice([student(), student()], outcomes("create", "create"), false),
    ).toBe(
      "2 linhas estão sem data de matrícula. Os alunos entram com a data de hoje, mas não contam como matrículas novas em Resultados. Se a data é outra, ligue a coluna da data ou preencha na planilha e envie de novo.",
    );
  });

  it("experimental conta quando virar ativo; o menor que entra inativo, não", () => {
    const rows = [student(), student({ status: "experimental" }), student()];
    expect(
      missingEnrollmentNotice(rows, outcomes("create", "create", "create_inactive_minor"), true),
    ).toBe(
      "3 linhas estão sem data de matrícula. Os alunos entram com a data de hoje, mas não contam como matrículas novas em Resultados. Se a data é outra, preencha na planilha e envie de novo. Quem entra experimental conta quando virar ativo.",
    );
    // Quando são todos experimentais, a frase não diz que ficam de fora.
    expect(missingEnrollmentNotice([rows[1]!, rows[1]!], outcomes("create", "create"), true)).toBe(
      "2 linhas estão sem data de matrícula. Os alunos entram com a data de hoje e contam como matrículas novas quando virarem ativos. Se a data é outra, preencha na planilha e envie de novo.",
    );
    expect(
      missingEnrollmentNotice(
        [student({ status: "experimental" })],
        outcomes("create_inactive_minor"),
        true,
      ),
    ).toBe(
      "1 linha está sem data de matrícula. O aluno entra com a data de hoje, mas não conta como matrícula nova em Resultados. Se a data é outra, preencha na planilha e envie de novo.",
    );
  });

  it("quem entra afastado cai na frase geral: não conta como matrícula nova", () => {
    const away = student({ status: "on_leave" });
    const text =
      "1 linha está sem data de matrícula. O aluno entra com a data de hoje, mas não conta como matrícula nova em Resultados. Se a data é outra, preencha na planilha e envie de novo.";
    expect(missingEnrollmentNotice([away], outcomes("create"), true)).toBe(text);
    // O menor sem responsável legal entra inativo, mesmo com "Trancado" na planilha.
    expect(missingEnrollmentNotice([away], outcomes("create_inactive_minor"), true)).toBe(text);
  });

  it("linha pulada, completada ou com erro não entra na conta", () => {
    const rows = [student(), student(), student(), student(dated)];
    expect(
      missingEnrollmentNotice(rows, outcomes("create", "duplicate", "error", "create"), true),
    ).toMatch(/^1 linha está/);
    expect(
      missingEnrollmentNotice(rows, outcomes("duplicate", "completed", "error"), true),
    ).toBeNull();
    expect(missingEnrollmentNotice([], [], true)).toBeNull();
  });
});

describe("importRowMessages: a data de matrícula", () => {
  const enrolledError = translateDbError({ message: "import_enrolled_on_invalid" });
  /** O banco parou no telefone; a tela completa com o resto da linha. */
  const phoneError = {
    outcome: "error",
    errorKey: "import_phone_invalid",
    errorMessage: "Telefone inválido.",
  } as const;
  const messages = (extra: ImportRow, today?: string | null) =>
    importRowMessages(student({ phone: "123", ...extra }), phoneError, today);

  it("a mensagem diz que não pode ser no futuro", () => {
    expect(enrolledError).toContain("futuro");
  });

  it("no futuro, sai junto com o outro erro da linha", () => {
    expect(messages({ enrolled_on: "2026-12-23" }, TODAY)).toEqual([
      "Telefone inválido.",
      enrolledError,
    ]);
    expect(messages({ enrolled_on: "2027-01-01" }, TODAY)).toContain(enrolledError);
  });

  it("hoje e no passado, não", () => {
    expect(messages({ enrolled_on: TODAY }, TODAY)).toEqual(["Telefone inválido."]);
    expect(messages({ enrolled_on: "2020-01-01" }, TODAY)).toEqual(["Telefone inválido."]);
    expect(messages({}, TODAY)).toEqual(["Telefone inválido."]);
  });

  it("antes do nascimento também é acusada; sem o dia de hoje, o futuro fica com o banco", () => {
    expect(messages({ enrolled_on: "1990-01-01" })).toContain(enrolledError);
    expect(messages({ enrolled_on: "2090-01-01" })).toEqual(["Telefone inválido."]);
    expect(messages({ enrolled_on: "2090-01-01" }, null)).toEqual(["Telefone inválido."]);
  });

  it("quando é o banco que acusa a data, a mensagem sai uma vez só", () => {
    expect(
      importRowMessages(
        student({ enrolled_on: "2027-01-01" }),
        {
          outcome: "error",
          errorKey: "import_enrolled_on_invalid",
          errorMessage: enrolledError,
        },
        TODAY,
      ),
    ).toEqual([enrolledError]);
  });

  it("o arquivo da prévia traz o mesmo motivo", () => {
    const row = student({ phone: "123", enrolled_on: "2026-12-23" });
    const preview = [
      {
        rowNumber: 1,
        studentId: null,
        classesAdded: 0,
        planLinked: false,
        beltFilled: false,
        ...phoneError,
      },
    ];
    expect(importResultCsv([row], preview, { done: false, lines: [2], today: TODAY })).toContain(
      `Telefone inválido. ${enrolledError}`,
    );
    expect(importResultCsv([row], preview, { done: false, lines: [2] })).not.toContain(
      enrolledError,
    );
  });
});

describe("importRowMessages: o responsável pela metade", () => {
  const guardianError = {
    outcome: "error",
    errorKey: "import_guardian_invalid",
    errorMessage: "Dados do responsável incompletos ou inválidos.",
  } as const;
  const child = (extra: ImportRow) => student({ birth_date: "2016-05-10", ...extra });

  it("diz o que falta em vez da mensagem geral", () => {
    // A planilha que só tem "Tel. mãe".
    expect(
      importRowMessages(child({ guardian_phone: "21999990000" }), guardianError, TODAY),
    ).toEqual(["Falta o nome do responsável."]);
    expect(importRowMessages(child({ guardian_full_name: "Rita" }), guardianError, TODAY)).toEqual([
      "Falta o telefone ou o e-mail do responsável.",
    ]);
    expect(
      importRowMessages(child({ guardian_relationship: "mother" }), guardianError, TODAY),
    ).toEqual(["Falta o nome do responsável.", "Falta o telefone ou o e-mail do responsável."]);
    expect(importRowMessages(child({ guardian_phone: "123" }), guardianError, TODAY)).toEqual([
      "Falta o nome do responsável.",
      "Telefone do responsável inválido: informe com DDD (10 ou 11 dígitos).",
    ]);
  });

  // Uso do app (mensagem-generica-do-responsavel): a frase geral pedia o que a linha já cumpria.
  it.each<[string, ImportRow, string]>([
    [
      "o telefone sem DDD",
      { guardian_phone: "123" },
      "Telefone do responsável inválido: informe com DDD (10 ou 11 dígitos).",
    ],
    [
      "dois telefones",
      { guardian_phone: "99999-2009 / 3333-2009", guardian_email: "rita@exemplo.test" },
      "Telefone do responsável com mais de um número: deixe um só, com DDD.",
    ],
    [
      "o e-mail",
      { guardian_phone: "20999992011", guardian_email: "rita@" },
      "E-mail do responsável inválido.",
    ],
    [
      "o e-mail com acento, que só o banco recusa",
      { guardian_phone: "20999992011", guardian_email: "joão@exemplo.test" },
      "E-mail do responsável inválido.",
    ],
    [
      "o parentesco",
      { guardian_phone: "20999992013", guardian_relationship: "MADRASTA" },
      "Parentesco desconhecido. Use Mãe, Pai, Responsável legal, Avó ou avô, ou Outro.",
    ],
    [
      "o nome de uma letra",
      { guardian_full_name: "R", guardian_phone: "20999992013" },
      "Nome do responsável inválido: informe o nome completo, com até 120 caracteres.",
    ],
  ])("diz qual dado está errado, e não a frase geral: %s", (_, extra, message) => {
    const row = child({ guardian_full_name: "Rita", ...extra });
    expect(importRowMessages(row, guardianError, TODAY)).toEqual([message]);
  });

  it("todos os dados errados de uma vez, e só eles", () => {
    expect(
      importRowMessages(
        child({
          guardian_full_name: "Rita",
          guardian_phone: "99999-2010",
          guardian_email: "rita@exemplo.test / outra@exemplo.test",
          guardian_relationship: "Pais",
        }),
        guardianError,
        TODAY,
      ),
    ).toEqual([
      "Parentesco desconhecido. Use Mãe, Pai, Responsável legal, Avó ou avô, ou Outro.",
      "E-mail do responsável inválido.",
      "Telefone do responsável inválido: informe com DDD (10 ou 11 dígitos).",
    ]);
  });

  it("o que daqui não se vê fica com a mensagem do banco", () => {
    expect(
      importRowMessages(
        child({ guardian_full_name: "Rita", guardian_phone: "20999992013" }),
        guardianError,
        TODAY,
      ),
    ).toEqual([guardianError.errorMessage]);
  });

  it("no adulto, as colunas do responsável não viram problema (o banco ignora)", () => {
    const email = {
      outcome: "error",
      errorKey: "import_email_invalid",
      errorMessage: "E-mail inválido.",
    } as const;
    const half: ImportRow = { email: "sem-arroba", guardian_phone: "123" };
    expect(importRowMessages(student(half), email, TODAY)).toEqual(["E-mail do aluno inválido."]);
    expect(importRowMessages(child(half), email, TODAY)).toEqual([
      "E-mail do aluno inválido.",
      "Falta o nome do responsável.",
      "Telefone do responsável inválido: informe com DDD (10 ou 11 dígitos).",
    ]);
    // Faz 18 hoje: já é adulto. Amanhã: ainda é menor.
    expect(
      importRowMessages(student({ ...half, birth_date: "2008-12-22" }), email, TODAY),
    ).toHaveLength(1);
    expect(
      importRowMessages(student({ ...half, birth_date: "2008-12-23" }), email, TODAY),
    ).toHaveLength(3);
  });
});
