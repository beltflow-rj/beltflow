import type { StudentListItem } from "@/lib/data/students";

// "Alunos para completar" (Sprint 18), na Visão geral e no filtro de Alunos: os Ativos sem turma ou sem plano, e, desde o
// ensaio do piloto, o menor sem responsável legal, que treina sem a academia ter para quem ligar.

/** A lista "Para completar" da tela Alunos. */
export const toCompletePath = (slug: string) => `/app/${slug}/students?missing=1`;

/** O que a lista procura. Sem `plan` (administrador), a frase não fala de plano. */
export const toCompleteText = (plan: boolean) =>
  `Ativo sem turma${plan ? " ou sem plano" : ""}, ou menor sem responsável legal`;

const LIST = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/** O que falta no aluno: "Sem turma e sem plano". */
export function missingText(missing: NonNullable<StudentListItem["missing"]>): string {
  const what = [
    missing.class ? "sem turma" : "",
    missing.plan ? "sem plano" : "",
    missing.guardian ? "sem responsável legal" : "",
  ];
  const text = LIST.format(what.filter(Boolean));
  return text.charAt(0).toUpperCase() + text.slice(1);
}
