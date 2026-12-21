import { describe, expect, it } from "vitest";

import { ENROLLMENT_BACKDATE_DAYS, enrollmentStartRange } from "@/lib/classes/domain";
import { enrollStudentSchema } from "@/lib/validations/classes";

// Sprint 10c (A1, D-10c-1): "A partir de" da matrícula na turma. O banco confere tudo de novo
// (supabase/tests/database/46_enrollment_backdate.sql); aqui, o intervalo da tela e o schema.

const CLASS_ID = "8f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
const STUDENT_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("enrollmentStartRange", () => {
  it("vai de hoje menos 30 dias até hoje", () => {
    expect(ENROLLMENT_BACKDATE_DAYS).toBe(30);
    expect(enrollmentStartRange("2026-12-21")).toEqual({ min: "2026-11-21", max: "2026-12-21" });
  });

  it("atravessa o mês e o ano", () => {
    expect(enrollmentStartRange("2027-01-10")).toEqual({ min: "2026-12-11", max: "2027-01-10" });
  });

  it("nunca começa antes da matrícula do aluno na academia", () => {
    expect(enrollmentStartRange("2026-12-21", "2026-12-15")).toEqual({
      min: "2026-12-15",
      max: "2026-12-21",
    });
  });

  it("matrícula na academia mais antiga que 30 dias não muda o intervalo", () => {
    expect(enrollmentStartRange("2026-12-21", "2025-03-01").min).toBe("2026-11-21");
  });

  it("matrícula na academia no futuro deixa só hoje", () => {
    expect(enrollmentStartRange("2026-12-21", "2026-12-30")).toEqual({
      min: "2026-12-21",
      max: "2026-12-21",
    });
  });
});

describe("enrollStudentSchema", () => {
  const base = { classId: CLASS_ID, studentId: STUDENT_ID };

  it("aceita sem a data, com a data vazia e com uma data do calendário", () => {
    expect(enrollStudentSchema.safeParse(base).success).toBe(true);
    expect(enrollStudentSchema.safeParse({ ...base, startsOn: "" }).success).toBe(true);
    expect(enrollStudentSchema.safeParse({ ...base, startsOn: "2026-12-14" }).success).toBe(true);
  });

  it("recusa data fora do calendário ou em outro formato", () => {
    for (const startsOn of ["2026-02-30", "14/12/2026", "2026-12-1", "hoje"]) {
      expect(enrollStudentSchema.safeParse({ ...base, startsOn }).success).toBe(false);
    }
  });
});
