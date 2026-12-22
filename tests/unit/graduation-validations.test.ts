import { describe, expect, it } from "vitest";

import {
  approveGraduationSchema,
  beltSystemRulesSchema,
  confirmStartingBeltSchema,
  GRADUATION_LIMITS,
  startingBeltRowsSchema,
  voidGraduationSchema,
} from "@/lib/validations/graduation";

const LEVEL = "11111111-0000-4000-8000-000000000001";

describe("approveGraduationSchema", () => {
  const base = {
    levelId: LEVEL,
    degree: "0",
    graduatedOn: "2026-12-18",
    notes: "",
    justification: "",
  };
  it("aceita o mínimo e converte vazios em null", () => {
    const r = approveGraduationSchema.parse(base);
    expect(r).toMatchObject({ degree: 0, exceptions: [], notes: null, justification: null });
  });
  it("justificativa de 10 a 500", () => {
    expect(approveGraduationSchema.safeParse({ ...base, justification: "curta" }).success).toBe(
      false,
    );
    expect(
      approveGraduationSchema.safeParse({ ...base, justification: "x".repeat(501) }).success,
    ).toBe(false);
    expect(
      approveGraduationSchema.safeParse({
        ...base,
        justification: "Campeão estadual com 20 aulas.",
      }).success,
    ).toBe(true);
  });
  it("exceções da lista fechada, sem repetição", () => {
    expect(
      approveGraduationSchema.safeParse({ ...base, exceptions: ["world_champion"] }).success,
    ).toBe(true);
    expect(approveGraduationSchema.safeParse({ ...base, exceptions: ["inventada"] }).success).toBe(
      false,
    );
    expect(
      approveGraduationSchema.safeParse({
        ...base,
        exceptions: ["world_champion", "world_champion"],
      }).success,
    ).toBe(false);
  });
  it("data real e grau no limite", () => {
    expect(approveGraduationSchema.safeParse({ ...base, graduatedOn: "2026-02-30" }).success).toBe(
      false,
    );
    expect(approveGraduationSchema.safeParse({ ...base, degree: "11" }).success).toBe(false);
    expect(approveGraduationSchema.safeParse({ ...base, levelId: "nao-e-uuid" }).success).toBe(
      false,
    );
  });
});

describe("confirmStartingBeltSchema", () => {
  const base = {
    levelId: LEVEL,
    degree: "2",
    beltSince: "2024-03-01",
    degreeSince: "",
    priorKidsBelt: "",
    notes: "",
    justification: "",
  };
  it("último grau opcional e faixa infantil anterior opcional", () => {
    expect(confirmStartingBeltSchema.parse(base)).toMatchObject({
      degreeSince: null,
      priorKidsBelt: null,
    });
  });
  it("último grau não pode ser antes da entrada na faixa", () => {
    expect(
      confirmStartingBeltSchema.safeParse({ ...base, degreeSince: "2024-01-01" }).success,
    ).toBe(false);
  });
  it("faixa infantil anterior só infantil e não branca", () => {
    expect(confirmStartingBeltSchema.safeParse({ ...base, priorKidsBelt: "orange" }).success).toBe(
      true,
    );
    expect(confirmStartingBeltSchema.safeParse({ ...base, priorKidsBelt: "white" }).success).toBe(
      false,
    );
    expect(confirmStartingBeltSchema.safeParse({ ...base, priorKidsBelt: "blue" }).success).toBe(
      false,
    );
  });
});

describe("voidGraduationSchema", () => {
  it("motivo de 10 a 300", () => {
    expect(voidGraduationSchema.safeParse({ reason: "engano" }).success).toBe(false);
    expect(voidGraduationSchema.safeParse({ reason: "Lançado na aluna errada." }).success).toBe(
      true,
    );
    expect(voidGraduationSchema.safeParse({ reason: "x".repeat(301) }).success).toBe(false);
  });
});

describe("beltSystemRulesSchema: JSON estrito, como save_belt_system", () => {
  const level = {
    level_id: LEVEL,
    active: true,
    max_degrees: 4,
    min_months_in_belt: null,
    degree_min_months: 6,
    belt_min_classes: null,
    degree_min_classes: "30",
    require_all_degrees: false,
  };
  it("aceita números, texto de dígitos e null", () => {
    expect(beltSystemRulesSchema.parse([level])[0]).toMatchObject({
      degree_min_classes: 30,
      min_months_in_belt: null,
    });
  });
  it("recusa chave a mais, número negativo, fração e repetição", () => {
    expect(beltSystemRulesSchema.safeParse([{ ...level, extra: 1 }]).success).toBe(false);
    expect(beltSystemRulesSchema.safeParse([{ ...level, degree_min_months: -1 }]).success).toBe(
      false,
    );
    expect(beltSystemRulesSchema.safeParse([{ ...level, degree_min_months: 1.5 }]).success).toBe(
      false,
    );
    expect(beltSystemRulesSchema.safeParse([level, level]).success).toBe(false);
    expect(beltSystemRulesSchema.safeParse([{ ...level, degree_min_months: 241 }]).success).toBe(
      false,
    );
  });
});

describe("startingBeltRowsSchema (Conferir faixas)", () => {
  const student = (n: number) => `44444444-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const base = {
    student_id: student(1),
    level_id: LEVEL,
    degree: 2,
    belt_since: "2024-03-01",
    degree_since: "2025-06-01" as string | null,
  };
  const ok = (rows: unknown) => startingBeltRowsSchema.safeParse(rows).success;
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...base, student_id: student(i + 1) }));

  it("de 1 a 50 alunos, sem repetir", () => {
    expect(ok(many(1))).toBe(true);
    expect(ok(many(GRADUATION_LIMITS.startingBeltsMax))).toBe(true);
    expect(ok(many(GRADUATION_LIMITS.startingBeltsMax + 1))).toBe(false);
    expect(ok([])).toBe(false);
    expect(ok([base, base])).toBe(false);
    for (const notList of [null, undefined, "", {}, base]) expect(ok(notList)).toBe(false);
  });

  it("a data de entrada na faixa é obrigatória e real; a do grau pode faltar", () => {
    expect(ok([{ ...base, degree_since: null }])).toBe(true);
    for (const belt_since of ["", null, "2026-02-30", "01/03/2024"])
      expect(ok([{ ...base, belt_since }])).toBe(false);
    for (const degree_since of ["", "2026-02-30"])
      expect(ok([{ ...base, degree_since }])).toBe(false);
    expect(ok([{ ...base, degree_since: "2024-02-28" }])).toBe(false);
    expect(ok([{ ...base, degree_since: "2024-03-01" }])).toBe(true);
  });

  it("ids e grau na forma certa, e nenhuma chave a mais (nem academy_id, nem justificativa)", () => {
    for (const bad of [
      { student_id: "1" },
      { level_id: null },
      { degree: "2" },
      { degree: -1 },
      { degree: 1.5 },
      { degree: 11 },
      { academy_id: student(9) },
      { justification: "Conferido com o mestre dele." },
    ])
      expect(ok([{ ...base, ...bad }])).toBe(false);
  });
});
