import { describe, expect, it } from "vitest";

import {
  ageRangeWarning,
  formatClassCount,
  formatEnrollmentCount,
  formatSessionCounts,
  instructorName,
  notTrainingNote,
  rollMarkOf,
  toEnrollListItems,
  takesAbsence,
  unenrollDescription,
} from "@/components/classes/class-view";

describe("formatClassCount", () => {
  it("singular, plural e zero", () => {
    expect(formatClassCount(0)).toBe("Nenhuma turma");
    expect(formatClassCount(1)).toBe("1 turma");
    expect(formatClassCount(3)).toBe("3 turmas");
  });
});

describe("formatEnrollmentCount", () => {
  it("sem capacidade: só os alunos", () => {
    expect(formatEnrollmentCount(0, null)).toBe("Nenhum aluno");
    expect(formatEnrollmentCount(1, null)).toBe("1 aluno");
    expect(formatEnrollmentCount(12, null)).toBe("12 alunos");
  });

  it("com capacidade (só informativa): 'de N'", () => {
    expect(formatEnrollmentCount(12, 30)).toBe("12 de 30 alunos");
    expect(formatEnrollmentCount(0, 30)).toBe("0 de 30 alunos");
    expect(formatEnrollmentCount(0, 1)).toBe("0 de 1 aluno");
    expect(formatEnrollmentCount(32, 30)).toBe("32 de 30 alunos");
  });
});

describe("ageRangeWarning", () => {
  it("texto do contrato, com a faixa em minúscula dentro dos parênteses", () => {
    expect(ageRangeWarning(6, 11)).toBe("Fora da faixa etária da turma (6 a 11 anos).");
    expect(ageRangeWarning(16, null)).toBe("Fora da faixa etária da turma (a partir de 16 anos).");
    expect(ageRangeWarning(null, 5)).toBe("Fora da faixa etária da turma (até 5 anos).");
    expect(ageRangeWarning(4, 4)).toBe("Fora da faixa etária da turma (4 anos).");
  });

  it("turma sem faixa: sem aviso", () => {
    expect(ageRangeWarning(null, null)).toBeNull();
  });
});

describe("formatSessionCounts", () => {
  it("só o que existe, no plural certo", () => {
    expect(formatSessionCounts({ present: 9, absent: 1, excused: 2 })).toBe(
      "9 presentes, 1 falta, 2 justificadas",
    );
    expect(formatSessionCounts({ present: 1, absent: 0, excused: 1 })).toBe(
      "1 presente, 1 justificada",
    );
    expect(formatSessionCounts({ present: 0, absent: 3, excused: 0 })).toBe("3 faltas");
  });

  it("sem marcações", () => {
    expect(formatSessionCounts({ present: 0, absent: 0, excused: 0 })).toBe("Nenhuma marcação");
  });
});

describe("instructorName", () => {
  const id = "cccccccc-0000-4000-8000-000000000001";
  it("ativo, inativo e sem professor", () => {
    expect(instructorName({ id, fullName: "Ana Souza", active: true })).toBe("Ana Souza");
    expect(instructorName({ id, fullName: "Ana Souza", active: false })).toBe(
      "Ana Souza (inativo)",
    );
    expect(instructorName(null)).toBeNull();
  });
});

describe("notTrainingNote", () => {
  it("singular, plural e nada quando todos treinam", () => {
    expect(notTrainingNote(0)).toBeNull();
    expect(notTrainingNote(1)).toMatch(
      /^1 aluno inativo, cancelado ou arquivado continua matriculado/,
    );
    expect(notTrainingNote(3)).toMatch(/^3 alunos inativos, cancelados ou arquivados continuam/);
  });
});

describe("toEnrollListItems", () => {
  it("leva para o navegador só o que a lista mostra (sem o id da matrícula)", () => {
    const enrollment = {
      enrollmentId: "eeeeeeee-0000-4000-8000-000000000001",
      studentId: "aaaaaaaa-0000-4000-8000-000000000001",
      fullName: "Ana Almeida (fictício)",
      registrationNumber: 2,
      studentStatus: "active" as const,
      archived: false,
      startsOn: "2026-12-03",
      age: 30,
      outOfAgeRange: false,
    };
    const [item] = toEnrollListItems("kids", [enrollment], new Map([["kids", [new Map()]]]));
    expect(item).toStrictEqual({
      studentId: "aaaaaaaa-0000-4000-8000-000000000001",
      fullName: "Ana Almeida (fictício)",
      registrationNumber: 2,
      studentStatus: "active",
      archived: false,
      startsOn: "2026-12-03",
      age: 30,
      outOfAgeRange: false,
      rollMark: "unmarked",
    });
    expect(item).not.toHaveProperty("enrollmentId");
  });
});

describe("unenrollDescription", () => {
  it("só fala da falta de quem a leva: o afastado e quem parou, não", () => {
    expect(unenrollDescription("Ana", null)).toBe(
      "Ana sai da turma depois de hoje e ainda aparece na chamada de hoje.",
    );
    const all = ["experimental", "active", "on_leave", "inactive", "cancelled"] as const;
    expect(all.filter(takesAbsence)).toEqual(["experimental", "active"]);
  });
  it("fala do aluno pelo nome, sem pronome de gênero", () => {
    const text = unenrollDescription("Ana Almeida (fictício)", "unmarked");
    expect(text).toBe(
      "Ana Almeida (fictício) sai da turma depois de hoje e ainda aparece na chamada de hoje. Se a chamada fechar assim, conta falta: antes de fechar, marque Justificada.",
    );
    expect(text).not.toMatch(/\b(ele|ela|o inclui|a inclui)\b/i);
  });
  it("já marcado na chamada de hoje, não manda marcar Justificada: a presença fica", () => {
    expect(unenrollDescription("William", "present")).toBe(
      "William sai da turma depois de hoje e ainda aparece na chamada de hoje. A presença de hoje fica.",
    );
    expect(unenrollDescription("William", "excused")).toBe(
      "William sai da turma depois de hoje e ainda aparece na chamada de hoje. A marcação de hoje fica.",
    );
  });
  it("a marcação de hoje: sem chamada aberta, nenhuma; em duas, vale a que ainda pode dar falta", () => {
    const rolls = new Map([["kids", [new Map([["ana", "present" as const]])]]]);
    expect(rollMarkOf(rolls, "kids", "ana", "active")).toBe("present");
    expect(rollMarkOf(rolls, "kids", "bia", "active")).toBe("unmarked");
    // O afastado não leva falta ao fechar.
    expect(rollMarkOf(rolls, "kids", "bia", "on_leave")).toBeNull();
    expect(rollMarkOf(rolls, "adulto", "ana", "active")).toBeNull();
    rolls.get("kids")!.push(new Map());
    expect(rollMarkOf(rolls, "kids", "ana", "active")).toBe("unmarked");
  });
});
