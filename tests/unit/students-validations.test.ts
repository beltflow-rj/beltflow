import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { validationError } from "@/lib/forms";
import {
  createStudentSchema,
  guardianLinkSchema,
  guardianSchema,
  instructorSchema,
  noteSchema,
  settingsSchema,
  statusChangeSchema,
  studentSchema,
  studentSchemaFor,
  timezones,
} from "@/lib/validations/students";

// Os formulários sempre enviam texto (formValues troca campo ausente por ""),
// por isso os casos abaixo usam só strings, como no servidor.

type Values = Record<string, string>;

/** Erros por campo exatamente como a Server Action devolve ao formulário. */
function errorsOf(schema: z.ZodType, values: Values): Record<string, string[] | undefined> {
  const result = schema.safeParse(values);
  if (result.success) return {};
  return validationError(result.error, values).fieldErrors ?? {};
}

/** Dados validados; falha com as mensagens do Zod para facilitar o diagnóstico. */
function dataOf<T>(result: { success: boolean; data?: T; error?: { issues: unknown } }): T {
  if (!result.success) throw new Error(`Esperava sucesso: ${JSON.stringify(result.error?.issues)}`);
  return result.data as T;
}

const student: Values = {
  fullName: "Maria Silva (fictícia)",
  birthDate: "2000-05-10",
  email: "",
  phone: "",
  enrolledOn: "",
  declaredBelt: "",
  declaredDegree: "",
};

const newStudent: Values = { ...student, status: "experimental", dataNotice: "on" };

describe("studentSchema: cadastro válido", () => {
  it("aceita o mínimo e normaliza os campos opcionais vazios", () => {
    expect(dataOf(studentSchema.safeParse(student))).toEqual({
      fullName: "Maria Silva (fictícia)",
      birthDate: "2000-05-10",
      email: "",
      phone: "",
      enrolledOn: "",
      declaredBelt: "",
      declaredDegree: null,
    });
  });

  it("aceita o cadastro completo, com telefone em dígitos e grau numérico", () => {
    const data = dataOf(
      studentSchema.safeParse({
        ...student,
        email: " Maria@Exemplo.COM ",
        phone: "(21) 99999-0000",
        enrolledOn: "2026-12-18",
        declaredBelt: "blue",
        declaredDegree: "4",
      }),
    );
    expect(data.email).toBe("maria@exemplo.com");
    expect(data.phone).toBe("21999990000");
    expect(data.enrolledOn).toBe("2026-12-18");
    expect(data.declaredBelt).toBe("blue");
    expect(data.declaredDegree).toBe(4);
  });

  it("tira os espaços das pontas do nome", () => {
    expect(
      dataOf(studentSchema.safeParse({ ...student, fullName: "  João Souza  " })).fullName,
    ).toBe("João Souza");
  });
});

describe("studentSchema: nome", () => {
  it.each(["", "A", "   A   ", "     "])("recusa %j", (fullName) => {
    expect(errorsOf(studentSchema, { ...student, fullName })).toEqual({
      fullName: ["Informe o nome completo."],
    });
  });

  it("aceita de 2 a 120 caracteres, contados depois de tirar os espaços", () => {
    expect(studentSchema.safeParse({ ...student, fullName: "Jo" }).success).toBe(true);
    expect(studentSchema.safeParse({ ...student, fullName: "a".repeat(120) }).success).toBe(true);
    expect(
      studentSchema.safeParse({ ...student, fullName: `  ${"a".repeat(120)}  ` }).success,
    ).toBe(true);
    expect(errorsOf(studentSchema, { ...student, fullName: "a".repeat(121) })).toEqual({
      fullName: ["Nome muito longo."],
    });
  });
});

describe("studentSchema: e-mail opcional", () => {
  it("aceita vazio ou só espaços", () => {
    expect(dataOf(studentSchema.safeParse({ ...student, email: "   " })).email).toBe("");
  });

  it("guarda em minúsculas e sem espaços", () => {
    expect(
      dataOf(studentSchema.safeParse({ ...student, email: " Ana.Lima+BJJ@Exemplo.com.BR " })).email,
    ).toBe("ana.lima+bjj@exemplo.com.br");
  });

  it.each(["maria@", "maria exemplo.com", "maria@exemplo", "@exemplo.com", "maria@@exemplo.com"])(
    "recusa %j",
    (email) => {
      expect(errorsOf(studentSchema, { ...student, email })).toEqual({
        email: ["E-mail inválido."],
      });
    },
  );

  it("recusa e-mail com mais de 254 caracteres", () => {
    expect(errorsOf(studentSchema, { ...student, email: `${"a".repeat(250)}@x.com` })).toEqual({
      email: ["E-mail muito longo."],
    });
  });
});

describe("studentSchema: telefone", () => {
  it.each([
    ["(21) 99999-0000", "21999990000"],
    ["21 3333-4444", "2133334444"],
    ["+55 21 3333-4444", "552133334444"],
    ["+55 (21) 99999-0000", "5521999990000"],
    // O zero de discagem antes do DDD sai (ensaio, abuso-2).
    ["021 98888-7777", "21988887777"],
    ["", ""],
  ])("%j vira %j", (phone, digits) => {
    expect(dataOf(studentSchema.safeParse({ ...student, phone })).phone).toBe(digits);
  });

  it.each(["9999-0000", "99999-0000", "55 21 99999-00001"])(
    "recusa %j (fora de 10 a 13 dígitos)",
    (phone) => {
      expect(errorsOf(studentSchema, { ...student, phone })).toEqual({
        phone: ["Informe o telefone com DDD (10 ou 11 dígitos)."],
      });
    },
  );

  it.each(["não tem", "sem telefone", "-"])(
    "recusa texto sem nenhum número (%j) em vez de apagar em silêncio",
    (phone) => {
      expect(errorsOf(studentSchema, { ...student, phone })).toEqual({
        phone: ["Informe o telefone com DDD (10 ou 11 dígitos)."],
      });
    },
  );

  it("espaços em branco continuam valendo como telefone vazio", () => {
    expect(dataOf(studentSchema.safeParse({ ...student, phone: "   " })).phone).toBe("");
  });
});

describe("studentSchema: faixa e grau declarados", () => {
  it("sem faixa, o grau fica vazio", () => {
    expect(
      dataOf(studentSchema.safeParse({ ...student, declaredBelt: "", declaredDegree: "" }))
        .declaredDegree,
    ).toBe(null);
  });

  it("faixa sem grau é válida", () => {
    expect(
      dataOf(studentSchema.safeParse({ ...student, declaredBelt: "purple" })).declaredDegree,
    ).toBe(null);
  });

  it("grau exige faixa", () => {
    expect(errorsOf(studentSchema, { ...student, declaredDegree: "2" })).toEqual({
      declaredBelt: ["Escolha a faixa para informar o grau."],
    });
  });

  it.each([
    ["white", "10"],
    ["grey", "10"],
    ["green_black", "10"],
    ["brown", "4"],
    ["black", "6"],
    ["red_black", "7"],
    ["red_white", "8"],
    ["red", "10"],
  ])("%s aceita até o grau %s", (declaredBelt, declaredDegree) => {
    const data = dataOf(studentSchema.safeParse({ ...student, declaredBelt, declaredDegree }));
    expect(data.declaredDegree).toBe(Number(declaredDegree));
  });

  it.each([
    ["blue", "5", "Esta faixa vai até o 4º grau."],
    ["black", "7", "Esta faixa vai até o 6º grau."],
    ["red_black", "8", "Esta faixa vai até o 7º grau."],
    ["red_white", "9", "Esta faixa vai até o 8º grau."],
  ])("%s recusa o grau %s", (declaredBelt, declaredDegree, message) => {
    expect(errorsOf(studentSchema, { ...student, declaredBelt, declaredDegree })).toEqual({
      declaredDegree: [message],
    });
  });

  // A planilha aceita até 10 em qualquer faixa, e update_student não deixa mexer na faixa depois da
  // graduação: sem isto, ninguém corrigia mais nem o telefone.
  it("o grau que a ficha já tem passa, mesmo acima do limite da faixa", () => {
    const schema = studentSchemaFor({ belt: "blue", degree: 5 });
    const saved = { ...student, declaredBelt: "blue", declaredDegree: "5" };
    expect(dataOf(schema.safeParse(saved)).declaredDegree).toBe(5);
    // Só ele: outro grau acima do limite, ou o mesmo grau em outra faixa, continua recusado.
    for (const change of [{ declaredDegree: "6" }, { declaredBelt: "purple" }])
      expect(errorsOf(schema, { ...saved, ...change })).toEqual({
        declaredDegree: ["Esta faixa vai até o 4º grau."],
      });
  });

  it.each(["abc", "2.5", "-1", "11"])("recusa o grau %j", (declaredDegree) => {
    expect(
      errorsOf(studentSchema, { ...student, declaredBelt: "red", declaredDegree }).declaredDegree,
    ).toContain("Grau inválido.");
  });

  it("recusa faixa fora da lista com mensagem em português", () => {
    expect(errorsOf(studentSchema, { ...student, declaredBelt: "pink" })).toEqual({
      declaredBelt: ["Faixa inválida."],
    });
  });
});

describe("studentSchema: datas", () => {
  it.each(["2024-02-29", "2000-01-31", "2026-12-18", "1900-01-01"])(
    "aceita a data de nascimento %s",
    (birthDate) => {
      expect(studentSchema.safeParse({ ...student, birthDate }).success).toBe(true);
    },
  );

  // Datas impossíveis: o JavaScript "rola" 30/02 para 02/03 e o Postgres recusa
  // com erro genérico. O schema precisa recusar antes, com mensagem clara.
  it.each([
    "2026-02-30",
    "2026-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "0000-01-01",
  ])("recusa a data impossível %s", (birthDate) => {
    expect(errorsOf(studentSchema, { ...student, birthDate })).toEqual({
      birthDate: ["Data inválida."],
    });
  });

  it.each(["", "18/12/2026", "2026-1-5", "20261218", "2026-12-18T10:00"])(
    "recusa %j com uma mensagem só",
    (birthDate) => {
      expect(errorsOf(studentSchema, { ...student, birthDate })).toEqual({
        birthDate: ["Data inválida."],
      });
    },
  );

  it("recusa nascimento antes de 1900 (CHECK do banco)", () => {
    expect(errorsOf(studentSchema, { ...student, birthDate: "1899-12-31" })).toEqual({
      birthDate: ["Confira o ano. A data de nascimento precisa ser de 1900 em diante."],
    });
  });

  it("a matrícula é opcional, mas quando vem precisa existir no calendário", () => {
    expect(dataOf(studentSchema.safeParse({ ...student, enrolledOn: "" })).enrolledOn).toBe("");
    expect(
      dataOf(studentSchema.safeParse({ ...student, enrolledOn: "2005-03-01" })).enrolledOn,
    ).toBe("2005-03-01");
    for (const enrolledOn of ["2026-02-30", "2026-11-31", "0000-01-01", "31/12/2026"]) {
      expect(errorsOf(studentSchema, { ...student, enrolledOn })).toEqual({
        enrolledOn: ["Data inválida."],
      });
    }
  });
});

describe("studentSchema: matrícula e nascimento (CHECK students_enrolled_on_not_before_birth)", () => {
  // student.birthDate = 2000-05-10
  it("aceita a matrícula no dia do nascimento ou depois", () => {
    for (const enrolledOn of ["2000-05-10", "2000-05-11", "2026-12-18"]) {
      expect(studentSchema.safeParse({ ...student, enrolledOn }).success, enrolledOn).toBe(true);
    }
  });

  it.each(["2000-05-09", "1999-12-31", "1900-01-01"])(
    "recusa a matrícula %s, antes do nascimento, com a mensagem no campo da matrícula",
    (enrolledOn) => {
      expect(errorsOf(studentSchema, { ...student, enrolledOn })).toEqual({
        enrolledOn: ["A data de matrícula não pode ser antes do nascimento."],
      });
    },
  );

  it("vale também no cadastro novo", () => {
    expect(errorsOf(createStudentSchema, { ...newStudent, enrolledOn: "2000-05-09" })).toEqual({
      enrolledOn: ["A data de matrícula não pode ser antes do nascimento."],
    });
  });

  it("matrícula em branco não é comparada (o banco usa hoje ou a data já gravada)", () => {
    expect(studentSchema.safeParse({ ...student, enrolledOn: "" }).success).toBe(true);
  });

  it("data inválida em um dos campos não soma uma segunda mensagem", () => {
    // Matrícula impossível: só "Data inválida.", sem comparar com o nascimento.
    expect(errorsOf(studentSchema, { ...student, enrolledOn: "1999-02-30" })).toEqual({
      enrolledOn: ["Data inválida."],
    });
    // Nascimento impossível: o erro fica no nascimento, a matrícula não é acusada.
    expect(
      errorsOf(studentSchema, { ...student, birthDate: "2026-02-30", enrolledOn: "2000-01-01" }),
    ).toEqual({ birthDate: ["Data inválida."] });
  });

  it("aparece junto com os erros de outros campos (o refinamento roda mesmo assim)", () => {
    expect(
      errorsOf(studentSchema, { ...student, fullName: "A", enrolledOn: "2000-05-09" }),
    ).toEqual({
      fullName: ["Informe o nome completo."],
      enrolledOn: ["A data de matrícula não pode ser antes do nascimento."],
    });
  });
});

describe("createStudentSchema", () => {
  it("aceita o cadastro novo e mantém status e ciência", () => {
    const data = dataOf(createStudentSchema.safeParse({ ...newStudent, status: "active" }));
    expect(data.status).toBe("active");
    expect(data.dataNotice).toBe("on");
    expect(data.fullName).toBe("Maria Silva (fictícia)");
    expect(data.declaredDegree).toBe(null);
  });

  it.each(["", "off", "true"])(
    "exige a ciência de uso dos dados marcada (dataNotice = %j)",
    (dataNotice) => {
      expect(errorsOf(createStudentSchema, { ...newStudent, dataNotice })).toEqual({
        dataNotice: ["Confirme a ciência de uso dos dados."],
      });
    },
  );

  it("exige a ciência mesmo quando o campo não vem no formulário", () => {
    const { dataNotice: _omit, ...rest } = newStudent;
    expect(createStudentSchema.safeParse(rest).success).toBe(false);
  });

  it.each(["experimental", "active"])("aceita o status inicial %s", (status) => {
    expect(createStudentSchema.safeParse({ ...newStudent, status }).success).toBe(true);
  });

  it.each(["on_leave", "inactive", "cancelled", ""])("recusa o status inicial %j", (status) => {
    expect(errorsOf(createStudentSchema, { ...newStudent, status })).toEqual({
      status: ["Status inválido."],
    });
  });

  it("devolve juntos os erros do aluno e os do cadastro", () => {
    const errors = errorsOf(createStudentSchema, {
      ...newStudent,
      fullName: "",
      birthDate: "2026-02-30",
      dataNotice: "",
    });
    expect(errors).toEqual({
      fullName: ["Informe o nome completo."],
      birthDate: ["Data inválida."],
      dataNotice: ["Confirme a ciência de uso dos dados."],
    });
  });
});

describe("statusChangeSchema", () => {
  it.each(["experimental", "active", "on_leave", "inactive", "cancelled"])(
    "aceita o status %s",
    (status) => {
      expect(statusChangeSchema.safeParse({ status, reason: "" }).success).toBe(true);
    },
  );

  it.each(["archived", "ativo"])("recusa o status %j", (status) => {
    expect(errorsOf(statusChangeSchema, { status, reason: "" })).toEqual({
      status: ["Status inválido."],
    });
  });

  it("sem status escolhido, pede a escolha (o seletor começa vazio de propósito)", () => {
    expect(errorsOf(statusChangeSchema, { status: "", reason: "" })).toEqual({
      status: ["Escolha o novo status."],
    });
    expect(errorsOf(statusChangeSchema, { reason: "" })).toEqual({
      status: ["Escolha o novo status."],
    });
  });

  it("motivo opcional, sem espaços nas pontas, até 280 caracteres", () => {
    expect(
      dataOf(statusChangeSchema.safeParse({ status: "on_leave", reason: "  Lesão no joelho  " }))
        .reason,
    ).toBe("Lesão no joelho");
    expect(
      statusChangeSchema.safeParse({ status: "on_leave", reason: "a".repeat(280) }).success,
    ).toBe(true);
    expect(
      statusChangeSchema.safeParse({ status: "on_leave", reason: ` ${"a".repeat(280)} ` }).success,
    ).toBe(true);
    expect(errorsOf(statusChangeSchema, { status: "on_leave", reason: "a".repeat(281) })).toEqual({
      reason: ["Motivo muito longo (até 280 caracteres)."],
    });
  });
});

describe("noteSchema", () => {
  it.each(["", "   ", "\n\t "])("recusa observação vazia (%j)", (body) => {
    expect(errorsOf(noteSchema, { body })).toEqual({ body: ["Escreva a observação."] });
  });

  it("aceita de 1 a 2.000 caracteres, sem espaços nas pontas", () => {
    expect(dataOf(noteSchema.safeParse({ body: "  Treinou bem hoje.  " })).body).toBe(
      "Treinou bem hoje.",
    );
    expect(noteSchema.safeParse({ body: "a" }).success).toBe(true);
    expect(noteSchema.safeParse({ body: "a".repeat(2000) }).success).toBe(true);
    expect(errorsOf(noteSchema, { body: "a".repeat(2001) })).toEqual({
      body: ["Até 2.000 caracteres."],
    });
  });
});

describe("guardianSchema", () => {
  const guardian: Values = { fullName: "Ana Souza (fictícia)", email: "", phone: "" };

  it("exige telefone ou e-mail para contato", () => {
    expect(errorsOf(guardianSchema, guardian)).toEqual({
      phone: ["Informe telefone ou e-mail para contato."],
    });
    expect(errorsOf(guardianSchema, { ...guardian, email: "   ", phone: "   " })).toEqual({
      phone: ["Informe telefone ou e-mail para contato."],
    });
    // Texto sem nenhum número no telefone não vira "vazio" em silêncio: o erro aponta o formato.
    expect(errorsOf(guardianSchema, { ...guardian, email: "   ", phone: " - " })).toEqual({
      phone: ["Informe o telefone com DDD (10 ou 11 dígitos)."],
    });
  });

  it("aceita só telefone, só e-mail ou os dois", () => {
    expect(dataOf(guardianSchema.safeParse({ ...guardian, phone: "(21) 98888-0000" })).phone).toBe(
      "21988880000",
    );
    expect(dataOf(guardianSchema.safeParse({ ...guardian, email: "Ana@Exemplo.com" })).email).toBe(
      "ana@exemplo.com",
    );
    expect(
      guardianSchema.safeParse({ ...guardian, email: "ana@exemplo.com", phone: "2133334444" })
        .success,
    ).toBe(true);
  });

  it("valida nome, e-mail e telefone como no aluno", () => {
    expect(errorsOf(guardianSchema, { ...guardian, fullName: "A", phone: "2133334444" })).toEqual({
      fullName: ["Informe o nome completo."],
    });
    expect(errorsOf(guardianSchema, { ...guardian, email: "ana@", phone: "2133334444" })).toEqual({
      email: ["E-mail inválido."],
    });
    expect(errorsOf(guardianSchema, { ...guardian, phone: "3333-4444" }).phone).toContain(
      "Informe o telefone com DDD (10 ou 11 dígitos).",
    );
  });
});

describe("guardianLinkSchema", () => {
  it.each(["mother", "father", "legal_guardian", "grandparent", "other"])(
    "aceita o parentesco %s",
    (relationship) => {
      expect(guardianLinkSchema.safeParse({ relationship, isLegal: "on" }).success).toBe(true);
    },
  );

  it.each(["uncle", ""])("recusa o parentesco %j", (relationship) => {
    expect(errorsOf(guardianLinkSchema, { relationship, isLegal: "" })).toEqual({
      relationship: ["Escolha o parentesco."],
    });
  });

  it("converte a caixa de responsável legal em booleano", () => {
    expect(
      dataOf(guardianLinkSchema.safeParse({ relationship: "mother", isLegal: "on" })).isLegal,
    ).toBe(true);
    expect(
      dataOf(guardianLinkSchema.safeParse({ relationship: "mother", isLegal: "" })).isLegal,
    ).toBe(false);
    expect(dataOf(guardianLinkSchema.safeParse({ relationship: "mother" })).isLegal).toBe(false);
  });

  it("recusa valor estranho na caixa com mensagem em português", () => {
    expect(errorsOf(guardianLinkSchema, { relationship: "mother", isLegal: "true" })).toEqual({
      isLegal: ["Opção inválida."],
    });
  });
});

describe("settingsSchema", () => {
  const settings: Values = {
    name: "Academia Demo",
    timezone: "America/Sao_Paulo",
    phone: "",
    city: "",
    state: "",
  };

  it("aceita os campos opcionais vazios", () => {
    expect(dataOf(settingsSchema.safeParse(settings))).toEqual(settings);
  });

  it("normaliza telefone, cidade e nome", () => {
    const data = dataOf(
      settingsSchema.safeParse({
        name: "  Academia Demo  ",
        timezone: "America/Manaus",
        phone: "(92) 3333-4444",
        city: "  Manaus ",
        state: "AM",
      }),
    );
    expect(data).toEqual({
      name: "Academia Demo",
      timezone: "America/Manaus",
      phone: "9233334444",
      city: "Manaus",
      state: "AM",
    });
  });

  it("aceita todos os fusos da lista e recusa os de fora", () => {
    for (const timezone of timezones)
      expect(settingsSchema.safeParse({ ...settings, timezone }).success).toBe(true);
    for (const timezone of ["America/New_York", "UTC", ""]) {
      expect(errorsOf(settingsSchema, { ...settings, timezone })).toEqual({
        timezone: ["Fuso horário inválido."],
      });
    }
  });

  it("aceita UF válida ou vazia e recusa o resto", () => {
    expect(settingsSchema.safeParse({ ...settings, state: "RJ" }).success).toBe(true);
    for (const state of ["XX", "rj", "Rio"]) {
      expect(errorsOf(settingsSchema, { ...settings, state })).toEqual({ state: ["UF inválida."] });
    }
  });

  it("cidade vazia ou de 2 a 80 caracteres (CHECK do banco)", () => {
    expect(dataOf(settingsSchema.safeParse({ ...settings, city: "   " })).city).toBe("");
    expect(settingsSchema.safeParse({ ...settings, city: "Ré" }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...settings, city: "a".repeat(80) }).success).toBe(true);
    expect(errorsOf(settingsSchema, { ...settings, city: "a".repeat(81) })).toEqual({
      city: ["Cidade muito longa."],
    });
    for (const city of ["A", " A "]) {
      expect(errorsOf(settingsSchema, { ...settings, city })).toEqual({
        city: ["Cidade muito curta."],
      });
    }
  });

  it("conta caracteres como o char_length do Postgres (um emoji conta 1)", () => {
    const emoji = "\u{1F600}";
    expect(errorsOf(settingsSchema, { ...settings, city: emoji })).toEqual({
      city: ["Cidade muito curta."],
    });
    expect(settingsSchema.safeParse({ ...settings, city: emoji.repeat(2) }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...settings, city: emoji.repeat(80) }).success).toBe(true);
    expect(errorsOf(studentSchema, { ...student, fullName: emoji })).toEqual({
      fullName: ["Informe o nome completo."],
    });
  });

  it("nome da academia com 2 a 120 caracteres", () => {
    expect(errorsOf(settingsSchema, { ...settings, name: " A " })).toEqual({
      name: ["Nome muito curto."],
    });
    expect(settingsSchema.safeParse({ ...settings, name: "a".repeat(120) }).success).toBe(true);
    expect(errorsOf(settingsSchema, { ...settings, name: "a".repeat(121) })).toEqual({
      name: ["Nome muito longo."],
    });
  });

  it("valida o telefone da academia como o do aluno", () => {
    expect(errorsOf(settingsSchema, { ...settings, phone: "3333-4444" })).toEqual({
      phone: ["Informe o telefone com DDD (10 ou 11 dígitos)."],
    });
  });
});

describe("instructorSchema", () => {
  const instructor: Values = {
    fullName: "Professor Demo (teste)",
    belt: "",
    degree: "",
    membershipId: "",
    active: "",
  };
  const memberId = "3f6c2a9e-8d41-4b7a-9c1e-2b5d7f0a4e61";

  it("aceita o cadastro mínimo", () => {
    expect(dataOf(instructorSchema.safeParse(instructor))).toEqual({
      fullName: "Professor Demo (teste)",
      belt: "",
      degree: null,
      membershipId: "",
      active: false,
    });
  });

  it("aceita membro da equipe pelo id (uuid) ou nenhum", () => {
    expect(
      dataOf(instructorSchema.safeParse({ ...instructor, membershipId: memberId })).membershipId,
    ).toBe(memberId);
    expect(
      dataOf(instructorSchema.safeParse({ ...instructor, membershipId: "" })).membershipId,
    ).toBe("");
  });

  it("recusa id de membro inválido com mensagem em português", () => {
    expect(errorsOf(instructorSchema, { ...instructor, membershipId: "abc" })).toEqual({
      membershipId: ["Membro da equipe inválido."],
    });
  });

  it("converte a caixa de ativo em booleano", () => {
    expect(dataOf(instructorSchema.safeParse({ ...instructor, active: "on" })).active).toBe(true);
    expect(dataOf(instructorSchema.safeParse({ ...instructor, active: "" })).active).toBe(false);
    const { active: _omit, ...withoutActive } = instructor;
    expect(dataOf(instructorSchema.safeParse(withoutActive)).active).toBe(false);
    expect(errorsOf(instructorSchema, { ...instructor, active: "sim" })).toEqual({
      active: ["Opção inválida."],
    });
  });

  it("limita o grau ao máximo da faixa", () => {
    expect(
      dataOf(instructorSchema.safeParse({ ...instructor, belt: "black", degree: "6" })).degree,
    ).toBe(6);
    expect(
      dataOf(instructorSchema.safeParse({ ...instructor, belt: "brown", degree: "0" })).degree,
    ).toBe(0);
    expect(errorsOf(instructorSchema, { ...instructor, belt: "black", degree: "7" })).toEqual({
      degree: ["Esta faixa vai até o 6º grau."],
    });
    expect(errorsOf(instructorSchema, { ...instructor, belt: "brown", degree: "5" })).toEqual({
      degree: ["Esta faixa vai até o 4º grau."],
    });
  });

  it("recusa faixa fora da lista com mensagem em português", () => {
    expect(errorsOf(instructorSchema, { ...instructor, belt: "pink" })).toEqual({
      belt: ["Faixa inválida."],
    });
  });

  it("grau exige faixa, como no aluno", () => {
    expect(errorsOf(instructorSchema, { ...instructor, degree: "2" })).toEqual({
      belt: ["Escolha a faixa para informar o grau."],
    });
    expect(errorsOf(instructorSchema, { ...instructor, degree: "0" })).toEqual({
      belt: ["Escolha a faixa para informar o grau."],
    });
  });
});

describe("validationError", () => {
  it("mostra cada mensagem uma vez por campo, mesmo quando duas regras falham com o mesmo texto", async () => {
    const { z: zod } = await import("zod");
    const schema = zod.object({
      code: zod
        .string()
        .min(5, { error: "Código inválido." })
        .includes("-", { error: "Código inválido." }),
    });
    const result = schema.safeParse({ code: "ab" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues).toHaveLength(2);
    expect(validationError(result.error, { code: "ab" }).fieldErrors).toEqual({
      code: ["Código inválido."],
    });
  });
});
