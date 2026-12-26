import { type AttendanceStatus, type SessionStatus } from "@/lib/classes/domain";
import { type AcademyRole, can, canEditSession } from "@/lib/permissions/roles";
import { isMinor, type StudentStatus } from "@/lib/students/domain";

// Lista da chamada de uma aula: quem estava matriculado na data, quem foi marcado e o que cada
// papel pode fazer. Sem dependência de servidor (testado em tests/unit/classes-roll.test.ts).
// O banco é a autoridade: estas regras espelham record_attendance, close_session, cancel_session e
// reopen_session.

/** Aluno como a chamada precisa (a data de nascimento fica no servidor: só vai o "Menor"). */
export type RollStudentInput = {
  id: string;
  fullName: string;
  registrationNumber: number;
  birthDate: string;
  status: StudentStatus;
  archived: boolean;
};

/** Aluno matriculado na data, com a situação dele na hora da aula (statusOn). */
export type RollEnrolledInput = RollStudentInput & {
  /** Ausente: a mesma de hoje. */
  statusOnClass?: StudentStatus;
};

/** Linha de attendance com o aluno. */
export type RollMarkInput = {
  student: RollStudentInput;
  status: AttendanceStatus;
  dropIn: boolean;
  /** A falta nasceu de "Fechar chamada" (close_session), e não de um toque. */
  fromClosing?: boolean;
};

/**
 * Marcação como a chamada mostra. Vai para o navegador: só o que a tela usa (quem marcou e quando
 * ficam no banco e na auditoria).
 */
export type RollMark = { status: AttendanceStatus; dropIn: boolean; fromClosing?: true };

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
  /** Tamanho da lista principal (inMainRoll): quem leva falta ao fechar. */
  rollSize: number;
  /** Alunos da lista principal sem marcação ("Sem marcação"). */
  unmarked: number;
};

export type RollGroups = {
  /** Matriculados na data, não arquivados, experimental ou ativo, hoje e na hora da aula. */
  main: RollStudent[];
  /**
   * Grupo "Afastados", recolhido: matriculados na data, não arquivados, afastados (on_leave) hoje,
   * ou que treinam hoje mas não treinavam na hora da aula. Nunca levam falta ao fechar.
   */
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

/** Mudança de situação de um aluno (student_status_events). `from` nulo: é o cadastro dele. */
export type StatusChange = { from: StudentStatus | null; changedAt: string };

/**
 * Situação do aluno no instante `at`, espelho de
 * `coalesce(private.student_status_at(aluno, at), situação de hoje)`. `changes` são as mudanças do
 * aluno, da mais antiga para a mais nova. Bastam as que vieram a partir de `at`: a primeira delas
 * diz qual era a situação até ali. Sem nenhuma, ou quando a primeira é o próprio cadastro, vale a
 * de hoje.
 */
export function statusOn(
  status: StudentStatus,
  changes: readonly StatusChange[] | undefined,
  at: string,
): StudentStatus {
  const instant = new Date(at).getTime();
  const next = changes?.find((change) => new Date(change.changedAt).getTime() >= instant);
  return next?.from ?? status;
}

/**
 * O aluno está na lista principal, a de quem leva falta ao fechar (close_session)? Só quem treina
 * hoje (quem saiu depois da aula não leva falta) E treinava na hora da aula (quem voltou depois
 * dela também não).
 */
export function inMainRoll(status: StudentStatus, statusOnClass: StudentStatus): boolean {
  return ROLL_STATUSES.includes(status) && ROLL_STATUSES.includes(statusOnClass);
}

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
  enrolled: readonly RollEnrolledInput[];
  marks: readonly RollMarkInput[];
}): RollGroups {
  const { sessionDate } = input;
  const marks = new Map<string, RollMarkInput>();
  for (const m of input.marks) marks.set(m.student.id, m);
  const toMark = (m: RollMarkInput | undefined): RollMark | null =>
    m
      ? { status: m.status, dropIn: m.dropIn, ...(m.fromClosing ? { fromClosing: true } : {}) }
      : null;

  const main: RollStudent[] = [];
  const onLeave: RollStudent[] = [];
  const placed = new Set<string>();
  for (const student of input.enrolled) {
    if (placed.has(student.id) || student.archived) continue;
    const trainsToday = ROLL_STATUSES.includes(student.status);
    const group = inMainRoll(student.status, student.statusOnClass ?? student.status)
      ? main
      : trainsToday || student.status === "on_leave"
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
  /**
   * "Cancelar aula" (cancel_session): editável e aberta. O banco ainda exige que não haja nenhuma
   * marcação; quem confere isso é a tela, pelo que está nela agora: apagar a última marcação traz
   * o botão de volta sem recarregar.
   */
  canCancel: boolean;
  /** "Reabrir aula" (reopen_session): cancelada, com os papéis e o prazo do cancelamento. */
  canReopen: boolean;
  /** Trocar o professor (set_session_instructor): mesma regra de canEdit. */
  canChangeInstructor: boolean;
  readOnlyReason: RollReadOnlyReason | null;
};

/**
 * O que o papel pode fazer na chamada agora. Espelho das RPCs: aula cancelada só aceita ser
 * reaberta; o professor só mexe até 72 h depois do fim da aula; dono e admin sempre.
 */
export function rollPermissions(
  role: AcademyRole,
  session: { startsAt: string | Date; durationMinutes: number; status: SessionStatus },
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
    canCancel: canEdit && session.status === "open",
    canReopen:
      session.status === "cancelled" && canEditSession(role, { ...session, status: "open" }, now),
    canChangeInstructor: canEdit,
    readOnlyReason,
  };
}
