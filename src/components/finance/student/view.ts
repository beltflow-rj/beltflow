import { addDaysIso, isCalendarDate } from "@/lib/classes/domain";
import {
  addMonths,
  type BillingLink,
  competenceOf,
  DISCOUNT_KIND_LABELS,
  type DiscountKind,
  formatCompetence,
  generatedDueOn,
  hasLeft,
  type InvoiceStatus,
  isAway,
  lastDueMonth,
  leftToCancel,
  linkOfMonth,
  type MonthState,
  monthState,
  nextDueMonth,
  nextMonthToFree,
  type PlanStep,
  planSteps,
} from "@/lib/finance/domain";
import { discountCents, formatBRL, parseBRLToCents } from "@/lib/finance/money";
import {
  formatDateBR,
  STUDENT_STATUS_LABELS,
  type StudentStatus,
  todayIn,
} from "@/lib/students/domain";

// Textos e regras de exibição da seção "Mensalidades" da ficha do aluno (Sprint 05), sem
// dependência de servidor nem de React (testados em tests/unit/finance-student-view.test.ts). O
// banco continua decidindo: aqui só se monta o que a tela mostra e o que ela oferece.

/** O título "Plano atual" da ficha: recebe o foco quando o botão de um plano encerrado ou anulado sai da tela. */
export const CURRENT_PLAN_ID = "plano-atual";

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
 * vêm preenchidos (a pessoa muda o que quiser); o plano começa vazio, para ser escolhido. Depois de
 * anular, o plano vem junto (linkToRedo).
 * Depois de um erro, volta o que a pessoa digitou (`typed`).
 */
export function subscriptionDefaults(
  startsOn: string,
  current: {
    planId?: string;
    discountKind: DiscountKind;
    discountValue: number | null;
    dueDay: number | null;
  } | null,
  typed?: Record<string, string>,
): SubscriptionDefaults {
  const base: SubscriptionDefaults = {
    planId: current?.planId ?? "",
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

type StudentPlan = PlanLink & {
  id: string;
  expectedAmountCents: number;
  /** Meses com mensalidade cancelada desta ligação. */
  cancelledCompetences: readonly string[];
};

/** O que a ficha sabe dos planos do aluno (StudentFinance). */
export type StudentPlans = {
  today: string;
  studentStatus: StudentStatus;
  studentArchived: boolean;
  current: StudentPlan | null;
  history: readonly StudentPlan[];
  /** As mensalidades mais recentes. `billedAway`: saiu com o aluno já parado. */
  invoices: readonly {
    competence: string;
    status: InvoiceStatus;
    generatedAt: string;
    billedAway: boolean;
  }[];
};

type StudentLink = StudentPlan &
  BillingLink & {
    /** Como o texto a chama em Planos anteriores: com o período, se há outra do mesmo plano. */
    label: string;
  };

/**
 * As ligações não anuladas, da mais antiga à mais nova, com o que decide de que meses sai mensalidade. As dos meses
 * `toCancel` já contam como canceladas: é o que a ficha manda fazer primeiro, e os passos são os de depois disso.
 */
function billingLinks(
  { current, history }: StudentPlans,
  toCancel: readonly string[] = [],
): StudentLink[] {
  const all = current ? [current, ...history] : history;
  return all
    .filter((p) => p.voidedAt === null)
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((p) => ({
      ...p,
      charges: p.expectedAmountCents > 0,
      billed: p.billedCompetences.filter((month) => !toCancel.includes(month)),
      cancelled: [
        ...p.cancelledCompetences,
        ...p.billedCompetences.filter((month) => toCancel.includes(month)),
      ],
      label: all.some((other) => other.id !== p.id && other.planName === p.planName)
        ? planLabel(p)
        : p.planName,
    }));
}

/** O que ainda se cobra do aluno, e como parar. */
type PlanStop = {
  today: string;
  /** A última ligação, por onde a ficha começa. */
  plan: StudentLink;
  /** null: nada se cobra (bolsa, desconto que zera, aluno arquivado), e só falta encerrar o plano aberto. */
  charges: {
    /** "due": ainda sai; "billed": só há a que já saiu, para cancelar; "cancelled": só volta em "Gerar de novo". */
    state: Exclude<MonthState, null>;
    first: string;
    /** O último mês que ainda sai. null: o plano não tem fim, ou não sai mais nenhum. */
    last: string | null;
    /** Entre os dois, alguma já saiu. */
    gaps: boolean;
    /** Numa troca, o plano de antes, quando só ele cobra até o novo entrar, e o último mês dele. */
    previous: { planName: string; last: string } | null;
  } | null;
  /**
   * Os meses com a mensalidade em aberto que se cancela antes: os que alguém gerou atrasados (leftToCancel), e o que
   * vem, porque o banco manda.
   */
  cancelFirst: readonly string[];
  /**
   * Os jeitos de parar, do que não paga nada ao que paga mais: `pays` são os meses ainda sem mensalidade que ele
   * pagaria, e `steps`, o que tira os outros da conta.
   */
  choices: { pays: readonly string[]; steps: PlanStep<StudentLink>[] }[];
  /** O primeiro mês, até o de hoje, que ainda sai e ele pode escolher pagar. */
  owes: string | null;
  /** Com o passo, nenhum mês sai mais, nem se alguém o gerar. */
  clears: boolean;
  /** O mês de hoje, que ainda sai e nenhum passo tira, porque a mensalidade do mês que vem já foi paga. */
  stuck: string | null;
};

/**
 * Como parar de cobrar quem está afastado, saiu ou foi arquivado. O primeiro mês a livrar é o primeiro, de hoje
 * em diante, sem mensalidade que valha: contando a cancelada, quem para no meio dos passos lê o que falta, e
 * "Gerar de novo" também não o alcança. A mensalidade que já saiu neste mês fica. O mês que já passou e ninguém
 * gerou ainda sai se alguém o gerar, então é mais um jeito de parar. null: não há o que parar nem encerrar.
 */
function planStop(student: StudentPlans): PlanStop | null {
  const { today, studentStatus, studentArchived, invoices } = student;
  const thisMonth = competenceOf(today);
  const nextMonth = addMonths(thisMonth, 1);
  const late = invoices
    .filter((i) => !studentArchived && leftToCancel(i, i.competence, invoices, today))
    .map((i) => i.competence);
  const links = billingLinks(student, late);
  const plan = links.at(-1);
  if (!plan) return null;
  // O arquivado não recebe mensalidade nova.
  const state = (month: string) => (studentArchived ? null : monthState(links, month));
  const paidAhead = invoices.some(
    (i) => i.competence > thisMonth && (i.status === "paid" || i.status === "partial"),
  );
  /** O mês da última mensalidade que fica: a do mês que vem, só paga. */
  const kept =
    links
      .flatMap((l) => l.billed)
      .filter((month) => month <= thisMonth || paidAhead)
      .toSorted()
      .at(-1) ?? "";
  const months = studentArchived ? [] : monthsToFree(links, today, kept);
  const stuck = state(thisMonth) === "due" && !months.includes(thisMonth) ? thisMonth : null;
  // Quem saiu não fica com plano aberto, nem com o que não cobra nada: sem mês à frente, é ele que falta encerrar.
  const leaves = plan.endsOn === null && (studentArchived || hasLeft(studentStatus));
  const closing = leaves && (months.at(-1) ?? "") <= thisMonth;
  if (months.length === 0 && !closing && !stuck && late.length === 0) return null;

  // O plano aberto não deve este mês, e o que vem nunca saiu: serve o dia que o formulário já traz.
  const owesThis = state(thisMonth) !== "billed" && linkOfMonth(links, thisMonth) === plan;
  const anyDay = state(nextMonth) === "due" && !owesThis;
  /** Os passos para ele não pagar `from` em diante. Sem mês nenhum a livrar, só o de encerrar o plano aberto. */
  const stepsFrom = (from: string | undefined): PlanStep<StudentLink>[] => {
    const steps = (from ? planSteps(links, from, today, kept) : []).map((step) =>
      step.exit === "end" && anyDay ? { ...step, until: null } : step,
    );
    if (!leaves || steps.some((step) => step.link === plan)) return steps;
    return [{ exit: notStarted(plan, today) ? "void" : "end", link: plan, until: null }, ...steps];
  };

  // O último da lista sai da conta de qualquer jeito. Dos de antes dele que ainda sairiam, ele paga todos, só os
  // de antes deste mês, ou nenhum. Não há o jeito que anularia o plano de um mês que ele paga.
  const isDue = (month: string) => state(month) === "due";
  const due = (closing ? months : months.slice(0, -1)).filter(isDue);
  const past = due.filter((month) => month < thisMonth).length;
  const counts = closing || months.length > 0 ? new Set([0, past, due.length]) : [];
  const choices = [...counts]
    .map((count) => {
      const pays = due.slice(0, count);
      return { pays, steps: stepsFrom(months[months.indexOf(pays.at(-1) ?? "") + 1]) };
    })
    .filter(({ pays, steps }) => {
      const payers = pays.map((month) => linkOfMonth(links, month));
      return !steps.some(({ exit, link }) => exit === "void" && payers.includes(link));
    });

  const aheadOpen = months.at(-1) === nextMonth && state(nextMonth) === "billed";
  const cancelFirst = [...late.toSorted(), ...(aheadOpen ? [nextMonth] : [])];
  const told = [...months, ...cancelFirst, ...(stuck ? [stuck] : [])].toSorted();
  const [undo, ...others] = choices.length === 1 ? choices[0]!.steps : [];
  const left = links.filter((link) => link !== undo?.link);
  return {
    today,
    plan,
    charges: told.length > 0 ? chargesFrom(links, told, { cancelFirst, kept, today }) : null,
    cancelFirst,
    choices,
    owes: months.find((month) => month <= thisMonth && isDue(month)) ?? null,
    clears: undo?.exit === "void" && others.length === 0 && nextDueMonth(left) === null,
    stuck,
  };
}

/**
 * Os meses que deixam de sair quando ele para de pagar, em ordem: os que ninguém gerou, o de hoje, também cancelado,
 * e o primeiro depois dele, também com a mensalidade em aberto. Até `kept`, só os de um plano nunca cobrado.
 */
function monthsToFree(links: readonly StudentLink[], today: string, kept: string): string[] {
  const months: string[] = [];
  let month = nextMonthToFree(links, competenceOf(links[0]!.startsOn), today, kept);
  while (month && month <= competenceOf(today)) {
    months.push(month);
    month = nextMonthToFree(links, addMonths(month, 1), today, kept);
  }
  return month ? [...months, month] : months;
}

/** Ainda não começou e não tem mensalidade: o plano some inteiro com "Anular ligação", e encerrar não serve. */
function notStarted(
  plan: Pick<StudentPlan, "startsOn" | "billedCompetences">,
  today: string,
): boolean {
  return plan.startsOn > today && plan.billedCompetences.length === 0;
}

/**
 * O que ainda se cobra dele. O aviso só fala dos meses que ele diz como tirar da conta (`told`) e dos de depois da
 * última mensalidade que fica (`kept`): dos outros, nenhum botão da ficha cuida.
 */
function chargesFrom(
  links: readonly StudentLink[],
  told: readonly string[],
  { cancelFirst, kept, today }: Pick<PlanStop, "cancelFirst" | "today"> & { kept: string },
): PlanStop["charges"] {
  const plan = links.at(-1)!;
  const older = links.slice(0, -1);
  const isTold = (month: string) => month > kept || told.includes(month);
  let due = nextDueMonth(links, told[0]);
  while (due && !isTold(due)) due = nextDueMonth(links, addMonths(due, 1));
  const lastDue = (some: readonly StudentLink[]) => {
    const last = lastDueMonth(some);
    if (!last || isTold(last)) return last;
    return told.findLast((month) => monthState(links, month) === "due") ?? null;
  };
  const first = due ?? cancelFirst[0] ?? told[0]!;
  const last = due && lastDue(links);
  // O plano de antes da troca, enquanto o novo é bolsa ou não começou, se nenhum outro cobra no meio.
  const payer = linkOfMonth(older, first);
  const until = due ? lastDue(older) : first;
  const waiting = plan.startsOn > today || !plan.charges;
  const alone = payer && until && linkOfMonth(older, until) === payer;
  return {
    state: due ? "due" : cancelFirst.length > 0 ? "billed" : "cancelled",
    first,
    last,
    gaps: hasGaps(links, first, last),
    previous: waiting && alone ? { planName: payer.planName, last: until } : null,
  };
}

/** O que um plano com fim ainda cobra: "a mensalidade de dezembro de 2026 ainda sai". */
function chargesText(first: string, last: string | null, billed: boolean): string {
  return last && last > first
    ? `ainda saem mensalidades até ${formatCompetence(last)}`
    : `a mensalidade de ${formatCompetence(first)} ${billed ? "já saiu" : "ainda sai"}`;
}

/** Do primeiro ao último mês que ainda sai, alguma mensalidade já saiu? */
function hasGaps(links: readonly BillingLink[], first: string, last: string | null): boolean {
  const out = links.flatMap((l) => [...l.billed, ...l.cancelled]);
  return last !== null && out.some((month) => month > first && month < last);
}

/** A mensalidade que depende de alguém: ninguém gerou o mês, ou vários até `last`, ou ela foi cancelada. */
function notBilledText(
  { first, last, gaps }: { first: string; last: string | null; gaps: boolean },
  cancelled = false,
): string {
  if (last && last > first)
    return `${gaps ? "Algumas" : "As"} mensalidades até ${formatCompetence(last)} ainda não saíram: se alguém gerar os meses, ele recebe.`;
  const why = cancelled
    ? "foi cancelada: se alguém gerar de novo"
    : "ainda não saiu: se alguém gerar o mês";
  return `A mensalidade de ${formatCompetence(first)} ${why}, ele recebe.`;
}

const sentence = (text: string) => `${text.charAt(0).toLocaleUpperCase("pt-BR")}${text.slice(1)}.`;

/** O plano e a cobrança como estão: o mesmo texto na ficha e em Mudar status. */
function planFact({ today, plan, charges }: PlanStop): string {
  const start = formatDateBR(plan.startsOn);
  const end = formatDateBR(plan.endsOn);
  const future = plan.startsOn > today;
  if (!charges) return `O plano ${future ? `começa em ${start} e ` : ""}não se encerra sozinho.`;
  const { state, first, last, previous } = charges;
  const over = plan.endsOn !== null && plan.endsOn < today;
  const period = future ? `vai de ${start} a ${end}` : `${over ? "acabou em" : "vai até"} ${end}`;
  const billed = state === "billed";
  const passed = plan.endsOn !== null && !previous && last !== null && last < competenceOf(today);
  if ((over && !billed) || passed || state === "cancelled") {
    const pending = notBilledText(charges, state === "cancelled");
    return plan.endsOn === null ? pending : `O plano ${period}. ${pending}`;
  }
  if (previous) {
    const next = plan.charges ? `, e o novo começa em ${start}` : "";
    return sentence(
      `${chargesText(first, previous.last, billed)} pelo plano anterior, ${previous.planName}${next}`,
    );
  }
  if (plan.endsOn !== null) return `O plano ${period}, e ${chargesText(first, last, billed)}.`;
  // O plano aberto não cobra: quem cobra são os de antes.
  if (!plan.charges) return sentence(chargesText(first, last, billed));
  return future && first >= competenceOf(plan.startsOn)
    ? `O plano começa em ${start}, e as mensalidades saem dali em diante.`
    : "O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";
}

/** Um aviso com atalho: o texto e, no primeiro mês que ele manda cancelar, o link para ele em Financeiro. */
export type NoticeText = (string | { month: string })[];

/** Onde ficam os botões do plano aberto, para quem lê o aviso da seção ou Mudar status. */
const IN_SECTION = "abaixo";
const IN_STATUS = "em Mensalidades";

/** Os passos, um depois do outro, com o nome do botão que está na ficha. `open`: onde estão os do plano aberto. */
function stepsText(steps: readonly PlanStep<StudentLink>[], open: string): string {
  return steps
    .map(({ exit, link, until }) => {
      const day = formatDateBR(until);
      if (exit === "end")
        return `encerre o plano ${open}${day ? `, com o último dia até ${day}` : ""}`;
      if (exit === "correct")
        return `use “Corrigir último dia” em Planos anteriores, com um dia até ${day}`;
      // Em Planos anteriores, cada plano tem o seu botão.
      return `use “Anular ligação” ${link.endsOn === null ? open : `no plano ${link.label}, em Planos anteriores`}`;
    })
    .join(", e depois ");
}

/** Um jeito de parar, sem repetir os botões que o de cima (`above`) já disse. */
function choiceText(
  steps: readonly PlanStep<StudentLink>[],
  above: readonly PlanStep<StudentLink>[] | undefined,
  open: string,
): string {
  const text = stepsText(steps, open);
  if (!above || !steps.every((s, i) => s.exit === above[i]?.exit && s.link === above[i].link))
    return text;
  if (steps.length === above.length)
    return `escolha um dia até ${formatDateBR(steps.at(-1)?.until)}`;
  return steps.length === 1 ? text.replace("use", "use só") : text;
}

/**
 * "a mensalidade de dezembro de 2026" ou, com mais de um mês, "as mensalidades de … e …". Um link por vez, o do
 * primeiro: no celular, dois de 44 px em linhas seguidas se cobrem. Cancelada essa, a ficha passa ao seguinte.
 */
function invoicesToCancel([first, ...rest]: readonly string[]): NoticeText {
  if (!first) return [];
  const others = rest.map(
    (month, i) => `${i < rest.length - 1 ? "," : " e"} ${formatCompetence(month)}`,
  );
  return [
    rest.length > 0 ? "as mensalidades de " : "a mensalidade de ",
    { month: first },
    ...others,
  ];
}

/** Como parar de cobrar. O dia e o botão são com quem grava. */
function stopText(
  { charges, cancelFirst, choices, owes, clears, stuck }: PlanStop,
  status: StudentStatus,
  { canManage, open }: { canManage: boolean; open: string },
): NoticeText {
  // O afastado volta: ele deixa de pagar por um tempo, e não de vez.
  const unpaid = status === "on_leave" ? "não vai pagar" : "não vai mais pagar";
  const intro = `Se ele ${charges ? unpaid : "não vai voltar"}`;
  if (!canManage) return [`${intro}, avise o dono ou o financeiro.`];
  const cancels = cancelFirst.length > 0;
  const cancel = invoicesToCancel(cancelFirst);
  const [none, ...others] = choices.map(({ steps }, i) =>
    choiceText(steps, choices[i - 1]?.steps, open),
  );
  const text: NoticeText = [];
  if (none && owes) {
    const some = others.map((other, i) => {
      const { pays } = choices[i + 1]!;
      const until = `${pays.length === 1 ? "só" : "até"} ${formatCompetence(pays.at(-1)!)}`;
      return ` Se vai pagar ${until}, ${other}.`;
    });
    const all = [`não vai pagar nem ${formatCompetence(owes)}, ${none}.`, ...some].join("");
    if (cancels) text.push(`${intro}, cancele antes `, ...cancel, `. Depois, se ${all}`);
    else text.push(`Se ele ${all}`);
  } else if (none) {
    text.push(`${intro}, `, ...(cancels ? ["cancele ", ...cancel, " e depois "] : []), none);
    text.push(charges && clears ? ", e nenhuma mensalidade nova sai." : ".");
  } else if (cancels) text.push(`${intro}, cancele `, ...cancel, ".");
  // Um fato, e não um passo: vale enquanto ninguém gerar o mês.
  if (stuck) {
    if (text.length > 0) text.push(" ");
    const month = cancels ? formatCompetence(stuck) : { month: stuck };
    text.push("Se alguém gerar ", month, ", cancele a mensalidade dele.");
  }
  return text;
}

/**
 * A mensalidade deste mês, ainda em aberto, antes de como parar o que vem: encerrar o plano não tira a que já saiu, e a
 * pessoa parava ali. Cancelá-la vem primeiro, porque muda o último dia do plano. Só conta, sem mandar, a paga em parte,
 * que não se cancela, e a de quem tem outra para cancelar antes (cancelFirst). As dos meses de antes são de quando ele
 * treinava, e estão nos totais. null: a deste mês não saiu, ou já se resolveu.
 */
function owedText(
  { today, invoices }: StudentPlans,
  { cancelFirst }: PlanStop,
  canManage: boolean,
): NoticeText | null {
  const month = competenceOf(today);
  const owed = invoices.find(
    (i) => i.competence === month && (i.status === "open" || i.status === "partial"),
  );
  if (!owed || cancelFirst.includes(month)) return null;
  // Um link por vez (invoicesToCancel).
  const which = cancelFirst.length > 0 ? formatCompetence(month) : { month };
  if (owed.status === "partial")
    return ["A mensalidade de ", which, " foi paga só em parte, e o resto está em aberto."];
  const asks = canManage && cancelFirst.length === 0;
  return [
    "A mensalidade de ",
    which,
    ` está em aberto${asks ? ": se ele não vai pagar nem essa, cancele-a antes" : ""}.`,
  ];
}

/**
 * Aviso da regra 9, no alto da seção Mensalidades: aluno afastado, fora de atividade ou arquivado com plano que
 * ainda cobra ou que continua aberto (nada se encerra sozinho). `next` é a saída, que só vale na academia que
 * grava, e `owed`, o que já saiu e ele deve (owedText). null: quem treina continua pagando, e quem parou já não tem o que parar.
 */
export function openPlanWarning(
  student: StudentPlans,
  canManage: boolean,
): { fact: string; owed: NoticeText | null; next: NoticeText } | null {
  const { studentStatus: status, studentArchived: archived } = student;
  const stop = isAway(status) || archived ? planStop(student) : null;
  if (!stop) return null;
  const situation = archived ? "arquivado" : STUDENT_STATUS_LABELS[status].toLowerCase();
  const open = stop.plan.endsOn === null ? " com plano aberto" : "";
  return {
    fact: `Aluno ${situation}${open}. ${planFact(stop)}`,
    owed: owedText(student, stop, canManage),
    next: stopText(stop, status, { canManage, open: IN_SECTION }),
  };
}

/** O formulário da ficha que para a cobrança do plano aberto, e o último dia que serve, se é "Encerrar plano". */
export type StopShortcut = { mode: "void" | "end"; until: string | null };

/**
 * Quem acabou de cancelar a mensalidade de quem parou cai direto no formulário que para as próximas, quando há um
 * passo só e ele é do plano aberto. Com mais de um jeito, ou outra mensalidade para cancelar antes, quem diz o que
 * fazer é o aviso da seção (null).
 */
export function stopShortcut(student: StudentPlans): StopShortcut | null {
  const { current, studentStatus, studentArchived } = student;
  if (!current || !(isAway(studentStatus) || studentArchived)) return null;
  const stop = planStop(student);
  if (!stop || stop.cancelFirst.length > 0 || stop.choices.length !== 1) return null;
  const [step, ...others] = stop.choices[0]!.steps;
  if (!step || others.length > 0 || step.link.id !== current.id || step.exit === "correct")
    return null;
  return { mode: step.exit, until: step.until };
}

/**
 * O motivo do último cancelamento de mensalidade da ligação `subscriptionId`, de quem parou: já vem escrito ao anulá-la,
 * a do plano aberto e a de Planos anteriores.
 */
export function lastCancelReason(
  {
    studentStatus,
    studentArchived,
    invoices,
  }: {
    studentStatus: StudentStatus;
    studentArchived: boolean;
    invoices: readonly {
      subscriptionId: string;
      cancelledAt: string | null;
      cancelReason: string | null;
    }[];
  },
  subscriptionId: string | undefined,
): string | null {
  if (!subscriptionId || !(isAway(studentStatus) || studentArchived)) return null;
  const at = (instant: string | null) => Date.parse(instant ?? "") || 0;
  const [last] = invoices
    .filter((i) => i.cancelledAt && i.subscriptionId === subscriptionId)
    .toSorted((a, b) => at(b.cancelledAt) - at(a.cancelledAt));
  return last?.cancelReason ?? null;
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
  const stop = planStop({ ...plans, studentStatus: status });
  if (!stop?.charges) return null;
  return [`${planFact(stop)} `, ...stopText(stop, status, { canManage, open: IN_STATUS })];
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

/** Uma ligação de Planos anteriores pelo nome e pelo período, como no nome dos botões dela. */
export function planLabel(plan: Pick<PlanLink, "planName" | "startsOn" | "endsOn">): string {
  return `${plan.planName}, ${periodText(plan.startsOn, plan.endsOn).toLowerCase()}`;
}

// ---------------------------------------------------------------- o plano, nos avisos do alto da ficha

/** O plano do aluno em poucas palavras, para "Aluno cadastrado" e "Está como Experimental". */
export type PlanBrief = {
  /** Fica sem mensalidade porque ninguém ligou um plano: a regra de "Ativos sem plano", no mês de hoje. */
  withoutPlan: boolean;
  /** Já houve alguma ligação, mesmo anulada ou encerrada. */
  hadPlan: boolean;
  /** "Mensal, R$ 135,00, vence no dia 10". null: sem plano. */
  text: string | null;
  /** O primeiro mês que ainda sai, e se ainda sai algum de hoje em diante. */
  firstDue: string | null;
  charges: boolean;
  /** Tem plano, e nada se cobra: por bolsa ou por um desconto que zera. */
  free: "scholarship" | "discount" | null;
};

export function planBrief(
  student: Omit<StudentPlans, "current" | "history"> & {
    current: BriefPlan | null;
    history: readonly BriefPlan[];
  },
): PlanBrief {
  const { today, current, history } = student;
  const month = competenceOf(today);
  const plan = (current ? [current, ...history] : history).find(
    (p) => p.voidedAt === null && (p.endsOn === null || p.endsOn >= month),
  );
  const links = billingLinks(student);
  const zero = plan !== undefined && plan.expectedAmountCents === 0;
  return {
    withoutPlan: !plan,
    hadPlan: current !== null || history.length > 0,
    text: !plan
      ? null
      : zero
        ? `${plan.planName}, não sai mensalidade`
        : `${plan.planName}, ${formatBRL(plan.expectedAmountCents)}, vence no dia ${plan.effectiveDueDay}`,
    firstDue: nextDueMonth(links),
    charges: nextDueMonth(links, month) !== null,
    free: !zero ? null : plan.discountKind === "scholarship" ? "scholarship" : "discount",
  };
}
type BriefPlan = StudentPlan & { discountKind: DiscountKind; effectiveDueDay: number };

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

/** O primeiro mês da cobrança (Sprint 19a): "Este mês" começa hoje; "Mês que vem", no dia 1º. */
export type FirstMonthChoice = "this" | "next" | "other";

/** As escolhas que valem para o aluno e o dia de cada uma. `lastEndedOn`: o fim do plano de antes, se houve um. */
export function firstMonthDates(
  today: string,
  lastEndedOn: string | null,
): { this: string | null; next: string | null } {
  const month = competenceOf(today);
  const next = addMonths(month, 1);
  return {
    // Com o plano de antes valendo em algum dia deste mês, quem cobra o mês é ele.
    this: lastEndedOn === null || lastEndedOn < month ? today : null,
    next: lastEndedOn === null || lastEndedOn < next ? next : null,
  };
}

/** O início que já vem marcado: o mês que vem (T3) ou, com o plano de antes ainda valendo lá, o dia seguinte ao fim dele. */
export const suggestedStart = (today: string, lastEndedOn: string | null): string =>
  firstMonthDates(today, lastEndedOn).next ?? firstStartDate(today, lastEndedOn);

/**
 * O que começar em `startsOn` quer dizer, numa linha: o primeiro mês cobrado, o valor e o vencimento e, quando o plano de
 * antes já acabou, que o mês de hoje fica sem cobrança. `amountCents` null: o plano ainda não foi escolhido.
 */
export function firstChargeText({
  startsOn,
  today,
  dueDay,
  defaultDueDay,
  amountCents,
  lastEndedOn,
}: {
  startsOn: string;
  today: string;
  /** Como foi digitado: em branco, ou se não vale, conta o da academia. */
  dueDay: string;
  defaultDueDay: number;
  amountCents: number | null;
  lastEndedOn: string | null;
}): string {
  if (!isCalendarDate(startsOn)) return "";
  if (amountCents === 0) return "Sem mensalidade: bolsa ou desconto total.";
  const typed = /^\d{1,2}$/.test(dueDay.trim()) ? Number(dueDay) : 0;
  const day = typed >= 1 && typed <= 31 ? typed : defaultDueDay;
  const month = competenceOf(startsOn);
  const competence = lastEndedOn !== null && lastEndedOn >= month ? addMonths(month, 1) : month;
  const { dueOn, moved } = generatedDueOn({ competence, dueDay: day, startsOn }, today);
  const amount = amountCents === null ? "" : `, ${formatBRL(amountCents)}`;
  const thisMonth = competenceOf(today);
  // Acabou antes deste mês, e o novo só entra no que vem: ninguém cobra este.
  const skipped =
    lastEndedOn !== null && lastEndedOn < thisMonth && competence === addMonths(thisMonth, 1)
      ? ` ${competenceTitle(thisMonth).split(" ")[0]} não é cobrado.`
      : "";
  return `${competenceTitle(competence)}${amount}, vence em ${formatDateBR(dueOn)}${moved ? " se for gerada hoje" : ""}.${skipped}`;
}

/**
 * "Trocar de plano". `restart`: o plano atual ainda não começou (ou começa hoje) e não tem mensalidade, então o novo
 * vale desde o mesmo início: a tela anula a ligação e liga de novo (o banco recusa trocar antes do início). Senão,
 * `suggested` é uma data que o banco aceita: hoje ou, se o plano só começa depois ou já tem mensalidade de um mês à
 * frente, o mês seguinte ao último que fica no plano atual (`kept`).
 */
export function switchPlanForm(
  plan: Pick<StudentPlan, "startsOn" | "billedCompetences">,
  today: string,
): { restart: boolean; suggested: string; kept: string | null } {
  const lastBilled = plan.billedCompetences.at(-1) ?? "";
  const ahead = plan.startsOn >= today || lastBilled >= today;
  if (!ahead) return { restart: false, suggested: today, kept: null };
  const start = competenceOf(plan.startsOn);
  const last = lastBilled > start ? lastBilled : start;
  return {
    restart: lastBilled === "",
    suggested: addMonths(last, 1),
    kept: lastBilled === "" ? null : last,
  };
}

/** O motivo que já vem escrito quando se anula só para trocar de plano. Dá para mudar. */
export const SWITCH_REASON = "Troca de plano antes do primeiro mês.";

/** Anulou para trocar de plano? O banco só guarda o motivo: vale o que já vem escrito, também com algo a mais no fim. */
const voidedToSwitch = (reason: string | null) => /^\s*troca de plano\b/i.test(reason ?? "");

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
 * No lugar do plano atual, sem nenhuma ligação aberta: até quando vale a última encerrada ou, se ela já acabou, o
 * último mês que ainda sai se alguém o gerar. Com ele, passado ou não, a ficha não diz que o aluno não recebe
 * mensalidade. null: não recebe mesmo.
 */
export function endingPlanText(
  student: StudentPlans,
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
  const { today, studentArchived, history } = student;
  const plan = lastEndedPlan(history);
  if (!plan) return null;
  const links = studentArchived ? [] : billingLinks(student);
  const first = nextDueMonth(links);
  const due = lastDueMonth(links);
  const over = plan.endsOn < today;
  if (over && !due && !warned) return null;
  const end = formatDateBR(plan.endsOn);
  const period =
    plan.startsOn > today ? `de ${formatDateBR(plan.startsOn)} a ${end}` : `até ${end}`;
  const now = `O plano ${plan.planName} ${over ? `acabou em ${end}` : `vale ${period}`}.`;
  if (warned) return now;
  // Sem valor (bolsa) não há mensalidade; com valor, o mês do último dia vem cheio.
  const charges = links.at(-1)?.charges ?? false;
  const last = [due ?? "", ...links.flatMap((l) => l.billed)].toSorted().at(-1);
  const after =
    first && due && (over || !charges)
      ? notBilledText({ first, last: due, gaps: hasGaps(links, first, due) })
      : charges && last
        ? `O aluno recebe mensalidade até ${formatCompetence(last)} e, depois disso, fica sem plano.`
        : "Depois disso, o aluno fica sem plano.";
  const fix = canCorrect ? " Se o último dia está errado, corrija-o em Planos anteriores." : "";
  return `${now} ${after}${fix}`;
}

/**
 * O formulário "Encerrar plano": o primeiro dia que o banco aceita (nem antes do início, nem de um mês que
 * já tem mensalidade), a data com que ele nasce e a dica, com a mesma saída da ficha.
 */
export function endPlanForm(
  plan: Pick<StudentPlan, "planName" | "startsOn" | "billedCompetences">,
  today: string,
): { earliest: string; suggested: string; hint: string } {
  const lastBilled = plan.billedCompetences.at(-1) ?? "";
  const earliest = lastBilled > plan.startsOn ? lastBilled : plan.startsOn;
  const starts = plan.startsOn > today ? "começa" : "começou";
  const hint = `O plano ${plan.planName} ${starts} em ${formatDateBR(plan.startsOn)}. O último dia conta.`;
  return {
    earliest,
    suggested: earliest > today ? earliest : today,
    hint: notStarted(plan, today) ? `${hint} Se ele não vai começar, use “Anular ligação”.` : hint,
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

/**
 * O que "Ligar a um plano" traz da ligação que acabou de ser anulada, e a frase que diz de onde veio. `switchNote`: a
 * frase de quem anulou para trocar de plano (o segundo passo), em que o plano não vem.
 */
export type LinkToRedo = {
  planId: string;
  startsOn: string;
  dueDay: number | null;
  note: string;
  switchNote: string;
};

/** Depois disto, o começo antigo cobraria os meses do meio sem ninguém notar. */
const REDO_DAYS = 7;

type RedoLink = PlanLink & {
  planId: string;
  dueDay: number | null;
  discountKind: DiscountKind;
  discountValue: number | null;
  createdAt: string;
  voidReason: string | null;
};

/**
 * Quem anula para dar o desconto liga de novo com o mesmo plano, a mesma data e o mesmo vencimento, e em branco eles
 * mudavam sem aviso (ensaio do piloto). Vale para a última anulada, há até uma semana e sem outra ligação feita depois.
 * O desconto não vem: é ele que se quer mudar. A data não vem se outro plano ainda vale ou já ocupa aquele dia: aí vale a de sempre
 * (firstStartDate), que nunca fica no passado. O dia seguinte ao fim dele podia ser de meses atrás, e a academia
 * cobraria os meses que o aluno passou sem plano. Anulada para trocar de plano, e a troca parou no meio: o plano também
 * não vem, porque salvar sem olhar a desfazia.
 */
export function linkToRedo(
  student: {
    today: string;
    defaultDueDay: number;
    current: object | null;
    history: readonly RedoLink[];
  },
  plans: readonly PlanOption[],
  timeZone: string,
): LinkToRedo | null {
  const { today, history } = student;
  if (student.current) return null;
  const at = (instant: string | null) => Date.parse(instant ?? "") || 0;
  const link = history.toSorted((a, b) => at(b.voidedAt) - at(a.voidedAt))[0];
  if (!link?.voidedAt || history.some((p) => at(p.createdAt) > at(link.voidedAt))) return null;
  if (todayIn(timeZone, new Date(link.voidedAt)) < addDaysIso(today, -REDO_DAYS)) return null;

  const last = lastEndedPlan(history);
  const taken = last && (last.endsOn >= today || last.endsOn >= link.startsOn) ? last : null;
  const startsOn = taken ? firstStartDate(today, taken.endsOn) : link.startsOn;
  const moved =
    taken && startsOn !== link.startsOn
      ? [
          `A data de início mudou, de ${formatDateBR(link.startsOn)} para ${startsOn === today ? "hoje" : formatDateBR(startsOn)}, porque o plano ${taken.planName} ${taken.endsOn < today ? "foi" : "vale"} até ${formatDateBR(taken.endsOn)}.`,
        ]
      : [];
  const switching = voidedToSwitch(link.voidReason);
  const hasPlan = !switching && plans.some((p) => p.id === link.planId);
  const due =
    link.dueDay === null
      ? `o vencimento (o padrão da academia, dia ${student.defaultDueDay})`
      : `o vencimento (dia ${link.dueDay})`;
  const came = [
    ...(hasPlan ? ["o plano"] : []),
    ...(moved.length === 0 ? ["a data de início"] : []),
    due,
  ];
  const list = new Intl.ListFormat("pt-BR").format(came);
  const discount =
    link.discountKind === "none"
      ? []
      : [`Ela tinha ${redoDiscountText(link)}: escolha o desconto de novo.`];
  const dates = [
    ...(moved.length === 0
      ? [`O início, ${formatDateBR(startsOn)}, e ${due} são os de antes.`]
      : [sentence(`${due} é o de antes`), ...moved]),
    ...discount,
  ];
  const cameNote = [
    `${list.charAt(0).toUpperCase()}${list.slice(1)} ${came.length > 1 ? "vieram" : "veio"} da ligação anulada.`,
    ...moved,
    ...(hasPlan ? [] : ["O plano dela foi arquivado: escolha outro."]),
    "Mude o que precisar.",
    ...discount,
  ].join(" ");
  const switchNote = [
    `Passo 2 de 2: escolha o plano novo. A ligação com o plano ${link.planName} foi anulada, e o aluno fica sem plano até você salvar.`,
    ...dates,
  ].join(" ");
  const note = switching
    ? [
        `A troca de plano parou no meio: a ligação com o plano ${link.planName} foi anulada, e o aluno está sem plano. Escolha o plano novo.`,
        ...dates,
      ].join(" ")
    : cameNote;
  return { planId: hasPlan ? link.planId : "", startsOn, dueDay: link.dueDay, note, switchNote };
}

const redoDiscountText = ({ discountKind, discountValue }: RedoLink) =>
  discountKind === "scholarship" ? "bolsa integral" : discountText(discountKind, discountValue);

/** `link`: a ligação que se quer anular, a aberta ou uma de Planos anteriores. */
export function voidNotice(link: StudentPlan, student: StudentPlans): VoidNotice {
  const { today, studentStatus: status, studentArchived: archived, current, history } = student;
  const effect = `Anular desfaz a ligação com o plano ${link.planName} desde o início, em ${formatDateBR(link.startsOn)}. Ela fica em Planos anteriores como anulada, com o motivo.`;
  // Uma ligação antiga: a atual é outra.
  if (current && current.id !== link.id) return { effect, next: "O plano atual não muda." };
  const others = history.filter((p) => p.id !== link.id);
  // Quem anula para ele deixar de pagar lê o que a ficha dirá depois, e não que é para ligar de novo.
  if (isAway(status) && !archived) {
    const left = { ...student, current: null, history: others };
    const after =
      endingPlanText(left, { warned: false, canCorrect: false }) ??
      "O aluno fica sem plano e não recebe mensalidade.";
    const back = "Se ele voltar, dá para ligar um plano quando o status for Ativo.";
    return { effect, next: `${after} ${back}` };
  }
  const previous = endedBySwitch(others, link.startsOn);
  const stillRuns = previous !== null && previous.endsOn >= today;
  const after = canSubscribeStudent(status, archived)
    ? linkAgainText(link, lastEndedPlan(others), today)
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
 * certa é antes, que o último dia dele precisa ser corrigido primeiro. O que já vem preenchido é a conta de linkToRedo.
 */
function linkAgainText(
  link: { startsOn: string },
  last: Ended<PlanLink> | null,
  today: string,
): string {
  const next = last ? neighborDay(last.endsOn, 1) : null;
  if (!last || !next || (next < link.startsOn && last.endsOn < today))
    return "Depois de anular, ligue o aluno de novo. A data de início e o vencimento já vêm preenchidos.";
  // A data sugerida é a de hoje, e daí para trás só os dias do outro plano pedem correção.
  const past = next > link.startsOn && next < today;
  const again = past
    ? "Depois de anular, ligue o aluno de novo. A data de início vem com o dia de hoje, e o vencimento já vem preenchido."
    : `Depois de anular, ligue o aluno de novo a partir de ${formatDateBR(next)}. O vencimento já vem preenchido.`;
  const before = past ? `uma data até ${formatDateBR(last.endsOn)}` : "uma data anterior";
  return lastDayLimits(last)
    ? `${again} Para ${before}, corrija primeiro o último dia do plano ${last.planName}, em Planos anteriores.`
    : again;
}
