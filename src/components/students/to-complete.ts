// "Alunos para completar" (Sprint 18): os Ativos sem turma ou sem plano, na Visão geral e no filtro de Alunos.

/** A lista "Para completar" da tela Alunos. */
export const toCompletePath = (slug: string) => `/app/${slug}/students?missing=1`;

/** O que a lista procura. Sem `plan` (administrador), a frase não fala de plano. */
export const toCompleteText = (plan: boolean) => (plan ? "sem turma ou sem plano" : "sem turma");

/** O que falta no aluno: "Sem turma e sem plano". */
export function missingText(missing: { class: boolean; plan: boolean }): string {
  if (missing.class && missing.plan) return "Sem turma e sem plano";
  return missing.class ? "Sem turma" : "Sem plano";
}
