import { type AttendanceStatus, formatAgeRange } from "@/lib/classes/domain";
import { formatStudentCount } from "@/lib/classes/format";
import type { SlotInstructor } from "@/lib/classes/slots";
import type { StudentStatus } from "@/lib/students/domain";

// Textos das telas de turmas (lista, página da turma e matrícula), sem React. Testados em
// tests/unit/classes-ui-class-view.test.ts. Sem ponto médio como separador (regra da marca).

/** 0 → "Nenhuma turma"; 1 → "1 turma"; 3 → "3 turmas". */
export function formatClassCount(count: number): string {
  if (count === 0) return "Nenhuma turma";
  return count === 1 ? "1 turma" : `${count} turmas`;
}

/**
 * Alunos da turma, com a capacidade quando existe (só informativa, D-S3-8): "12 alunos" ou
 * "12 de 30 alunos". Passar da capacidade não é erro: "32 de 30 alunos".
 */
export function formatEnrollmentCount(enrolled: number, capacity: number | null): string {
  if (capacity === null) return formatStudentCount(enrolled);
  return `${enrolled} de ${capacity} ${capacity === 1 ? "aluno" : "alunos"}`;
}

/**
 * Aviso de faixa etária (D-S3-6: só aviso, a matrícula é permitida):
 * "Fora da faixa etária da turma (6 a 11 anos)." ou "(a partir de 16 anos)". null quando a turma
 * não tem faixa.
 */
export function ageRangeWarning(minAge: number | null, maxAge: number | null): string | null {
  const range = formatAgeRange(minAge, maxAge);
  if (!range) return null;
  return `Fora da faixa etária da turma (${range.charAt(0).toLocaleLowerCase("pt-BR")}${range.slice(1)}).`;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Marcações de uma aula na lista "Últimas aulas": "9 presentes, 1 falta, 2 justificadas". Só o
 * que existe aparece; sem nenhuma marcação, "Nenhuma marcação".
 */
export function formatSessionCounts(counts: {
  present: number;
  absent: number;
  excused: number;
}): string {
  const parts = [
    counts.present > 0 ? plural(counts.present, "presente", "presentes") : null,
    counts.absent > 0 ? plural(counts.absent, "falta", "faltas") : null,
    counts.excused > 0 ? plural(counts.excused, "justificada", "justificadas") : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(", ") : "Nenhuma marcação";
}

/** Nome do professor, avisando quando o cadastro está inativo: "Ana Souza (inativo)". */
export function instructorName(instructor: SlotInstructor | null): string | null {
  if (!instructor) return null;
  return instructor.active ? instructor.fullName : `${instructor.fullName} (inativo)`;
}

/**
 * Nota sobre matrículas que não treinam (aluno inativo, cancelado ou arquivado): continuam na
 * lista até alguém encerrar a matrícula, mas não entram na chamada nem na contagem da turma.
 */
export function notTrainingNote(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? "1 aluno inativo, cancelado ou arquivado continua matriculado, mas não entra na chamada nem na contagem da turma."
    : `${count} alunos inativos, cancelados ou arquivados continuam matriculados, mas não entram na chamada nem na contagem da turma.`;
}

/** O que a lista "Alunos matriculados" mostra de cada matrícula aberta. */
export type EnrollListItem = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  studentStatus: StudentStatus;
  archived: boolean;
  /** Início da matrícula (AAAA-MM-DD). */
  startsOn: string;
  /** Idade hoje, no fuso da academia. */
  age: number;
  outOfAgeRange: boolean;
  /** O aluno na chamada aberta de hoje (rollMarkOf), para a confirmação de remover. */
  rollMark: RollMark | null;
  /** Até quando ele está fora por ausência combinada (AAAA-MM-DD); só vem quando há. */
  awayUntil?: string;
};

/**
 * Matrículas da turma (ClassEnrollment do DAL) → só os campos que a lista usa. Os props de um
 * componente de cliente vão inteiros para o navegador: o id da matrícula, por exemplo, não vai.
 */
export function toEnrollListItems(
  classId: string,
  enrollments: readonly Omit<EnrollListItem, "rollMark" | "awayUntil">[],
  rolls: OpenRolls,
  away: ReadonlyMap<string, string> = new Map(),
): EnrollListItem[] {
  return enrollments.map((e) => ({
    studentId: e.studentId,
    fullName: e.fullName,
    registrationNumber: e.registrationNumber,
    studentStatus: e.studentStatus,
    archived: e.archived,
    startsOn: e.startsOn,
    age: e.age,
    outOfAgeRange: e.outOfAgeRange,
    rollMark: e.archived ? null : rollMarkOf(rolls, classId, e.studentId, e.studentStatus),
    ...(!e.archived && away.has(e.studentId) ? { awayUntil: away.get(e.studentId) } : {}),
  }));
}

/** As marcações das chamadas abertas de um dia, por turma: o aluno e o que está marcado (openRollsOn). */
export type OpenRolls = ReadonlyMap<string, readonly ReadonlyMap<string, AttendanceStatus>[]>;

/** O aluno na chamada aberta de hoje da turma: a marcação dele, ou "unmarked" se ela fechar com falta para ele. */
export type RollMark = AttendanceStatus | "unmarked";

/** null: a turma não tem chamada aberta hoje, ou o aluno não leva falta quando ela fechar. */
export function rollMarkOf(
  rolls: OpenRolls,
  classId: string,
  studentId: string,
  status: StudentStatus,
): RollMark | null {
  const marks = (rolls.get(classId) ?? []).map((roll) => roll.get(studentId));
  if (marks.includes(undefined)) return takesAbsence(status) ? "unmarked" : null;
  return marks[0] ?? null;
}

/**
 * Confirmação de "Remover da turma", pelo nome (sem "ele" ou "ela"): a matrícula termina hoje, então o aluno ainda está
 * na chamada de hoje. Só quem está sem marcação na chamada aberta leva falta quando ela fecha; quem já está marcado fica
 * como está, e mandar marcar Justificada apagaria uma presença.
 */
export function unenrollDescription(fullName: string, mark: RollMark | null): string {
  const leaves = `${fullName} sai da turma depois de hoje e ainda aparece na chamada de hoje.`;
  if (mark === null) return leaves;
  if (mark === "unmarked")
    return `${leaves} Se a chamada fechar assim, conta falta: antes de fechar, marque Justificada.`;
  return `${leaves} ${mark === "present" ? "A presença" : "A marcação"} de hoje fica.`;
}

/** Quem leva falta ao fechar a chamada sem marcação: o afastado e quem parou, não (close_session). */
export const takesAbsence = (status: StudentStatus): boolean =>
  status === "active" || status === "experimental";
