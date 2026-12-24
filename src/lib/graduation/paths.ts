// Endereços das telas de graduação (Sprint 04). Sem dependência de servidor.

export const graduationPath = (slug: string) => `/app/${slug}/graduation`;
export const graduationRulesPath = (slug: string) => `/app/${slug}/graduation/rules`;
/** Aprovar graduação de um aluno (página só para aprovadores). */
export const approveGraduationPath = (slug: string, studentId: string) =>
  `/app/${slug}/graduation/${studentId}/approve`;
/** Confirmar a faixa atual (ponto de partida). */
export const confirmBeltPath = (slug: string, studentId: string) =>
  `/app/${slug}/graduation/${studentId}/confirm`;
/** O que acabou de ser gravado, em ?graduacao= na volta para a ficha (sem nenhum dado do aluno). */
export type GraduationDone = "aprovada" | "confirmada";
/** A ficha do aluno na seção Graduação, com o aviso do que foi gravado. */
export const graduationDonePath = (slug: string, studentId: string, done: GraduationDone) =>
  `/app/${slug}/students/${studentId}?graduacao=${done}#graduacao`;
/** "Conferir faixas" (Sprint 10d): a lista de quem falta confirmar, da 2ª página em diante com ?pagina=. */
export const startingBeltsPath = (slug: string, page = 1) =>
  `/app/${slug}/graduation/confirm${page > 1 ? `?pagina=${page}` : ""}`;
/** Confirmar a faixa de um aluno vindo da lista: ?lista= guarda a página para onde voltar. */
export const confirmBeltFromListPath = (slug: string, studentId: string, page: number) =>
  `${confirmBeltPath(slug, studentId)}?lista=${page}`;
