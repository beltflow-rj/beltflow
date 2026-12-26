// Endereços das telas de turmas e chamada, num lugar só: as páginas montam os links e as Server
// Actions revalidam os mesmos caminhos. Sem dependência de servidor.

export const homePath = (slug: string) => `/app/${slug}`;

export const classesPath = (slug: string) => `/app/${slug}/classes`;
export const newClassPath = (slug: string) => `/app/${slug}/classes/new`;
export const classPath = (slug: string, classId: string) => `/app/${slug}/classes/${classId}`;
export const editClassPath = (slug: string, classId: string) =>
  `/app/${slug}/classes/${classId}/edit`;

/** Tela "Chamada". Com `date` (AAAA-MM-DD), abre naquele dia (`?date=`). */
export const attendancePath = (slug: string, date?: string) =>
  date ? `/app/${slug}/attendance?date=${date}` : `/app/${slug}/attendance`;
/** Âncora da seção "Aulas sem chamada" na tela de hoje (a Visão geral leva a ela). */
export const MISSED_ROLLS_ANCHOR = "aulas-sem-chamada";
export const missedRollsPath = (slug: string) => `${attendancePath(slug)}#${MISSED_ROLLS_ANCHOR}`;
/** Âncora do formulário "Aula extra", em qualquer dia da tela (a Visão geral leva ao de hoje). */
export const EXTRA_SESSION_ANCHOR = "aula-extra";
export const extraSessionPath = (slug: string) => `${attendancePath(slug)}#${EXTRA_SESSION_ANCHOR}`;
/** Chamada de uma aula (lista de alunos). */
export const rollPath = (slug: string, sessionId: string) => `/app/${slug}/attendance/${sessionId}`;
/** Na leitura da chamada aberta (GET <chamada>/marks), quem abriu a tela. Fora do endereço, que vai para os registros. */
export const ROLL_USER_HEADER = "x-roll-user";

/** Novo aluno, já com "Veio experimentar" marcado. */
export const newTrialStudentPath = (slug: string) => `/app/${slug}/students/new?situation=trial`;
export const studentPath = (slug: string, studentId: string) =>
  `/app/${slug}/students/${studentId}`;

/**
 * Rotas (arquivos em src/app) para revalidatePath(rota, "page"): invalidam TODAS as páginas
 * daquele tipo, para quando a ação não sabe quais turmas, chamadas ou alunos a mudança afeta.
 */
export const ROUTE_FILES = {
  classPage: "/app/[academySlug]/classes/[classId]",
  rollPage: "/app/[academySlug]/attendance/[sessionId]",
  studentPage: "/app/[academySlug]/students/[studentId]",
} as const;
