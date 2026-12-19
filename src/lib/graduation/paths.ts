// Endereços das telas de graduação (Sprint 04). Sem dependência de servidor.

export const graduationPath = (slug: string) => `/app/${slug}/graduation`;
export const graduationRulesPath = (slug: string) => `/app/${slug}/graduation/rules`;
/** Aprovar graduação de um aluno (página só para aprovadores). */
export const approveGraduationPath = (slug: string, studentId: string) =>
  `/app/${slug}/graduation/${studentId}/approve`;
/** Confirmar a faixa atual (ponto de partida). */
export const confirmBeltPath = (slug: string, studentId: string) =>
  `/app/${slug}/graduation/${studentId}/confirm`;
