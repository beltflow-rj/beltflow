import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ageRangeWarning,
  attendanceEmptyText,
  ATTENDANCE_PERIOD_LABEL,
  ENROLLABLE_STUDENT_STATUSES,
  enrollmentControls,
  formatEnrolledSince,
  formatSessionDay,
  hasAttendanceMarks,
  noEnrollOptionsText,
} from "@/app/app/[academySlug]/students/[studentId]/student-classes";
import type { AcademyRole } from "@/lib/permissions/roles";
import type { StudentStatus } from "@/lib/students/domain";

// Seções "Turmas" e "Frequência" da ficha do aluno (Sprint 03): o que a tela oferece a cada
// papel e os textos que ela mostra.

const STAFF: AcademyRole[] = ["owner", "admin", "instructor"];
const ALL_STATUSES: StudentStatus[] = [
  "experimental",
  "active",
  "on_leave",
  "inactive",
  "cancelled",
];

/**
 * Corpo da versão em vigor de uma RPC: a última definição nas migrations, em ordem (uma
 * migration nova pode recriar a função). Sem comentários, para não casar SQL comentado.
 */
function rpcBody(name: string): string {
  const dir = join(process.cwd(), "supabase", "migrations");
  const sql = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => readFileSync(join(dir, file), "utf8").replace(/--[^\n]*/g, ""))
    .join("\n");
  const pattern = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`,
    "gi",
  );
  const body = [...sql.matchAll(pattern)].at(-1)?.[1];
  if (body === undefined) throw new Error(`A função public.${name} não está nas migrations.`);
  return body;
}

describe("enrollmentControls", () => {
  it("dono, admin e professor matriculam e removem aluno que pode treinar (D-S3-2)", () => {
    for (const role of STAFF) {
      for (const status of ["experimental", "active", "on_leave"] as const) {
        expect(enrollmentControls(role, { status, archived: false })).toEqual({
          canEnroll: true,
          canUnenroll: true,
          blockedReason: null,
        });
      }
    }
  });

  it("aluno inativo ou cancelado: só Remover, com o motivo de não matricular", () => {
    for (const role of STAFF) {
      expect(enrollmentControls(role, { status: "inactive", archived: false })).toEqual({
        canEnroll: false,
        canUnenroll: true,
        blockedReason: "Aluno inativo não pode ser matriculado em turma.",
      });
      expect(enrollmentControls(role, { status: "cancelled", archived: false })).toEqual({
        canEnroll: false,
        canUnenroll: true,
        blockedReason: "Aluno cancelado não pode ser matriculado em turma.",
      });
    }
  });

  it("aluno arquivado: nenhuma ação de matrícula, em qualquer status", () => {
    for (const role of STAFF) {
      for (const status of ALL_STATUSES) {
        expect(enrollmentControls(role, { status, archived: true })).toEqual({
          canEnroll: false,
          canUnenroll: false,
          blockedReason: "Aluno arquivado não pode ser matriculado em turma.",
        });
      }
    }
  });

  it("financeiro só consulta: nada oferecido e nenhum aviso", () => {
    for (const status of ALL_STATUSES) {
      for (const archived of [false, true]) {
        expect(enrollmentControls("financial", { status, archived })).toEqual({
          canEnroll: false,
          canUnenroll: false,
          blockedReason: null,
        });
      }
    }
  });

  it("espelha enroll_student: experimental, ativo e trancado", () => {
    expect([...ENROLLABLE_STUDENT_STATUSES].sort()).toEqual(["active", "experimental", "on_leave"]);
    const found = /status\s+not\s+in\s*\(([^)]*)\)/i.exec(rpcBody("enroll_student"));
    if (!found?.[1]) throw new Error("enroll_student não confere mais o status do aluno.");
    const accepted = [...found[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    expect(accepted.sort()).toEqual([...ENROLLABLE_STUDENT_STATUSES].sort());
  });

  it("Remover para aluno inativo ou cancelado: unenroll_student não olha o status do aluno", () => {
    const body = rpcBody("unenroll_student");
    expect(body).toMatch(/raise\s+exception\s+'not_enrolled'/i);
    expect(body).not.toMatch(/student_not_eligible|archived_at/i);
  });
});

describe("ageRangeWarning", () => {
  it("faixa completa", () => {
    expect(ageRangeWarning(6, 11)).toBe("Fora da faixa etária da turma (6 a 11 anos).");
  });

  it("só mínima ou só máxima: em minúscula no meio da frase", () => {
    expect(ageRangeWarning(16, null)).toBe("Fora da faixa etária da turma (a partir de 16 anos).");
    expect(ageRangeWarning(null, 5)).toBe("Fora da faixa etária da turma (até 5 anos).");
  });

  it("idade única e singular", () => {
    expect(ageRangeWarning(1, 1)).toBe("Fora da faixa etária da turma (1 ano).");
    expect(ageRangeWarning(7, 7)).toBe("Fora da faixa etária da turma (7 anos).");
  });

  it("turma sem faixa não tem aviso", () => {
    expect(ageRangeWarning(null, null)).toBeNull();
  });
});

describe("textos da seção Turmas", () => {
  it("formatEnrolledSince", () => {
    expect(formatEnrolledSince("2026-12-03")).toBe("Na turma desde 03/12/2026");
  });

  it("noEnrollOptionsText: já está em todas ou não há turma ativa", () => {
    expect(noEnrollOptionsText([{ classArchived: false }])).toBe(
      "O aluno já está em todas as turmas ativas.",
    );
    expect(noEnrollOptionsText([{ classArchived: true }, { classArchived: false }])).toBe(
      "O aluno já está em todas as turmas ativas.",
    );
    // Só matrícula em turma arquivada (ou nenhuma): a academia não tem turma ativa.
    expect(noEnrollOptionsText([{ classArchived: true }])).toBe(
      "Nenhuma turma ativa para matricular.",
    );
    expect(noEnrollOptionsText([])).toBe("Nenhuma turma ativa para matricular.");
  });
});

describe("textos da seção Frequência", () => {
  it("período de 30 dias", () => {
    expect(ATTENDANCE_PERIOD_LABEL).toBe("nos últimos 30 dias");
  });

  it("sem percentual: sem presença nem falta, inclusive para o financeiro (sem contagens)", () => {
    expect(attendanceEmptyText({ present: 0, absent: 0, excused: 0 })).toBe(
      "Nenhuma presença ou falta em chamada fechada nos últimos 30 dias.",
    );
    expect(attendanceEmptyText(null)).toBe(
      "Nenhuma presença ou falta em chamada fechada nos últimos 30 dias.",
    );
  });

  it("só falta justificada: a frase não contradiz as contagens mostradas", () => {
    expect(attendanceEmptyText({ present: 0, absent: 0, excused: 1 })).toBe(
      "Só falta justificada nos últimos 30 dias.",
    );
    expect(attendanceEmptyText({ present: 0, absent: 0, excused: 3 })).toBe(
      "Só falta justificada nos últimos 30 dias.",
    );
  });

  it("hasAttendanceMarks: contagens só aparecem com alguma marcação", () => {
    expect(hasAttendanceMarks({ present: 0, absent: 0, excused: 0 })).toBe(false);
    expect(hasAttendanceMarks({ present: 1, absent: 0, excused: 0 })).toBe(true);
    expect(hasAttendanceMarks({ present: 0, absent: 2, excused: 0 })).toBe(true);
    expect(hasAttendanceMarks({ present: 0, absent: 0, excused: 1 })).toBe(true);
  });

  it("formatSessionDay: dia da semana da data local, sem fuso; sem o ano quando é o de hoje", () => {
    expect(formatSessionDay("2026-12-17", "2026-12-18")).toBe("Qui, 17/12");
    expect(formatSessionDay("2026-12-20", "2026-12-20")).toBe("Dom, 20/12");
    expect(formatSessionDay("2025-12-29", "2026-01-04")).toBe("Seg, 29/12/2025");
    expect(formatSessionDay("2027-01-04", "2027-01-04")).toBe("Seg, 04/01");
    expect(() => formatSessionDay("2026-02-30", "2026-12-18")).toThrow(RangeError);
  });
});
