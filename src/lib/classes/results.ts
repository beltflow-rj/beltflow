import type { AttendanceStatus } from "@/lib/classes/domain";

// Tipos de entrada e saída das Server Actions chamadas com argumentos (não FormData) pelos
// componentes de cliente: a marcação da chamada e as buscas de aluno. Ficam aqui (e não no
// arquivo "use server") para o cliente importar sem puxar código de servidor.

/** Uma marcação enviada por recordAttendanceAction. status null apaga a marcação. */
export type AttendanceEntryInput = { studentId: string; status: AttendanceStatus | null };

/** Resultado de recordAttendanceAction: `saved` = linhas que mudaram de fato (0 se já estava assim). */
export type RecordAttendanceResult = { ok: true; saved: number } | { ok: false; error: string };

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
