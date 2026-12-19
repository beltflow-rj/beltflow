import type { BeltColor } from "@/lib/graduation/official-rules";

// Faixa que aparece numa lista (alunos, por exemplo): a ATUAL, confirmada (student_belts), ou,
// sem ela, a declarada no cadastro com o rótulo "declarada". Sem dependência de servidor.

export type DisplayBelt = {
  belt: BeltColor | null;
  degree: number | null;
  /** true = veio do cadastro (ainda não confirmada): mostrar o rótulo "declarada". */
  declared: boolean;
};

export function displayBelt(
  current: { belt: BeltColor; degree: number } | undefined,
  declaredBelt: BeltColor | null,
  declaredDegree: number | null,
): DisplayBelt {
  if (current) return { belt: current.belt, degree: current.degree, declared: false };
  // Sem faixa declarada não há o que rotular: o chip diz "Faixa não informada".
  return { belt: declaredBelt, degree: declaredDegree, declared: declaredBelt !== null };
}
