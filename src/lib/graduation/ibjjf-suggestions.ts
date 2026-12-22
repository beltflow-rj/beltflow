import type { BeltColor } from "@/lib/graduation/official-rules";

// Sugestões oficiais OPCIONAIS da trilha infantil (Anexo I do Sistema de Graduação da IBJJF v3.3,
// F5.9 a F5.10 em docs/sprints/sprint-04/research-graduation.md; plano da Sprint 04, seção 5,
// "Padrão copiado para cada academia"). Na tela de critérios, os botões "Usar a sugestão da IBJJF"
// só PREENCHEM os campos: nada é salvo sem "Salvar critérios". Sem dependência de servidor.
//
// A fonte sugere três sistemas. O app preenche dois; o mensal tem 11 graus, e a faixa aceita até 10
// no banco e no formulário. Oferecê-lo é decisão do fundador: até lá, a tela só diz que ele existe.

export const KIDS_SUGGESTIONS = ["quarterly", "four_monthly"] as const;
export type KidsSuggestion = (typeof KIDS_SUGGESTIONS)[number];

export const KIDS_SUGGESTION_LABELS: Record<KidsSuggestion, string> = {
  quarterly: "trimestral",
  four_monthly: "quadrimestral",
};

/** O que uma sugestão preenche numa faixa (as aulas e o "em uso" ficam como estão). */
export type SuggestedCriteria = {
  maxDegrees: number;
  degreeMinMonths: number;
  minMonthsInBelt: number;
  requireAllDegrees: true;
};

const SYSTEMS: Record<KidsSuggestion, SuggestedCriteria> = {
  // F5.9: 3 graus, um a cada 3 meses, 12 meses na faixa.
  quarterly: { maxDegrees: 3, degreeMinMonths: 3, minMonthsInBelt: 12, requireAllDegrees: true },
  // Quadrimestral: 2 graus, um a cada 4 meses, 12 meses na faixa.
  four_monthly: { maxDegrees: 2, degreeMinMonths: 4, minMonthsInBelt: 12, requireAllDegrees: true },
};

/**
 * Item 1.4 do Anexo I (F5.10), para a branca e a cinza e branca nos dois sistemas que o app
 * preenche: 1 mês entre graus e 6 meses na faixa. O texto não diz quantos graus: os 5 são a leitura
 * do quadro, uma escolha do BeltFlow (pergunta 6 para o mestre, seção 12 do plano).
 */
export const ITEM_1_4: SuggestedCriteria = {
  maxDegrees: 5,
  degreeMinMonths: 1,
  minMonthsInBelt: 6,
  requireAllDegrees: true,
};

/** Faixas infantis em que vale o item 1.4 em vez do sistema escolhido. */
export const ITEM_1_4_BELTS: readonly BeltColor[] = ["white", "grey_white"];

export function usesItem14(belt: BeltColor): boolean {
  return ITEM_1_4_BELTS.includes(belt);
}

/** Critério sugerido para uma faixa infantil no sistema escolhido. */
export function kidsSuggestionFor(belt: BeltColor, system: KidsSuggestion): SuggestedCriteria {
  return usesItem14(belt) ? ITEM_1_4 : SYSTEMS[system];
}

const months = (n: number) => (n === 1 ? "1 mês" : `${n} meses`);
const degrees = (n: number) => (n === 1 ? "1 grau" : `${n} graus`);

/** "3 graus, 3 meses entre graus, 12 meses na faixa." */
export function suggestionText(s: SuggestedCriteria): string {
  return `${degrees(s.maxDegrees)}, ${months(s.degreeMinMonths)} entre graus, ${months(s.minMonthsInBelt)} na faixa.`;
}
