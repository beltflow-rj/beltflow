import { DISCOUNT_KIND_LABELS, type DiscountKind, formatCompetence } from "@/lib/finance/domain";
import { discountCents, formatBRL, parseBRLToCents } from "@/lib/finance/money";
import { formatDateBR, STUDENT_STATUS_LABELS, type StudentStatus } from "@/lib/students/domain";

// Textos e regras de exibição da seção "Mensalidades" da ficha do aluno (Sprint 05), sem
// dependência de servidor nem de React (testados em tests/unit/finance-student-view.test.ts). O
// banco continua decidindo: aqui só se monta o que a tela mostra e o que ela oferece.

/** Plano que o seletor oferece (só o necessário vai para o navegador). */
export type PlanOption = { id: string; name: string; amountCents: number };

/** Valores iniciais do formulário "Ligar a um plano" / "Trocar de plano". */
export type SubscriptionDefaults = {
  planId: string;
  startsOn: string;
  discountKind: DiscountKind;
  discountPercent: string;
  discountAmount: string;
  dueDay: string;
  notes: string;
};

/** Centavos → texto do campo em reais, sem "R$" e sem separador de milhar (18000 → "180,00"). */
export function centsToInput(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  return `${Math.floor(safe / 100)},${String(safe % 100).padStart(2, "0")}`;
}

/** "dezembro de 2026" → "Dezembro de 2026" (título de cada mensalidade). */
export function competenceTitle(competence: string): string {
  const text = formatCompetence(competence);
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/** Desconto da assinatura em texto curto: "Sem desconto", "10%", "R$ 20,00" ou "Bolsa". */
export function discountText(kind: DiscountKind, value: number | null): string {
  switch (kind) {
    case "percent":
      return `${value ?? 0}% de desconto`;
    case "fixed":
      return `${formatBRL(value ?? 0)} de desconto`;
    case "scholarship":
      return "Bolsa integral (sem mensalidade)";
    default:
      return DISCOUNT_KIND_LABELS.none;
  }
}

/** Vencimento que vale: "Dia 10 (padrão da academia)" ou "Dia 5". */
export function dueDayText(effectiveDueDay: number, ownDueDay: number | null): string {
  return ownDueDay === null
    ? `Dia ${effectiveDueDay} (padrão da academia)`
    : `Dia ${effectiveDueDay}`;
}

/**
 * Valor previsto com o desconto escolhido no formulário, igual ao banco (discountCents). null
 * quando ainda não dá para calcular (sem plano, ou desconto incompleto ou inválido).
 */
export function previewAmountCents(
  plan: PlanOption | undefined,
  kind: DiscountKind,
  percent: string,
  amount: string,
): number | null {
  if (!plan) return null;
  let value: number | null = null;
  if (kind === "percent") {
    const n = /^\d{1,2}$/.test(percent.trim()) ? Number(percent.trim()) : Number.NaN;
    if (!Number.isInteger(n) || n < 1 || n > 99) return null;
    value = n;
  } else if (kind === "fixed") {
    value = parseBRLToCents(amount);
    if (value === null || value < 1) return null;
  }
  return plan.amountCents - discountCents(plan.amountCents, kind, value);
}

/**
 * Valores iniciais do formulário do plano. Na troca, o desconto e o vencimento do plano atual
 * vêm preenchidos (a pessoa muda o que quiser); o plano começa vazio, para ser escolhido.
 * Depois de um erro, volta o que a pessoa digitou (`typed`).
 */
export function subscriptionDefaults(
  today: string,
  current: {
    discountKind: DiscountKind;
    discountValue: number | null;
    dueDay: number | null;
  } | null,
  typed?: Record<string, string>,
): SubscriptionDefaults {
  const base: SubscriptionDefaults = {
    planId: "",
    startsOn: today,
    discountKind: current?.discountKind ?? "none",
    discountPercent:
      current?.discountKind === "percent" && current.discountValue !== null
        ? String(current.discountValue)
        : "",
    discountAmount:
      current?.discountKind === "fixed" && current.discountValue !== null
        ? centsToInput(current.discountValue)
        : "",
    dueDay: current?.dueDay != null ? String(current.dueDay) : "",
    notes: "",
  };
  if (!typed) return base;
  const kind = typed.discountKind;
  return {
    planId: typed.planId ?? base.planId,
    startsOn: typed.startsOn ?? base.startsOn,
    discountKind: isDiscountKind(kind) ? kind : base.discountKind,
    discountPercent: typed.discountPercent ?? base.discountPercent,
    discountAmount: typed.discountAmount ?? base.discountAmount,
    dueDay: typed.dueDay ?? base.dueDay,
    notes: typed.notes ?? base.notes,
  };
}

function isDiscountKind(value: unknown): value is DiscountKind {
  return typeof value === "string" && Object.hasOwn(DISCOUNT_KIND_LABELS, value);
}

/**
 * Aluno que pode receber plano agora (igual ao banco, subscribe_student): não arquivado e
 * experimental, ativo ou trancado. Encerrar o plano e registrar pagamento continuam valendo.
 */
export function canSubscribeStudent(status: StudentStatus, archived: boolean): boolean {
  return !archived && status !== "inactive" && status !== "cancelled";
}

/** Aviso da regra 9: aluno fora de atividade com plano aberto (nada se encerra sozinho). */
export function inactiveSubscriptionWarning(
  status: StudentStatus,
  archived: boolean,
  canManage: boolean,
): string {
  const next = canManage
    ? "Se ele não vai mais pagar, encerre o plano abaixo."
    : "Se ele não vai mais pagar, peça ao dono ou ao financeiro para encerrar o plano.";
  // Aluno arquivado não recebe mensalidade nova (generate_invoices o pula); os outros, sim.
  if (archived) return `Aluno arquivado com plano aberto. O plano não se encerra sozinho. ${next}`;
  return `Aluno ${STUDENT_STATUS_LABELS[status].toLowerCase()} com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas. ${next}`;
}

/** Período de um plano encerrado ou futuro: "De 01/03/2026 a 30/06/2026". */
export function periodText(startsOn: string, endsOn: string | null): string {
  const from = formatDateBR(startsOn);
  return endsOn ? `De ${from} a ${formatDateBR(endsOn)}` : `Desde ${from}`;
}
