import { describe, expect, it } from "vitest";

import {
  approveGraduationSchema,
  beltSystemRulesSchema,
  confirmStartingBeltSchema,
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
