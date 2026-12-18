import { type AttendanceStatus, type SessionStatus } from "@/lib/classes/domain";
import { type AcademyRole, can, canEditSession } from "@/lib/permissions/roles";
import { isMinor, type StudentStatus } from "@/lib/students/domain";

// Lista da chamada de uma aula: quem estava matriculado na data, quem foi marcado e o que cada
// papel pode fazer. Sem dependência de servidor (testado em tests/unit/classes-roll.test.ts).
// O banco é a autoridade: estas regras espelham record_attendance, close_session e cancel_session.

/** Aluno como a chamada precisa (a data de nascimento fica no servidor: só vai o "Menor"). */
export type RollStudentInput = {
  id: string;
  fullName: string;
  registrationNumber: number;
  birthDate: string;
  status: StudentStatus;
  archived: boolean;
};

/** Linha de attendance com o aluno. */
export type RollMarkInput = {
  student: RollStudentInput;
  status: AttendanceStatus;
  dropIn: boolean;
};

/**
 * Marcação como a chamada mostra. Vai para o navegador: só o que a tela usa (quem marcou e quando
 * ficam no banco e na auditoria).
 */
export type RollMark = { status: AttendanceStatus; dropIn: boolean };

export type RollStudent = {
  studentId: string;
  fullName: string;
  registrationNumber: number;
  studentStatus: StudentStatus;
  archived: boolean;
  /** Menor de 18 anos na data da aula. */
  minor: boolean;
  /** Aluno experimental (selo "Experimental"). */
  experimental: boolean;
  /** Marcação gravada, ou null (sem marcação). */
  mark: RollMark | null;
};

export type RollCounts = {
  /** Marcações de cada status, de todos os grupos (avulso conta como presença). */
  present: number;
  absent: number;
  excused: number;
  /** Total de marcações gravadas na aula (qualquer aluno). */
  marked: number;
  /** Tamanho da lista principal (experimental e ativo): quem leva falta ao fechar. */
  rollSize: number;
  /** Alunos da lista principal sem marcação ("Sem marcação"). */
  unmarked: number;
};

export type RollGroups = {
  /** Matriculados na data, não arquivados, experimental ou ativo. */
  main: RollStudent[];
  /** Matriculados na data, não arquivados, afastados (on_leave): grupo "Afastados", recolhido. */
  onLeave: RollStudent[];
  /** Presenças avulsas (sem matrícula na turma na data). Só "Presente" ou "Remover avulso". */
  dropIns: RollStudent[];
  /**
   * Marcados que não estão em nenhum grupo acima: alunos arquivados, inativos ou cancelados
   * DEPOIS da aula (a falta do fechamento, por exemplo). A marcação continua contando na
   * frequência e pode ser corrigida ou apagada (record_attendance aceita, inclusive status null).
   */
  others: RollStudent[];
  counts: RollCounts;
};

const ROLL_STATUSES: readonly StudentStatus[] = ["experimental", "active"];

const byName = (a: RollStudent, b: RollStudent) =>
  a.fullName.localeCompare(b.fullName, "pt-BR", { sensitivity: "base" }) ||
  a.registrationNumber - b.registrationNumber;

function toRollStudent(
  student: RollStudentInput,
  sessionDate: string,
  mark: RollMark | null,
): RollStudent {
  return {
    studentId: student.id,
    fullName: student.fullName,
    registrationNumber: student.registrationNumber,
    studentStatus: student.status,
    archived: student.archived,
    minor: isMinor(student.birthDate, sessionDate),
    experimental: student.status === "experimental",
    mark,
  };
}

/**
 * Monta a chamada. `enrolled` são os alunos com matrícula cobrindo a data da aula (pode repetir o
 * mesmo aluno: rematrícula no mesmo dia sobrepõe matrículas). `marks`, as linhas de attendance.
 * Quem está matriculado e foi marcado como avulso (matriculou-se depois da marcação) fica no grupo
 * da matrícula, com a marcação e o dropIn como estão no banco.
 */
export function buildRoll(input: {
  sessionDate: string;
  enrolled: readonly RollStudentInput[];
  marks: readonly RollMarkInput[];
}): RollGroups {
  const { sessionDate } = input;
  const marks = new Map<string, RollMarkInput>();
  for (const m of input.marks) marks.set(m.student.id, m);
  const toMark = (m: RollMarkInput | undefined): RollMark | null =>
    m ? { status: m.status, dropIn: m.dropIn } : null;

  const main: RollStudent[] = [];
  const onLeave: RollStudent[] = [];
  const placed = new Set<string>();
  for (const student of input.enrolled) {
    if (placed.has(student.id) || student.archived) continue;
    const group = ROLL_STATUSES.includes(student.status)
      ? main
      : student.status === "on_leave"
        ? onLeave
        : null;
    if (!group) continue;
    placed.add(student.id);
    group.push(toRollStudent(student, sessionDate, toMark(marks.get(student.id))));
  }

  const dropIns: RollStudent[] = [];
  const others: RollStudent[] = [];
  for (const m of marks.values()) {
    if (placed.has(m.student.id)) continue;
    (m.dropIn ? dropIns : others).push(toRollStudent(m.student, sessionDate, toMark(m)));
  }

  const counts: RollCounts = {
    present: 0,
    absent: 0,
    excused: 0,
    marked: marks.size,
    rollSize: main.length,
    unmarked: main.filter((s) => !s.mark).length,
  };
  for (const m of marks.values()) counts[m.status] += 1;

  return {
    main: main.sort(byName),
    onLeave: onLeave.sort(byName),
    dropIns: dropIns.sort(byName),
    others: others.sort(byName),
    counts,
  };
}

/**
 * A chamada vazia oferece "Matricular alunos na turma" só quando matricular agora enche esta
 * chamada: quem matricula (can.manageEnrollments), turma não arquivada (a turma arquivada não
 * recebe matrícula), aula não cancelada e aula de hoje (a matrícula vale a partir de hoje, e a
 * chamada lista só quem estava matriculado na data da aula).
 */
export function enrollFromRollAllowed(
  role: AcademyRole,
  roll: {
    classArchived: boolean;
    sessionStatus: SessionStatus;
    sessionDate: string;
    today: string;
  },
): boolean {
  return (
    can.manageEnrollments(role) &&
    !roll.classArchived &&
    roll.sessionStatus !== "cancelled" &&
    roll.sessionDate === roll.today
  );
}

/** Por que a chamada está só leitura (null = editável). */
export type RollReadOnlyReason = "cancelled" | "correction_window_expired" | "forbidden";

export type RollPermissions = {
  /** Registrar e corrigir marcações (record_attendance), incluir avulso. */
  canEdit: boolean;
  /** "Fechar chamada" (close_session): editável e ainda aberta. */
  canClose: boolean;
  /** "Cancelar aula" (cancel_session): editável, aberta e SEM nenhuma marcação. */
  canCancel: boolean;
  /** Trocar o professor (set_session_instructor): mesma regra de canEdit. */
  canChangeInstructor: boolean;
  readOnlyReason: RollReadOnlyReason | null;
};

/**
 * O que o papel pode fazer na chamada agora. Espelho das RPCs: aula cancelada não aceita nada;
 * o professor só mexe até 48 h depois do fim da aula (aberta ou fechada); dono e admin sempre.
 * `markCount` é o total de marcações gravadas (cancelar exige zero).
 */
export function rollPermissions(
  role: AcademyRole,
  session: { startsAt: string | Date; durationMinutes: number; status: SessionStatus },
  markCount: number,
  now: Date = new Date(),
): RollPermissions {
  const canEdit = canEditSession(role, session, now);
  const readOnlyReason: RollReadOnlyReason | null = canEdit
    ? null
    : !can.takeAttendance(role)
      ? "forbidden"
      : session.status === "cancelled"
        ? "cancelled"
        : "correction_window_expired";
  return {
    canEdit,
    canClose: canEdit && session.status === "open",
    canCancel: canEdit && session.status === "open" && markCount === 0,
    canChangeInstructor: canEdit,
    readOnlyReason,
  };
}
