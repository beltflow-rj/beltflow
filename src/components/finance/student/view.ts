import { addDaysIso } from "@/lib/classes/domain";
import {
  addMonths,
  type BillingLink,
  competenceOf,
  DISCOUNT_KIND_LABELS,
  type DiscountKind,
  formatCompetence,
  type InvoiceStatus,
  isAway,
  lastDayOf,
  nextDueMonth,
  type PlanStep,
  planSteps,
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

// ---------------------------------------------------------------- parar de cobrar

type StudentPlan = PlanLink & { id: string; expectedAmountCents: number };

/** O que a ficha sabe dos planos do aluno (StudentFinance). */
export type StudentPlans = {
  today: string;
  studentStatus: StudentStatus;
  studentArchived: boolean;
  current: StudentPlan | null;
  history: readonly StudentPlan[];
  /** As mensalidades mais recentes, com as canceladas. */
  invoices: readonly { subscriptionId: string; competence: string; status: InvoiceStatus }[];
};

/** O que ainda se cobra do aluno, e os passos na ficha que param a cobrança. */
export type PlanStop = {
  today: string;
  /** A ligação por onde a ficha começa: a aberta ou a última encerrada. */
  plan: StudentPlan & BillingLink;
  /** null: nada se cobra (bolsa, desconto que zera, aluno arquivado). */
  charges: {
    /** O primeiro mês de que ainda sai mensalidade ou, se não sai mais nenhuma (`out`), o que já saiu à frente. */
    first: string;
    /** null: o plano não tem fim. */
    last: string | null;
    out: boolean;
    /** Numa troca, o plano de antes, quando `first` é dele, e o último mês que ele cobra. */
    previous: { planName: string; last: string | null } | null;
  } | null;
  /** As mensalidades à frente que o banco manda cancelar antes. */
  cancelFirst: string[];
  /** Para não pagar mais nada. */
  steps: PlanStep[];
  /** A outra saída: pagar só o mês de hoje, que ainda não saiu. null: não há o que escolher. */
  onlyThisMonth: { month: string; steps: PlanStep[] } | null;
  /** O mês que ainda sai e o plano não tira mais, porque um depois dele já foi pago. */
  stuck: string | null;
};

/**
 * O primeiro mês a livrar é o de hoje ou, se a mensalidade dele já saiu, o seguinte: a que saiu fica, e a
 * que já foi paga à frente também. Olha todas as ligações: numa troca, quem cobra o mês é o plano de antes.
 * Os passos são os do cartão do Financeiro (planExit). null: sem plano, ou o encerrado não cobra mais nada.
 */
export function planStop({
  today,
  studentArchived,
  current,
  history,
  invoices,
}: StudentPlans): PlanStop | null {
  const links = (current ? [current, ...history] : history)
    .filter((p) => p.voidedAt === null)
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((p) => ({
      ...p,
      charges: p.expectedAmountCents > 0,
      cancelled: invoices
        .filter((i) => i.subscriptionId === p.id && i.status === "cancelled")
        .map((i) => i.competence),
    }));
  const plan = links.at(-1);
  if (!plan) return null;
  const base = { today, plan, cancelFirst: [], onlyThisMonth: null, stuck: null };
  const thisMonth = competenceOf(today);
  const billed = links.flatMap((p) => p.billedCompetences).toSorted();
  const paid = invoices
    .filter((i) => i.competence > thisMonth && (i.status === "paid" || i.status === "partial"))
    .map((i) => i.competence)
    .toSorted()
    .at(-1);
  const ahead = billed.filter((m) => m > thisMonth);
  /** O primeiro mês, de `from` em diante, que ele deixaria de pagar: o que vai sair ou já saiu à frente. */
  const unpaid = (from: string) =>
    [nextDueMonth(links, billed, from), ahead.find((m) => m >= from) ?? null]
      .filter((m) => m !== null)
      .toSorted()[0] ?? null;
  const due = nextDueMonth(links, billed, thisMonth);
  const free = unpaid(paid ? addMonths(paid, 1) : thisMonth);
  const first = due ?? free;
  // O arquivado não recebe mensalidade nova, mas o plano aberto dele também não se encerra sozinho.
  if (!first || studentArchived)
    return plan.endsOn === null
      ? { ...base, charges: null, steps: [{ exit: "end", ended: false, until: null }] }
      : null;

  const isCharged = (month: string) =>
    due ? nextDueMonth(links, billed, month) === month : ahead.includes(month);
  const lastMonth = ({ endsOn }: BillingLink) => {
    let month = endsOn && competenceOf(endsOn);
    while (month && month > first && !isCharged(month)) month = addMonths(month, -1);
    return month;
  };
  const payer = links.find(
    (p) => p.startsOn <= lastDayOf(first) && (p.endsOn === null || p.endsOn >= first),
  );
  const charges = {
    first,
    last: lastMonth(links.findLast((p) => p.charges) ?? plan),
    out: due === null,
    previous: payer && payer !== plan ? { planName: payer.planName, last: lastMonth(payer) } : null,
  };
  const stuck = paid && due && due < paid ? due : null;
  if (!free) return { ...base, charges, steps: [], stuck };

  // Com o mês de hoje já cobrado e nenhum pago à frente, serve hoje, o dia que o formulário traz.
  const todayWorks = free > thisMonth && !paid && plan.startsOn <= today;
  const next = free === thisMonth ? unpaid(addMonths(thisMonth, 1)) : null;
  return {
    ...base,
    charges,
    cancelFirst: ahead.filter((m) => m >= free),
    steps: planSteps(links, free).map((step) =>
      step.exit === "end" && todayWorks ? { ...step, until: null } : step,
    ),
    onlyThisMonth: next ? { month: thisMonth, steps: planSteps(links, next) } : null,
    stuck,
  };
}

/** O que um plano com fim ainda cobra: "a mensalidade de dezembro de 2026 ainda sai". */
function chargesText({ first, out }: { first: string; out: boolean }, last: string | null): string {
  return last && last > first
    ? `ainda saem mensalidades até ${formatCompetence(last)}`
    : `a mensalidade de ${formatCompetence(first)} ${out ? "já saiu" : "ainda sai"}`;
}

const sentence = (text: string) => `${text.charAt(0).toLocaleUpperCase("pt-BR")}${text.slice(1)}.`;

/** O plano e a cobrança como estão, em uma frase: a mesma na ficha e em Mudar status. */
function planFact({ today, plan, charges }: PlanStop): string {
  const start = formatDateBR(plan.startsOn);
  const future = plan.startsOn > today;
  if (!charges) return `O plano ${future ? `começa em ${start} e ` : ""}não se encerra sozinho.`;
  // Quem cobra é o plano de antes da troca: o novo é bolsa ou ainda não começou.
  const { previous } = charges;
  if (previous && (future || !plan.charges)) {
    const next = plan.charges ? `, e o novo começa em ${start}` : "";
    return sentence(
      `${chargesText(charges, previous.last)} pelo plano anterior, ${previous.planName}${next}`,
    );
  }
  if (plan.endsOn === null)
    return future
      ? `O plano começa em ${start}, e as mensalidades saem dali em diante.`
      : "O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";
  const end = formatDateBR(plan.endsOn);
  const period = future ? `vai de ${start} a ${end}` : `vai até ${end}`;
  return `O plano ${plan.endsOn < today ? `acabou em ${end}` : period}, e ${chargesText(charges, charges.last)}.`;
}

/** Um aviso com atalhos: o texto e, em cada mês que ele manda cancelar, o link para ele em Financeiro. */
export type NoticeText = (string | { month: string })[];

/** Onde ficam os botões do plano aberto e os do encerrado, para quem lê o aviso da seção ou Mudar status. */
type Places = { open: string; ended: string };
const IN_SECTION: Places = { open: "abaixo", ended: "em Planos anteriores" };
const IN_STATUS: Places = { open: "em Mensalidades", ended: "em Planos anteriores" };

/** Os passos, um depois do outro, com o nome do botão que está na ficha. */
function stepsText(steps: readonly PlanStep[], places: Places): string {
  return steps
    .map(({ exit, ended, until }) => {
      const place = ended ? places.ended : places.open;
      const day = formatDateBR(until);
      if (exit === "void") return `use “Anular ligação” ${place}`;
      if (exit === "correct") return `use “Corrigir último dia” ${place}, com um dia até ${day}`;
      return `encerre o plano ${place}${day ? `, com o último dia até ${day}` : ""}`;
    })
    .join(", e depois ");
}

/** Os passos de quem paga só o mês de hoje, sem repetir o botão que a saída de cima já disse. */
function onlyThisMonthText(only: readonly PlanStep[], all: readonly PlanStep[], places: Places) {
  const text = stepsText(only, places);
  if (!only.every((step, i) => step.exit === all[i]?.exit)) return text;
  return only.length < all.length
    ? text.replace("use", "use só")
    : `escolha um dia até ${formatDateBR(only.at(-1)?.until)}`;
}

/** Como parar de cobrar. O dia e o botão são com quem grava. */
function stopText(
  { charges, cancelFirst, steps, onlyThisMonth, stuck }: PlanStop,
  status: StudentStatus,
  { canManage, places }: { canManage: boolean; places: Places },
): NoticeText {
  // O afastado volta: ele deixa de pagar por um tempo, e não de vez.
  const unpaid = status === "on_leave" ? "não vai pagar" : "não vai mais pagar";
  const intro = `Se ele ${charges ? unpaid : "não vai voltar"}`;
  if (!canManage) return [`${intro}, avise o dono ou o financeiro.`];
  // O mês que o plano não tira mais: só gerando, para cancelar depois.
  const later: NoticeText = stuck ? [{ month: stuck }] : [];
  if (steps.length === 0)
    return [`${intro}, cancele a mensalidade de `, ...later, " depois de gerar."];
  const invoices: NoticeText = cancelFirst.flatMap((month, i) => [
    `${i > 0 ? " e " : ""}a mensalidade de `,
    { month },
  ]);
  const all = stepsText(steps, places);
  if (onlyThisMonth) {
    const month = formatCompetence(onlyThisMonth.month);
    const only = onlyThisMonthText(onlyThisMonth.steps, steps, places);
    const choice = `não vai pagar nem ${month}, ${all}. Se vai pagar só ${month}, ${only}.`;
    return invoices.length > 0
      ? [`${intro}, cancele antes `, ...invoices, `. Depois, se ${choice}`]
      : [`Se ele ${choice}`];
  }
  // O plano que não rendeu nenhum mês some inteiro da conta.
  const wholePlan = charges && steps.length === 1 && steps[0]?.exit === "void";
  return [
    `${intro}, `,
    ...(invoices.length > 0 ? ["cancele ", ...invoices, " e depois "] : []),
    `${all}${wholePlan ? ", e nenhuma mensalidade nova sai" : ""}.`,
    ...(stuck ? [" A mensalidade de ", ...later, " só dá para cancelar depois de gerar."] : []),
  ];
}

/**
 * Aviso da regra 9: aluno fora de atividade, ou afastado, com plano que ainda vale (nada se encerra
 * sozinho). `next` é a saída, que só vale na academia que grava.
 */
export function openPlanWarning(
  status: StudentStatus,
  archived: boolean,
  stop: PlanStop,
  canManage: boolean,
): { fact: string; next: NoticeText } {
  const situation = archived ? "arquivado" : STUDENT_STATUS_LABELS[status].toLowerCase();
  const open = stop.plan.endsOn === null ? " com plano aberto" : "";
  return {
    fact: `Aluno ${situation}${open}. ${planFact(stop)}`,
    next: stopText(stop, status, { canManage, places: IN_SECTION }),
  };
}

/**
 * O que Mudar status diz do plano a quem escolhe Afastado, Inativo ou Cancelado. `plans` é null para quem
 * não sabe do plano (o professor não vê dinheiro, ou as mensalidades não carregaram). null: sem plano que
 * cobra, não há o que avisar.
 */
export function statusNotice(
  status: StudentStatus,
  plans: StudentPlans | null,
  { seesFinance, canManage }: { seesFinance: boolean; canManage: boolean },
): NoticeText | null {
  if (!isAway(status)) return null;
  if (!plans) {
    const fact = "Se ele tem plano, as mensalidades seguem saindo.";
    return [
      seesFinance
        ? `${fact} Veja em Mensalidades como parar a cobrança.`
        : `${fact} Avise o dono ou o financeiro.`,
    ];
  }
  const stop = planStop(plans);
  if (!stop?.charges) return null;
  return [`${planFact(stop)} `, ...stopText(stop, status, { canManage, places: IN_STATUS })];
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
 * No lugar do plano atual, quando nenhuma ligação está aberta mas a última encerrada ainda vale (troca
 * futura anulada, ou "Encerrar plano" com data à frente), ou já acabou e a mensalidade daquele mês ainda
 * sai (`stop`): a ficha não pode dizer que o aluno não recebe mensalidade. null: não recebe mesmo.
 */
export function endingPlanText(
  { today, studentArchived, history }: StudentPlans,
  stop: PlanStop | null,
  {
    warned,
    canCorrect,
  }: {
    /** O aviso no alto da seção já diz o que ainda se cobra e onde corrigir. */
    warned: boolean;
    /** "Corrigir último dia" está disponível para quem está vendo. */
    canCorrect: boolean;
  },
): string | null {
  const plan = lastEndedPlan(history);
  if (!plan || (plan.endsOn < today && !stop)) return null;
  const end = formatDateBR(plan.endsOn);
  const period =
    plan.startsOn > today ? `de ${formatDateBR(plan.startsOn)} a ${end}` : `até ${end}`;
  const over = plan.endsOn < today;
  const now = `O plano ${plan.planName} ${over ? `acabou em ${end}` : `vale ${period}`}.`;
  if (warned) return now;
  const due = stop?.charges?.last ?? "";
  // Sem valor (bolsa) não há mensalidade; com valor, o mês do último dia vem cheio.
  const charges = plan.expectedAmountCents > 0 && !studentArchived;
  const billed = (charges && plan.billedCompetences.at(-1)) || "";
  const last = charges && (due > billed ? due : billed);
  const after = over
    ? `A mensalidade de ${formatCompetence(due)} ainda sai, e é a última.`
    : last
      ? `O aluno recebe mensalidade até ${formatCompetence(last)} e, depois disso, fica sem plano.`
      : "Depois disso, o aluno fica sem plano.";
  const fix = canCorrect ? " Se o último dia está errado, corrija-o em Planos anteriores." : "";
  return `${now} ${after}${fix}`;
}

/**
 * O formulário "Encerrar plano": o primeiro dia que o banco aceita (nem antes do início, nem de um mês que
 * já tem mensalidade), a data com que ele nasce e a dica.
 */
export function endPlanForm(
  plan: {
    planName: string;
    startsOn: string;
    discountKind: DiscountKind;
    billedCompetences: readonly string[];
  },
  today: string,
): { earliest: string; suggested: string; hint: string } {
  const lastBilled = plan.billedCompetences.at(-1) ?? "";
  const earliest = lastBilled > plan.startsOn ? lastBilled : plan.startsOn;
  const future = plan.startsOn > today;
  const start = `O plano ${plan.planName} ${future ? "começa" : "começou"} em ${formatDateBR(plan.startsOn)}. O último dia conta.`;
  // Encerrar cobra ao menos o primeiro mês. Com mensalidade, o botão nem está na ficha.
  const canVoid = future && !lastBilled && plan.discountKind !== "scholarship";
  return {
    earliest,
    suggested: earliest > today ? earliest : today,
    hint: canVoid ? `${start} Para não cobrar nada, use “Anular ligação”.` : start,
  };
}

/** As mensalidades de uma ligação pelos meses (da mais antiga à mais recente): até três, um por um. */
function invoicesText(months: readonly string[]): string {
  const names = months.map(formatCompetence);
  if (names.length === 1) return `a mensalidade de ${names[0]}`;
  return names.length <= 3
    ? `as mensalidades de ${names.slice(0, -1).join(", ")} e ${names.at(-1)}`
    : `as ${names.length} mensalidades dela, de ${names[0]} a ${names.at(-1)}`;
}

/**
 * No lugar de "Anular ligação", quando ela ainda tem mensalidade não cancelada (`months`, da mais
 * antiga à mais recente): diz o que cancelar antes.
 */
export function voidBlockedText(months: readonly string[]): string {
  return `Plano ligado errado? Para anular a ligação, cancele antes ${invoicesText(months)}.`;
}

/** O que a pessoa lê antes de confirmar a anulação. */
export type VoidNotice = {
  /** O que ela desfaz e onde a ligação fica. */
  effect: string;
  /** O que não volta sozinho (o plano que a troca encerrou) e o que fazer depois. */
  next: string;
};

/** `link`: a ligação que se quer anular, a aberta ou uma de Planos anteriores. */
export function voidNotice(link: StudentPlan, student: StudentPlans): VoidNotice {
  const { today, studentStatus: status, studentArchived: archived, current, history } = student;
  const effect = `Anular desfaz a ligação com o plano ${link.planName} desde o início, em ${formatDateBR(link.startsOn)}. Ela fica em Planos anteriores como anulada, com o motivo.`;
  // Uma ligação antiga: a atual é outra.
  if (current && current.id !== link.id) return { effect, next: "O plano atual não muda." };
  const others = history.filter((p) => p.id !== link.id);
  if (isAway(status) && !archived) {
    const after = planStop({ ...student, current: null, history: others });
    return { effect, next: afterVoidText(status, today, lastEndedPlan(others), after) };
  }
  const previous = endedBySwitch(others, link.startsOn);
  const stillRuns = previous !== null && previous.endsOn >= today;
  const after = canSubscribeStudent(status, archived)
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
 * Depois de anular para quem não está treinando: quem anula é para ele deixar de pagar, e mandar ligar de
 * novo o faria voltar a ser cobrado. `last` e `after`: o plano que fica e o que ainda se cobra dele.
 */
function afterVoidText(
  status: StudentStatus,
  today: string,
  last: EndedPlan | null,
  after: PlanStop | null,
): string {
  const charges = after?.charges;
  const runs = last !== null && last.endsOn >= today;
  const before =
    last && (runs || charges)
      ? `O plano ${last.planName} ${runs ? "continua valendo só até" : "terminou em"} ${formatDateBR(last.endsOn)}${charges ? `, e ${chargesText(charges, charges.last)}` : ""}. Depois disso, o`
      : "O";
  const back =
    status === "on_leave"
      ? "Quando ele voltar, é só ligar um plano."
      : "Se ele voltar, mude o status para Ativo e ligue um plano.";
  return `${before} aluno fica sem plano e não recebe mensalidade. ${back}`;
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
