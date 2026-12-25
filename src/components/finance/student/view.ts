import { addDaysIso } from "@/lib/classes/domain";
import {
  competenceOf,
  DISCOUNT_KIND_LABELS,
  type DiscountKind,
  formatCompetence,
} from "@/lib/finance/domain";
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
  startsOn: string,
  current: {
    discountKind: DiscountKind;
    discountValue: number | null;
    dueDay: number | null;
  } | null,
  typed?: Record<string, string>,
): SubscriptionDefaults {
  const base: SubscriptionDefaults = {
    planId: "",
    startsOn,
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

/** Tem plano aberto que gera mensalidade. Bolsa, ou desconto que zera, não gera nenhuma. */
export function hasChargedPlan({
  current,
}: {
  current: { expectedAmountCents: number } | null;
}): boolean {
  return current !== null && current.expectedAmountCents > 0;
}

/**
 * Como parar de cobrar. O plano que ainda não começou não se encerra antes do início, e encerrado no
 * primeiro dia ele cobra o mês inteiro: a saída é anular a ligação.
 */
function stopPlanText(started: boolean, canManage: boolean, where: string): string {
  if (canManage) return started ? `encerre o plano ${where}.` : `use “Anular ligação” ${where}.`;
  return `peça ao dono ou ao financeiro para ${started ? "encerrar o plano" : "anular a ligação com o plano"}.`;
}

/**
 * Aviso da regra 9: aluno fora de atividade, ou afastado, com plano aberto (nada se encerra sozinho).
 * `started`: o plano já começou. `next` é a saída, que só vale na academia que grava.
 */
export function openPlanWarning(
  status: StudentStatus,
  archived: boolean,
  { started, canManage }: { started: boolean; canManage: boolean },
): { fact: string; next: string } {
  // O afastado volta: ele deixa de pagar por um tempo, e não de vez.
  const unpaid = !archived && status === "on_leave" ? "não vai pagar" : "não vai mais pagar";
  const next = `Se ele ${unpaid}, ${stopPlanText(started, canManage, "abaixo")}`;
  // Aluno arquivado não recebe mensalidade nova (generate_invoices o pula); os outros, sim.
  const fact = archived
    ? "Aluno arquivado com plano aberto. O plano não se encerra sozinho."
    : `Aluno ${STUDENT_STATUS_LABELS[status].toLowerCase()} com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas.`;
  return { fact, next };
}

/**
 * Ao escolher "Afastado" em Mudar status: o afastamento não encerra o plano (D-S15-2). `finance` é null
 * para quem não sabe do plano (o professor não vê dinheiro, ou as mensalidades não carregaram). Sem
 * plano que cobra, não há o que avisar.
 */
export function onLeaveNotice(
  finance: {
    today: string;
    current: { expectedAmountCents: number; startsOn: string } | null;
  } | null,
  { seesFinance, canManage }: { seesFinance: boolean; canManage: boolean },
): string | null {
  if (finance && !hasChargedPlan(finance)) return null;
  const fact = finance
    ? "O plano continua: as mensalidades seguem saindo."
    : "Se ele tem plano, as mensalidades seguem saindo.";
  if (!seesFinance) return `${fact} Avise o dono ou o financeiro.`;
  const started = !finance?.current || finance.current.startsOn <= finance.today;
  return `${fact} Se ele não vai pagar, ${stopPlanText(started, canManage, "em Mensalidades, na ficha")}`;
}

/**
 * Período de um plano encerrado ou futuro: "De 01/03/2026 a 30/06/2026". Sem fim, "Desde …"; na
 * ligação anulada, que já não vale, "A partir de …".
 */
export function periodText(startsOn: string, endsOn: string | null, voided = false): string {
  const from = formatDateBR(startsOn);
  if (endsOn) return `De ${from} a ${formatDateBR(endsOn)}`;
  return voided ? `A partir de ${from}` : `Desde ${from}`;
}

// ---------------------------------------------------------------- plano encerrado ou anulado

/** Uma ligação do aluno com um plano, só com o que os textos abaixo usam. */
type PlanLink = {
  planName: string;
  startsOn: string;
  endsOn: string | null;
  voidedAt: string | null;
  /** Meses com mensalidade não cancelada, do mais antigo ao mais recente. */
  billedCompetences: readonly string[];
};
type Ended<T> = T & { endsOn: string };

function isEnded<T extends PlanLink>(plan: T): plan is Ended<T> {
  return plan.voidedAt === null && plan.endsOn !== null;
}

/** O dia vizinho, ou null nas pontas do calendário (31/12/9999): um ano errado não derruba a ficha. */
function neighborDay(isoDate: string, days: 1 | -1): string | null {
  try {
    return addDaysIso(isoDate, days);
  } catch {
    return null;
  }
}

/** Plano que já terminou (ou termina) e não foi anulado. */
export type EndedPlan = { planName: string; endsOn: string };

/**
 * O plano que a troca encerrou para o plano que começou em `startsOn` entrar: termina na véspera.
 * Anular o novo não reabre este.
 */
export function endedBySwitch(history: readonly PlanLink[], startsOn: string): EndedPlan | null {
  const eve = neighborDay(startsOn, -1);
  const plan = history.filter(isEnded).find((p) => p.endsOn === eve);
  return plan ? { planName: plan.planName, endsOn: plan.endsOn } : null;
}

/** O último plano encerrado e não anulado: uma ligação nova só começa depois do fim dele. */
export function lastEndedPlan<T extends PlanLink>(history: readonly T[]): Ended<T> | null {
  return history.filter(isEnded).sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0] ?? null;
}

/**
 * A data que "Ligar a um plano" sugere: hoje ou, se o último plano encerrado ainda vale, o dia
 * seguinte ao fim dele (hoje seria recusado).
 */
export function firstStartDate(today: string, lastEndedOn: string | null): string {
  if (lastEndedOn === null || lastEndedOn < today) return today;
  return neighborDay(lastEndedOn, 1) ?? today;
}

/** Os dias que "Corrigir último dia" aceita, iguais aos do banco (end_subscription). */
export type LastDayLimits = {
  earliest: string;
  latest: string;
  /** O mês já cobrado que segura o primeiro dia; null quando quem segura é o início do plano. */
  billed: string | null;
};

/**
 * O último dia de um plano encerrado só pode ser antecipado, nunca para antes do início nem de um
 * mês que já tem mensalidade. null quando não sobra dia nenhum.
 */
export function lastDayLimits(plan: {
  startsOn: string;
  endsOn: string;
  billedCompetences: readonly string[];
}): LastDayLimits | null {
  const last = plan.billedCompetences.at(-1);
  const billed = last !== undefined && last > plan.startsOn ? last : null;
  const earliest = billed ?? plan.startsOn;
  return earliest < plan.endsOn ? { earliest, latest: addDaysIso(plan.endsOn, -1), billed } : null;
}

/** A dica do campo de data em "Corrigir último dia". */
export function lastDayHint({ earliest, latest, billed }: LastDayLimits): string {
  const range =
    earliest === latest
      ? `Só dá para mudar para ${formatDateBR(earliest)}.`
      : `Escolha um dia de ${formatDateBR(earliest)} a ${formatDateBR(latest)}.`;
  return billed
    ? `${range} ${competenceTitle(billed)} já tem mensalidade: para um dia anterior, cancele essa mensalidade primeiro.`
    : range;
}

/**
 * No lugar do plano atual, quando nenhuma ligação está aberta mas a última encerrada ainda vale
 * (troca futura anulada, ou "Encerrar plano" com data à frente): ela ainda gera mensalidade, então a
 * ficha não pode dizer "Sem plano".
 */
export function endingPlanText(
  plan: { planName: string; startsOn: string; endsOn: string; expectedAmountCents: number },
  {
    today,
    archived,
    canCorrect,
  }: {
    today: string;
    /** Aluno arquivado: generate_invoices o pula. */
    archived: boolean;
    /** "Corrigir último dia" está disponível para quem está vendo. */
    canCorrect: boolean;
  },
): string {
  const end = formatDateBR(plan.endsOn);
  const period =
    plan.startsOn > today ? `de ${formatDateBR(plan.startsOn)} a ${end}` : `até ${end}`;
  // Sem valor (bolsa) não há mensalidade; com valor, o mês do último dia vem cheio.
  const after =
    plan.expectedAmountCents > 0 && !archived
      ? `O aluno recebe mensalidade até ${formatCompetence(competenceOf(plan.endsOn))} e, depois disso, fica sem plano.`
      : "Depois disso, o aluno fica sem plano.";
  const fix = canCorrect ? " Se o último dia está errado, corrija-o em Planos anteriores." : "";
  return `O plano ${plan.planName} vale ${period}. ${after}${fix}`;
}

/**
 * No lugar de "Anular ligação", quando ela ainda tem mensalidade não cancelada (`months`, da mais
 * antiga à mais recente): diz o que cancelar antes.
 */
export function voidBlockedText(months: readonly string[]): string {
  const names = months.map(formatCompetence);
  const what =
    names.length === 1
      ? `a mensalidade de ${names[0]}`
      : names.length <= 3
        ? `as mensalidades de ${names.slice(0, -1).join(", ")} e ${names.at(-1)}`
        : `as ${names.length} mensalidades dela, de ${names[0]} a ${names.at(-1)}`;
  return `Plano ligado errado? Para anular a ligação, cancele antes ${what}.`;
}

/** O que a pessoa lê antes de confirmar a anulação. */
export type VoidNotice = {
  /** O que ela desfaz e onde a ligação fica. */
  effect: string;
  /** O que não volta sozinho (o plano que a troca encerrou) e o que fazer depois. */
  next: string;
};

export function voidNotice(
  link: { planName: string; startsOn: string },
  {
    others,
    keepsCurrent,
    canSubscribe,
    today,
  }: {
    /** As outras ligações do aluno: a que a troca para esta encerrou e a última encerrada saem daqui. */
    others: readonly PlanLink[];
    /** Anulando uma ligação antiga: o plano atual do aluno é outro e continua. */
    keepsCurrent: boolean;
    /** O aluno pode ser ligado a um plano agora (canSubscribeStudent). */
    canSubscribe: boolean;
    today: string;
  },
): VoidNotice {
  const effect = `Anular desfaz a ligação com o plano ${link.planName} desde o início, em ${formatDateBR(link.startsOn)}. Ela fica em Planos anteriores como anulada, com o motivo.`;
  if (keepsCurrent) return { effect, next: "O plano atual não muda." };
  const previous = endedBySwitch(others, link.startsOn);
  const stillRuns = previous !== null && previous.endsOn >= today;
  const after = canSubscribe
    ? linkAgainText(link, lastEndedPlan(others))
    : stillRuns
      ? "Depois disso, o aluno fica sem plano."
      : "O aluno fica sem plano atual.";
  if (!previous) return { effect, next: after };
  const end = formatDateBR(previous.endsOn);
  const before = stillRuns
    ? `O plano anterior, ${previous.planName}, continua valendo só até ${end}.`
    : `O plano anterior, ${previous.planName}, terminou em ${end} e continua encerrado.`;
  return { effect, next: `${before} ${after}` };
}

/**
 * Como ligar o aluno de novo depois de anular. O plano que a troca encerrou continua ocupando os
 * dias até o fim dele, então a ligação nova só entra depois: diz a partir de quando e, se a data
 * certa é antes, que o último dia dele precisa ser corrigido primeiro.
 */
function linkAgainText(link: { startsOn: string }, last: Ended<PlanLink> | null): string {
  const next = last ? neighborDay(last.endsOn, 1) : null;
  if (!last || !next || next < link.startsOn) return "Depois de anular, ligue o aluno de novo.";
  const again = `Depois de anular, ligue o aluno de novo a partir de ${formatDateBR(next)}.`;
  return lastDayLimits(last)
    ? `${again} Para uma data anterior, corrija primeiro o último dia do plano ${last.planName}, em Planos anteriores.`
    : again;
}
