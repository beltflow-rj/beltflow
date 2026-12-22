import { describe, expect, it } from "vitest";

import {
  CLASS_FORM_FIELDS,
  classErrorKey,
  classFormDefaults,
  classValidationError,
  classVersion,
  submittedClassVersion,
} from "@/lib/classes/form-data";
import { classSchema } from "@/lib/validations/classes";

const INSTRUCTOR = "cccccccc-0000-4000-8000-000000000001";

function values(over: Record<string, string> = {}): Record<string, string> {
  return {
    name: "Adulto",
    audience: "adults",
    minAge: "",
    maxAge: "",
    defaultInstructorId: "",
    capacity: "",
    schedules: "[]",
    ...over,
  };
}

describe("campos do formulário de turma", () => {
  it("CLASS_FORM_FIELDS são exatamente os campos do classSchema", () => {
    expect([...CLASS_FORM_FIELDS].sort()).toEqual(Object.keys(classSchema.shape).sort());
  });
});

describe("classValidationError", () => {
  it("erro de horário vai para a linha da grade ('schedules.1.startsAt')", () => {
    const form = values({
      name: "A",
      schedules: JSON.stringify([
        { weekday: 1, startsAt: "19:00", durationMinutes: 90 },
        { weekday: 1, startsAt: "19:00", durationMinutes: 60 },
        { weekday: 9, startsAt: "25:00", durationMinutes: 5 },
      ]),
    });
    const result = classSchema.safeParse(form);
    expect(result.success).toBe(false);
    if (result.success) return;
    const state = classValidationError(result.error, form);
    expect(state.status).toBe("error");
    expect(state.message).toBe("Revise os campos destacados.");
    expect(state.values).toBe(form);
    expect(Object.keys(state.fieldErrors ?? {}).sort()).toEqual(
      [
        "name",
        "schedules.1.startsAt",
        "schedules.2.durationMinutes",
        "schedules.2.startsAt",
        "schedules.2.weekday",
      ].sort(),
    );
    expect(state.fieldErrors?.["schedules.1.startsAt"]?.[0]).toContain("aparece duas vezes");
  });

  it("grade que não é lista fica em 'schedules'", () => {
    const form = values({ schedules: "" });
    const result = classSchema.safeParse(form);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(Object.keys(classValidationError(result.error, form).fieldErrors ?? {})).toEqual([
      "schedules",
    ]);
  });

  it("classErrorKey: caminho inteiro só dentro da grade", () => {
    expect(classErrorKey(["schedules", 0, "weekday"])).toBe("schedules.0.weekday");
    expect(classErrorKey(["schedules", 3])).toBe("schedules.3");
    expect(classErrorKey(["schedules"])).toBe("schedules");
    expect(classErrorKey(["maxAge"])).toBe("maxAge");
    expect(classErrorKey([])).toBe("form");
  });
});

const source = {
  name: "Kids — 6 a 11 anos",
  audience: "kids" as const,
  minAge: 6,
  maxAge: 11,
  capacity: null,
  defaultInstructor: { id: INSTRUCTOR, active: true },
  schedules: [
    { weekday: 2, startTime: "17:30", durationMinutes: 60 },
    { weekday: 4, startTime: "17:30", durationMinutes: 60 },
  ],
};

describe("classVersion: a turma mudou depois que a tela abriu?", () => {
  it("cada coisa que save_class regrava muda o texto", () => {
    const [tuesday, thursday] = source.schedules;
    const changed: Partial<Parameters<typeof classVersion>[0]>[] = [
      { name: "Kids" },
      { audience: "all" },
      { minAge: 5 },
      { minAge: null },
      { maxAge: 12 },
      { capacity: 11 },
      { defaultInstructor: null },
      { defaultInstructor: { id: INSTRUCTOR.replace(/1$/, "2"), active: true } },
      // O horário que outra pessoa incluiu, tirou, mudou de hora ou de duração.
      { schedules: [...source.schedules, { weekday: 6, startTime: "10:00", durationMinutes: 60 }] },
      { schedules: [tuesday!] },
      { schedules: [tuesday!, { ...thursday!, startTime: "18:00" }] },
      { schedules: [tuesday!, { ...thursday!, durationMinutes: 90 }] },
      { schedules: [] },
    ];
    const versions = changed.map((over) => classVersion({ ...source, ...over }));
    expect(new Set([classVersion(source), ...versions]).size).toBe(changed.length + 1);
  });

  it("não muda com a ordem da grade, nem com o professor que ficou inativo", () => {
    expect(classVersion({ ...source, schedules: source.schedules.toReversed() })).toBe(
      classVersion(source),
    );
    expect(classVersion({ ...source, defaultInstructor: { id: INSTRUCTOR, active: false } })).toBe(
      classVersion(source),
    );
  });

  it("o formulário salvo sem mudança dá o mesmo texto da turma lida", () => {
    for (const cls of [
      source,
      { ...source, defaultInstructor: null, minAge: null, capacity: 20 },
    ]) {
      const { values: v } = classFormDefaults(cls);
      const sent = classSchema.parse({ ...v, schedules: JSON.stringify(v.schedules) });
      expect(submittedClassVersion(sent)).toBe(classVersion(cls));
    }
  });
});

describe("classFormDefaults", () => {
  it("vira texto para os inputs, e a grade no formato do schema", () => {
    const { values: v, inactiveDefaultInstructor } = classFormDefaults(source);
    expect(inactiveDefaultInstructor).toBe(false);
    expect(v).toEqual({
      name: "Kids — 6 a 11 anos",
      audience: "kids",
      minAge: "6",
      maxAge: "11",
      defaultInstructorId: INSTRUCTOR,
      capacity: "",
      schedules: [
        { weekday: "2", startsAt: "17:30", durationMinutes: "60" },
        { weekday: "4", startsAt: "17:30", durationMinutes: "60" },
      ],
    });
    // O que o formulário manda volta a passar no schema sem mudança.
    const parsed = classSchema.parse({ ...v, schedules: JSON.stringify(v.schedules) });
    expect(parsed.schedules).toEqual([
      { weekday: 2, startsAt: "17:30", durationMinutes: 60 },
      { weekday: 4, startsAt: "17:30", durationMinutes: 60 },
    ]);
  });

  it("professor padrão inativo nunca entra no select: campo vazio e aviso ligado", () => {
    const { values: v, inactiveDefaultInstructor } = classFormDefaults({
      ...source,
      defaultInstructor: { id: INSTRUCTOR, active: false },
    });
    expect(v.defaultInstructorId).toBe("");
    expect(inactiveDefaultInstructor).toBe(true);
  });

  it("sem professor padrão: vazio e sem aviso", () => {
    const { values: v, inactiveDefaultInstructor } = classFormDefaults({
      ...source,
      defaultInstructor: null,
    });
    expect(v.defaultInstructorId).toBe("");
    expect(inactiveDefaultInstructor).toBe(false);
  });
});
