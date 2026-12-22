import {
  ATTENDANCE_RATE_DAYS,
  type AttendanceCounts,
  formatAgeRange,
  WEEKDAY_SHORT_LABELS,
  weekdayOf,
} from "@/lib/classes/domain";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { formatDateBR, STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";

// Regras de exibição das seções "Turmas" e "Frequência" da ficha do aluno (Sprint 03). Sem
// dependência de servidor: a página (servidor) e a seção de turmas (cliente) usam as mesmas
// funções. Testado em tests/unit/student-classes-view.test.ts. O banco continua sendo a
// autoridade: isto só decide o que a tela oferece e como escreve.

/**
 * Turma em que o aluno está matriculado (listStudentEnrollments), só com o que a tela usa. A
 * turma identifica a linha (uma matrícula aberta por aluno e turma): o id da matrícula não vai ao
 * navegador.
 */
export type EnrolledClass = {
  classId: string;
  className: string;
  classArchived: boolean;
  /** Início da matrícula (AAAA-MM-DD, data local da academia). */
  startsOn: string;
};

/** Turma oferecida em "Matricular em turma" (listEnrollableClasses). */
export type EnrollOption = {
  id: string;
  name: string;
  minAge: number | null;
  maxAge: number | null;
  /** O aluno está fora da faixa etária da turma hoje (só aviso, D-S3-6). */
  outOfAgeRange: boolean;
};

/** Status que enroll_student aceita; os outros dão student_not_eligible (espelho do banco). */
export const ENROLLABLE_STUDENT_STATUSES = [
  "experimental",
  "active",
  "on_leave",
] as const satisfies readonly StudentStatus[];

export type EnrollmentControls = {
  /** Mostrar "Matricular em turma". */
  canEnroll: boolean;
  /** Mostrar "Remover" em cada turma (unenroll_student não olha o status do aluno). */
  canUnenroll: boolean;
  /**
   * Por que "Matricular em turma" não aparece para quem matricula (aluno arquivado, inativo ou
   * cancelado). null quando aparece ou quando o papel não matricula (o financeiro só consulta).
   */
  blockedReason: string | null;
};

/** O que a seção "Turmas" oferece ao papel para este aluno (can.manageEnrollments + o aluno). */
export function enrollmentControls(
  role: AcademyRole,
  student: { status: StudentStatus; archived: boolean },
): EnrollmentControls {
  if (!can.manageEnrollments(role)) {
    return { canEnroll: false, canUnenroll: false, blockedReason: null };
  }
  // Aluno arquivado não tem ação de matrícula nenhuma: a ficha é só histórico.
  if (student.archived) {
    return {
      canEnroll: false,
      canUnenroll: false,
      blockedReason: "Aluno arquivado não pode ser matriculado em turma.",
    };
  }
  const eligible = (ENROLLABLE_STUDENT_STATUSES as readonly StudentStatus[]).includes(
    student.status,
  );
  return {
    canEnroll: eligible,
    canUnenroll: true,
    blockedReason: eligible
      ? null
      : `Aluno ${STUDENT_STATUS_LABELS[student.status].toLocaleLowerCase("pt-BR")} não pode ser matriculado em turma.`,
  };
}

/**
 * Aviso de faixa etária ao escolher a turma (só aviso: a matrícula é permitida, D-S3-6):
 * "Fora da faixa etária da turma (6 a 11 anos)." No meio da frase a faixa começa em minúscula
 * ("(a partir de 16 anos)"). null quando a turma não tem faixa.
 */
export function ageRangeWarning(minAge: number | null, maxAge: number | null): string | null {
  const range = formatAgeRange(minAge, maxAge);
  if (!range) return null;
  return `Fora da faixa etária da turma (${range.charAt(0).toLocaleLowerCase("pt-BR")}${range.slice(1)}).`;
}

/** "2026-12-03" → "Na turma desde 03/12/2026". */
export function formatEnrolledSince(startsOn: string): string {
  return `Na turma desde ${formatDateBR(startsOn)}`;
}

/**
 * Nada para oferecer em "Matricular em turma": o aluno já está em todas as turmas ativas, ou a
 * academia não tem turma ativa. As opções são as turmas ativas sem matrícula aberta do aluno;
 * se ele tem matrícula numa turma ativa e a lista ficou vazia, já está em todas.
 */
export function noEnrollOptionsText(enrollments: readonly { classArchived: boolean }[]): string {
  return enrollments.some((e) => !e.classArchived)
    ? "O aluno já está em todas as turmas ativas."
    : "Nenhuma turma ativa para matricular.";
}

/** Rótulo do período da frequência: "nos últimos 30 dias". */
export const ATTENDANCE_PERIOD_LABEL = `nos últimos ${ATTENDANCE_RATE_DAYS} dias`;

/**
 * Texto da frequência quando não há percentual (nenhuma presença nem falta no período). Só conta a
 * chamada fechada, e a frase diz isso: o aluno pode ter marcação numa chamada ainda aberta. Quem vê
 * as contagens e tem só faltas justificadas lê isso, e não a frase geral. O financeiro (counts null) vê só a frase geral (D-S3-10).
 */
export function attendanceEmptyText(counts: AttendanceCounts | null): string {
  if (counts && counts.present + counts.absent === 0 && counts.excused > 0) {
    return `Só falta justificada ${ATTENDANCE_PERIOD_LABEL}.`;
  }
  return `Nenhuma presença ou falta em chamada fechada ${ATTENDANCE_PERIOD_LABEL}.`;
}

/** Há alguma marcação no período? Sem nenhuma, as contagens (todas zero) não aparecem. */
export function hasAttendanceMarks(counts: AttendanceCounts): boolean {
  return counts.present + counts.absent + counts.excused > 0;
}

/**
 * Dia da aula em "Últimas aulas" (data local, sem fuso a aplicar): no ano de hoje, sem o ano
 * ("Qui, 17/12"); de outro ano, com ele ("Seg, 29/12/2025"). Lista de celular: quanto mais
 * curto, menos quebra de linha.
 */
export function formatSessionDay(sessionDate: string, today: string): string {
  const date = formatDateBR(sessionDate);
  const sameYear = sessionDate.slice(0, 4) === today.slice(0, 4);
  return `${WEEKDAY_SHORT_LABELS[weekdayOf(sessionDate)]}, ${sameYear ? date.slice(0, 5) : date}`;
}
