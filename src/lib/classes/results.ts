import type { AttendanceStatus } from "@/lib/classes/domain";

// Tipos de entrada e saída das Server Actions chamadas com argumentos (não FormData) pelos
// componentes de cliente: a marcação da chamada e as buscas de aluno. Ficam aqui (e não no
// arquivo "use server") para o cliente importar sem puxar código de servidor.

/**
 * Uma marcação enviada por recordAttendanceAction (ou pelo caminho próprio da chamada). status
 * null apaga a marcação. `tabId` e `seq` (defesa contra a inversão) vêm juntos ou não vêm.
 */
export type AttendanceEntryInput = {
  studentId: string;
  status: AttendanceStatus | null;
  tabId?: string;
  seq?: number;
};

/**
 * Resultado de recordAttendance (Server Action e caminho próprio da chamada): `saved` = linhas que
 * mudaram de fato (0 se já estava assim, ou se o banco ignorou uma marcação mais velha da aba).
 * `at` é o instante do servidor (ms) logo depois da gravação: a chamada compara com o instante do
 * retrato da página (`renderedAt`) para saber qual dos dois é mais novo. Na falha, `code` é a chave
 * do erro do banco (record_attendance), quando houver.
 */
export type RecordAttendanceResult =
  { ok: true; saved: number; at?: number } | { ok: false; error: string; code?: string };

/**
 * Erros de record_attendance causados por UMA marcação do envio, e não pela aula: aluno que deixou
 * de poder treinar (arquivado, inativo ou cancelado em outro aparelho), aluno que não é da academia
 * ou marcação inválida para aquele aluno (avulso só pode ficar presente). A RPC é tudo ou nada: um
 * aluno assim derruba o envio inteiro, então a chamada reenvia em partes menores para achar quem
 * falhou e salvar os outros. Os demais erros (prazo, aula cancelada, sem permissão) valem para a
 * aula inteira e falham o envio todo.
 */
export const ATTENDANCE_ENTRY_ERROR_CODES: readonly string[] = [
  "student_not_eligible",
  "not_found",
  "invalid_attendance",
];

/** Aluno oferecido em "Incluir avulso". */
export type DropInCandidate = {
  id: string;
  fullName: string;
  registrationNumber: number;
  /** Menor de 18 anos na data da aula. */
  minor: boolean;
};

/** Aluno oferecido em "Matricular aluno" (página da turma). */
export type EnrollmentCandidate = {
  id: string;
  fullName: string;
  registrationNumber: number;
  /** Idade hoje, no fuso da academia. */
  age: number;
  /** Fora da faixa etária da turma: só aviso, a matrícula é permitida (D-S3-6). */
  outOfAgeRange: boolean;
};

/** Resultado das buscas de aluno (no máximo STUDENT_SEARCH_LIMIT). */
export type CandidateSearchResult<T> = { ok: true; students: T[] } | { ok: false; error: string };
