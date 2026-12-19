import { formatBRL, parseBRLToCents } from "@/lib/finance/money";
import { financePlansPath } from "@/lib/finance/paths";

// Textos e conversões da tela de planos (Sprint 05), sem dependência de servidor nem de React
// (testados em tests/unit/finance-plans-view.test.ts). Os nomes dos campos são os de PLAN_FIELDS e
// FINANCE_SETTINGS_FIELDS (src/lib/finance/form-data.ts), que as Server Actions leem.

/** Cadastro de plano. */
export const newPlanPath = (slug: string) => `${financePlansPath(slug)}/new`;

/** Edição de um plano. Só o id do plano vai na URL (nada de valor nem dado de aluno). */
export const planEditPath = (slug: string, planId: string) => `${financePlansPath(slug)}/${planId}`;

/** Valores do formulário de plano (texto, como o FormData chega na ação). */
export type PlanFormValues = { name: string; amount: string; description: string };

/** Centavos → texto do campo de valor, sem o "R$": 123456 → "1.234,56". */
export function amountInputValue(cents: number): string {
  return formatBRL(cents).replace(/^R\$\s*/, "");
}

/**
 * Entrada amigável do valor: ao sair do campo, "180" vira "180,00" e "1234,5" vira "1.234,50".
 * Texto que não é um valor válido fica como está, para a pessoa corrigir (o servidor recusa).
 */
export function normalizeAmountInput(text: string): string {
  const cents = parseBRLToCents(text);
  return cents === null ? text : amountInputValue(cents);
}

/** Valores iniciais: vazio para um plano novo, os gravados para a edição. */
export function planFormDefaults(
  plan: { name: string; amountCents: number; description: string | null } | null,
): PlanFormValues {
  if (!plan) return { name: "", amount: "", description: "" };
  return {
    name: plan.name,
    amount: amountInputValue(plan.amountCents),
    description: plan.description ?? "",
  };
}

/** "Nenhum aluno neste plano", "1 aluno neste plano", "3 alunos neste plano". */
export function formatPlanStudents(count: number): string {
  if (count === 0) return "Nenhum aluno neste plano";
  if (count === 1) return "1 aluno neste plano";
  return `${count} alunos neste plano`;
}

/** Resumo da lista: "2 planos ativos", "1 plano ativo", "Nenhum plano ativo". */
export function formatActivePlanCount(count: number): string {
  if (count === 0) return "Nenhum plano ativo";
  if (count === 1) return "1 plano ativo";
  return `${count} planos ativos`;
}

/** Por que um plano com alunos não mostra "Arquivar" (o banco recusaria com plan_in_use). */
export function archiveBlockedText(count: number): string {
  const who = count === 1 ? "do aluno ligado" : `dos ${count} alunos ligados`;
  return `Para arquivar, troque antes o plano ${who} a ele, na ficha de cada aluno.`;
}

/** Consequência do arquivamento, lida junto com o botão de confirmar. */
export const ARCHIVE_PLAN_TEXT =
  "O plano deixa de aparecer para novos alunos. Mensalidades já geradas não mudam. Dá para desarquivar depois.";

/** Ao lado do valor, na edição: o valor novo só entra nas próximas mensalidades. */
export const AMOUNT_CHANGE_HINT =
  "Mudar o valor vale para as próximas mensalidades. As que já foram geradas não mudam.";

/** Ao lado do valor, no cadastro. */
export const AMOUNT_HINT = "Valor por mês, em reais. Exemplo: 180,00.";

/** Explicação do vencimento padrão, ao lado do campo. */
export const DUE_DAY_HINT =
  "De 1 a 31. Se o mês não tiver esse dia, a mensalidade vence no último dia do mês (o dia 31 vira 30 em abril e 28 ou 29 em fevereiro). O plano de cada aluno pode ter outro dia.";

/** "Dia 10 de cada mês" (leitura, para quem não altera). Dia 29 a 31 lembra o mês curto. */
export function formatDueDay(day: number): string {
  const text = `Dia ${day} de cada mês`;
  return day > 28 ? `${text} (ou o último dia, nos meses mais curtos)` : text;
}
