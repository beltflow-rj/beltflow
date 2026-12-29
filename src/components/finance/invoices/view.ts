import { addDaysIso } from "@/lib/classes/domain";
import { SEARCH_QUERY_MAX } from "@/lib/classes/search";
import {
  addMonths,
  type ChargedStudent,
  competenceMonth,
  DUE_SOON_DAYS,
  formatCompetence,
  type GenerationDueDate,
  type GenerationPreview,
  generationTotal,
  INVOICE_FILTERS,
  type InvoiceFilter,
  type InvoiceStatus,
  isCompetence,
  isInvoiceFilter,
  isPending,
  type StoppedOwing,
} from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, type StudentStatus } from "@/lib/students/domain";

// Estado da tela "Financeiro" (/finance) que vem da URL (?month=, ?status=, ?q=) e os textos
// derivados, sem dependência de servidor (testado em tests/unit/finance-invoices-view.test.ts).
// Nada de valor ou dado de aluno na URL: só o mês, a situação e a busca (plano, seção 8).

/** Primeira competência que a tela aceita (a mesma de isCompetence). */
export const MIN_COMPETENCE = "2000-01-01";
/** Busca pelo aluno, pelo responsável ou pela matrícula: o mesmo limite da busca de alunos. */
export const FINANCE_SEARCH_MAX = SEARCH_QUERY_MAX;
/** Quantos meses para trás o seletor de mês lista (as setas chegam aos mais antigos). */
export const MONTH_OPTIONS_BACK = 23;

function one(value: unknown): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v : undefined;
}

export type FinanceMonthView = {
  /** Competência mostrada ("AAAA-MM-01"). */
  competence: string;
  /** A mesma, no formato do parâmetro ("AAAA-MM"). */
  month: string;
  /** Veio um ?month= que não vale (formato, antes de 2000 ou depois do mês seguinte): mostra o atual. */
  rejected: boolean;
  /** Mês anterior e seguinte ("AAAA-MM"), ou null no limite. */
  previous: string | null;
  next: string | null;
  /** É o mês de hoje (fuso da academia)? */
  isCurrent: boolean;
};

/**
 * Lê o ?month= ("AAAA-MM"): vale de 2000-01 até `maxCompetence` (o mês seguinte ao de hoje, o
 * último que generate_invoices aceita). Vazio = mês de hoje; inválido = mês de hoje com aviso.
 */
export function financeMonthView(
  param: unknown,
  settings: { currentCompetence: string; maxCompetence: string },
): FinanceMonthView {
  const raw = one(param)?.trim() ?? "";
  const asked = /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? `${raw}-01` : null;
  const valid = asked !== null && isCompetence(asked) && asked <= settings.maxCompetence;
  const competence = valid ? asked : settings.currentCompetence;
  const previous = addMonths(competence, -1);
  const next = addMonths(competence, 1);
  return {
    competence,
    month: competenceMonth(competence),
    rejected: raw !== "" && !valid,
    previous: previous >= MIN_COMPETENCE ? competenceMonth(previous) : null,
    next: next <= settings.maxCompetence ? competenceMonth(next) : null,
    isCurrent: competence === settings.currentCompetence,
  };
}

/**
 * Meses do seletor ("AAAA-MM"), do mais novo ao mais antigo: de `maxCompetence` até
 * MONTH_OPTIONS_BACK meses antes do atual, mais o mês mostrado se for mais antigo.
 */
export function monthOptions(
  shown: string,
  settings: { currentCompetence: string; maxCompetence: string },
): string[] {
  const out: string[] = [];
  const oldest = addMonths(settings.currentCompetence, -MONTH_OPTIONS_BACK);
  for (let c = settings.maxCompetence; c >= oldest && c >= MIN_COMPETENCE; c = addMonths(c, -1)) {
    out.push(competenceMonth(c));
  }
  if (!out.includes(shown)) out.push(shown);
  return out;
}

/** ?status= → filtro da lista; ausente ou desconhecido = "all". */
export function parseInvoiceFilter(param: unknown): InvoiceFilter {
  const raw = one(param);
  return isInvoiceFilter(raw) ? raw : "all";
}

/** ?q= → texto da busca (até FINANCE_SEARCH_MAX, sem espaços nas pontas). */
export function parseFinanceSearch(param: unknown): string {
  return (one(param) ?? "").slice(0, FINANCE_SEARCH_MAX).trim();
}

/** Ordem dos filtros na tela. */
export const FILTER_ORDER: readonly InvoiceFilter[] = INVOICE_FILTERS;

/**
 * Endereço da tela com mês, situação e busca. O mês de hoje, "Todas" e a busca vazia ficam fora
 * da URL (o endereço do menu é o do mês de hoje).
 */
export function financeHref(
  slug: string,
  next: { month: string; status: InvoiceFilter; q: string },
  currentMonth: string,
): string {
  const usp = new URLSearchParams();
  if (next.month !== currentMonth) usp.set("month", next.month);
  if (next.status !== "all") usp.set("status", next.status);
  if (next.q) usp.set("q", next.q);
  const s = usp.toString();
  return s ? `/app/${slug}/finance?${s}` : `/app/${slug}/finance`;
}

/** Centavos → valor do campo em reais ("18000" → "180,00"), sem separador de milhar. */
export function centsToInput(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  return `${Math.floor(safe / 100)},${String(safe % 100).padStart(2, "0")}`;
}

/** "12,5%" (uma casa, vírgula). */
export function formatPercent(rate: number): string {
  return `${rate.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** "1 mensalidade" / "3 mensalidades". */
export function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

/**
 * Período da inadimplência, como a RPC finance_summary calcula: mensalidades do mês (não
 * canceladas) com vencimento ANTES de hoje, no fuso da academia.
 */
export function delinquencyPeriod(monthLabel: string, today: string): string {
  return `Mensalidades de ${monthLabel} com vencimento antes de ${formatDateBR(today)}.`;
}

/**
 * A busca e os filtros somem no mês sem nenhuma mensalidade, porque não teriam o que achar. Menos quando há o que vence em
 * breve: no fim do mês, isso já é do mês que vem.
 */
export const showsInvoiceFilters = (list: { found: number; filtered: boolean; dueSoon: number }) =>
  list.found > 0 || list.filtered || list.dueSoon > 0;

/** "Vence em breve": o que a lista tem. Só mostra o que já foi gerado, e no fim do mês isso importa. */
export const dueSoonText = (today: string): string =>
  `Vencem de ${formatDateBR(today)} a ${formatDateBR(addDaysIso(today, DUE_SOON_DAYS))}, de qualquer mês. Só entram as mensalidades já geradas. No WhatsApp, nada sai sozinho: quem envia é você.`;

/** Junto do Recebido: o que se paga adiantado em dezembro entra em janeiro. */
export const RECEIVED_BY_MONTH =
  "Conta pelo mês da mensalidade, e não pelo dia em que o dinheiro entrou.";

export const DELINQUENCY_FORMULA = "Valor vencido em aberto ÷ valor vencido no período.";

/** O que cada linha da lista oferece a quem grava (dono e financeiro). */
export type InvoiceRowActions = {
  /** "Registrar pagamento": em aberto ou parcial, com saldo. */
  pay: boolean;
  /** "Cancelar mensalidade": em aberto e sem pagamento ativo (com pagamento, estorne antes). */
  cancel: boolean;
  /** Parcial: não cancela; a linha explica que é preciso estornar os pagamentos antes. */
  cancelNeedsReversal: boolean;
};

export function invoiceRowActions(
  invoice: { status: InvoiceStatus; paidCents: number; balanceCents: number },
  canManage: boolean,
): InvoiceRowActions {
  if (!canManage) return { pay: false, cancel: false, cancelNeedsReversal: false };
  const pending = isPending(invoice.status);
  return {
    pay: pending && invoice.balanceCents > 0,
    cancel: invoice.status === "open" && invoice.paidCents === 0,
    cancelNeedsReversal: pending && invoice.paidCents > 0,
  };
}

/**
 * Textos do formulário "Registrar pagamento", os mesmos na folha da tela Financeiro e no
 * formulário da ficha do aluno (a mesma ação tem o mesmo nome e a mesma explicação nos dois).
 */
export const PAYMENT_AMOUNT_HINT =
  "Sugerido: o que falta. Pode ser menos: a mensalidade fica Parcial até completar o valor.";
export const PAYMENT_DATE_HINT = "Não pode ser no futuro.";
export const PAYMENT_REFERENCE_HINT =
  "Ex.: identificador do Pix ou número do recibo. Não registre dados bancários.";

export const CANCEL_NEEDS_REVERSAL_TEXT =
  "Esta mensalidade tem pagamento. Para cancelar, estorne os pagamentos na ficha do aluno.";

/** Como cobrar o mês depois de cancelar a mensalidade. A geração pula o aluno arquivado. */
export function billAgainText(archived: boolean): string {
  return archived
    ? "Para cobrar este mês depois, é preciso desarquivar o aluno (dono ou administrador) e usar “Gerar de novo”, em Gerar mensalidades."
    : "Para cobrar este mês depois, use “Gerar de novo”, em Gerar mensalidades.";
}

/** "aluno afastado", "aluno arquivado"... para quem parou; null para os outros. */
export function studentSituation(status: StudentStatus, archived: boolean): string | null {
  if (archived) return "aluno arquivado";
  if (status === "on_leave") return "aluno afastado";
  if (status === "inactive") return "aluno inativo";
  if (status === "cancelled") return "aluno cancelado";
  return null;
}

/** O vencimento que passou para daqui a 7 dias; null se nenhum passou. */
export function movedDueLine(count: number, dueOn: string): string | null {
  if (count === 0) return null;
  return count === 1
    ? `O vencimento de 1 seria hoje ou já passou: ela vence em ${formatDateBR(dueOn)}.`
    : `O vencimento de ${count} seria hoje ou já passou: elas vencem em ${formatDateBR(dueOn)}.`;
}

/** Até quantos vencimentos diferentes a prévia mostra um por um. */
const DUE_DATES_LISTED = 4;

/** "10/03", "80 em 05/03 e 24 em 10/03" ou, em mais de 4 dias diferentes, "de 05/03 a 28/03". */
export function dueDatesText(dueDates: readonly GenerationDueDate[]): string {
  const day = (dueOn: string) => formatDateBR(dueOn).slice(0, 5);
  const [first, ...others] = dueDates;
  const last = others.at(-1);
  if (!first) return "";
  if (!last) return day(first.dueOn);
  if (dueDates.length > DUE_DATES_LISTED) return `de ${day(first.dueOn)} a ${day(last.dueOn)}`;
  return new Intl.ListFormat("pt-BR").format(dueDates.map((d) => `${d.count} em ${day(d.dueOn)}`));
}

/** Quantos nomes aparecem de saída; os demais abrem no toque. */
export const NAMES_LISTED = 10;

/** O que um grupo de nomes diz: o porquê e, só na academia que grava, a saída. */
export type ReviewGroupText = { reason: string; next: string };

/**
 * Como tirar o grupo da conta do mês, com o botão que a ficha de cada um tem (planSteps). Encerrar e corrigir
 * dizem até que dia: com o último dia dentro do mês, a mensalidade sai do mesmo jeito. Com mais de um caso no
 * grupo, o primeiro vale para todos, e os outros dizem para quem são. Quando a saída é só daquele aluno, quem a
 * diz é o aviso da ficha: também a de quem já tem mensalidade de um mês depois, a não ser num mês que já passou
 * (`past`), em que o que resta é gerar e cancelar.
 */
function stopChargingText(
  students: readonly ChargedStudent[],
  competence: string,
  past: boolean,
): string {
  const has = (exit: ChargedStudent["exit"]) => students.some((s) => s.exit === exit);
  const lastDay = formatDateBR(addDaysIso(competence, -1));
  const inHistory = "na ficha, em Planos anteriores";
  const texts: string[] = [];
  if (has("end")) texts.push(`encerre o plano na ficha, com o último dia até ${lastDay}.`);
  if (has("correct")) {
    const correct = `use “Corrigir último dia” ${inHistory}, com um dia até ${lastDay}.`;
    texts.push(texts.length > 0 ? `Se o plano já tem último dia, ${correct}` : correct);
  }
  if (has("void")) {
    texts.push(
      texts.length > 0
        ? `Se o plano começa em ${formatCompetence(competence)} ou depois, use “Anular ligação”.`
        : "use “Anular ligação” na ficha: encerrar o plano não tira o primeiro mês da conta.",
    );
  }
  if (past && has("ahead")) {
    const cancel = "cancele a mensalidade dele depois de gerar.";
    texts.push(texts.length > 0 ? `Se ele já tem mensalidade de um mês depois, ${cancel}` : cancel);
  }
  if (has("notice") || (!past && has("ahead")))
    texts.push(
      texts.length > 0 ? "Se a ficha disser outra coisa, siga a ficha." : "siga o aviso da ficha.",
    );
  return texts.join(" ");
}

/** Os grupos de alunos para conferir antes de gerar o mês e, em `toCancel`, depois. */
export function reviewTexts(
  competence: string,
  {
    left,
    onLeave,
    past,
    canChangeStatus = false,
  }: {
    left: readonly ChargedStudent[];
    onLeave: readonly ChargedStudent[];
    past: boolean;
    /** O financeiro não muda status: a saída dele é avisar quem muda. */
    canChangeStatus?: boolean;
  },
): Record<"left" | "onLeave" | "toCancel" | "withoutPlan" | "trial", ReviewGroupText> {
  const plan = (students: readonly ChargedStudent[]) =>
    students.some((s) => s.endsOn !== null)
      ? `o plano ainda vale em ${formatCompetence(competence)}: o mês do último dia é cobrado inteiro.`
      : "o plano continua aberto.";
  return {
    left: {
      reason: `O aluno saiu, mas ${plan(left)}`,
      next: `Se ele não vai mais pagar, ${stopChargingText(left, competence, past)}`,
    },
    onLeave: {
      reason: `O aluno se afastou, mas ${plan(onLeave)}`,
      next: `Se ele não vai pagar, ${stopChargingText(onLeave, competence, past)}`,
    },
    toCancel: {
      reason: `O aluno já não treinava quando a mensalidade de ${formatCompetence(competence)} saiu.`,
      next: `Se ele não vai pagar, cancele a mensalidade dele em “Mensalidades de ${formatCompetence(competence)}”, abaixo.`,
    },
    withoutPlan: {
      reason: `Sem plano, a mensalidade de ${formatCompetence(competence)} não sai.`,
      next: "Ligue um plano na ficha do aluno. Para quem treina de graça, escolha o desconto “Bolsa”.",
    },
    trial: {
      reason: "Quem veio experimentar não paga mensalidade.",
      next: canChangeStatus
        ? "Se algum já se matriculou, abra a ficha, mude o status para Ativo e ligue um plano."
        : "Se algum já se matriculou, avise o dono ou um administrador, que muda o status. O plano você liga na ficha.",
    },
  };
}

/** Quem parou e tem a mensalidade do mês em aberto (listStoppedOwing). Nada é cancelado sozinho: a saída é da pessoa. */
export function stoppedOwingText(monthLabel: string, canManage: boolean): ReviewGroupText {
  return {
    reason: `A mensalidade de ${monthLabel} continua em aberto. Nada é cancelado sozinho.`,
    next: canManage
      ? `Se ele não vai pagar, cancele a mensalidade dele em “Mensalidades de ${monthLabel}”, abaixo. Na ficha, em Mensalidades, veja como parar as próximas.`
      : "Se ele não vai pagar, avise o dono ou o financeiro.",
  };
}

/** Depois do nome: "aluno afastado, falta R$ 180,00". */
export function stoppedOwingNote(student: StoppedOwing): string {
  return `${studentSituation(student.status, student.archived)}, falta ${formatBRL(student.balanceCents)}`;
}

/** Depois do nome: "entrou há 14 dias". */
export function trialDaysText(days: number): string {
  return days === 0 ? "entrou hoje" : `entrou há ${plural(days, "dia", "dias")}`;
}

/** A pergunta antes de gerar o mês: quantas e quanto. Sem a prévia, o número só aparece depois. */
export function generateConfirmText(preview: GenerationPreview | null, monthLabel: string): string {
  return preview
    ? `Confirma a geração de ${plural(preview.toCreate, "mensalidade", "mensalidades")} de ${monthLabel}, no total de ${formatBRL(preview.totalCents)}?`
    : `Confirma a geração das mensalidades de ${monthLabel}? O número aparece em seguida.`;
}

/** Antes dos nomes de quem teve a mensalidade do mês cancelada. */
export function cancelledStudentsLine(count: number): string {
  return count === 1
    ? "1 aluno teve a mensalidade deste mês cancelada:"
    : `${count} alunos tiveram a mensalidade deste mês cancelada:`;
}

/** O que a confirmação de "Gerar de novo" diz: quem recebe, o que mais sai junto, o total de tudo e quando vence. */
export function regenerateConfirmLines(preview: GenerationPreview): string[] {
  const n = preview.cancelled.length;
  const moved = preview.moved + preview.cancelled.filter((s) => s.moved).length;
  const total = generationTotal(preview, true);
  return [
    n === 1
      ? "Gerar de novo para o aluno que teve a mensalidade cancelada? A cancelada continua na lista, e ele recebe uma nova, com o valor de hoje do primeiro plano dele neste mês."
      : `Gerar de novo para os ${n} alunos que tiveram a mensalidade cancelada? As canceladas continuam na lista, e cada um recebe uma nova, com o valor de hoje do primeiro plano dele neste mês.`,
    preview.toCreate === 0
      ? null
      : preview.toCreate === 1
        ? "Junto, sai 1 mensalidade que ainda falta neste mês."
        : `Junto, saem ${preview.toCreate} mensalidades que ainda faltam neste mês.`,
    `Total: ${formatBRL(total.cents)} em ${plural(total.count, "mensalidade", "mensalidades")}. ${total.dueDates.length === 1 ? "Vencimento" : "Vencimentos"}: ${dueDatesText(total.dueDates)}.`,
    movedDueLine(moved, preview.movedDueOn),
  ].filter((line) => line !== null);
}

/** Antes dos nomes de quem recebe. Com o mês já gerado, diz que são só os que faltavam. */
export function generationStudentsLine({
  students,
  alreadyGenerated,
}: Pick<GenerationPreview, "students" | "alreadyGenerated">): string {
  if (alreadyGenerated > 0)
    return students.length > NAMES_LISTED
      ? "São só os alunos que ainda não têm a mensalidade deste mês."
      : "Só quem ainda não tem a mensalidade deste mês:";
  return "De quem:";
}

/** Linhas da prévia de "Gerar mensalidades" (só as que têm número). */
export function generationPreviewLines(preview: GenerationPreview): string[] {
  const lines = [
    preview.toCreate === 1
      ? "1 mensalidade será gerada."
      : `${preview.toCreate} mensalidades serão geradas.`,
  ];
  const moved = movedDueLine(preview.moved, preview.movedDueOn);
  if (moved) lines.push(moved);
  if (preview.alreadyGenerated > 0) {
    lines.push(
      preview.alreadyGenerated === 1
        ? "1 aluno já tem a mensalidade deste mês."
        : `${preview.alreadyGenerated} alunos já têm a mensalidade deste mês.`,
    );
  }
  if (preview.zeroAmount > 0) {
    lines.push(
      preview.zeroAmount === 1
        ? "1 aluno com bolsa ou desconto total não paga este mês."
        : `${preview.zeroAmount} alunos com bolsa ou desconto total não pagam este mês.`,
    );
  }
  return lines;
}

export type EmptyInvoicesState = {
  title: string;
  text: string;
  /** Link de próximo passo: os planos, outro mês ("AAAA-MM") ou nenhum. */
  link: "plans" | { month: string } | null;
};

/**
 * Lista vazia: o texto diz o próximo passo. Com filtro ou busca, só avisa (o "Limpar filtros" fica
 * ao lado). Sem plano ativo, leva aos planos. Com algo a gerar, aponta para "Gerar mensalidades". Com os
 * planos começando depois (logo depois de importar a planilha), leva ao mês em que começam.
 */
export function emptyInvoicesState(input: {
  filtered: boolean;
  /** "Vence em breve", sem busca. */
  dueSoon?: boolean;
  canManage: boolean;
  monthLabel: string;
  /** O último mês que a tela abre. */
  maxCompetence: string;
  /** null = não deu para conferir (a tela não afirma nada sobre os planos). */
  hasActivePlans: boolean | null;
  /** Prévia da geração (só para quem grava e em mês que aceita geração); null = sem prévia. */
  preview: GenerationPreview | null;
}): EmptyInvoicesState {
  const { filtered, canManage, monthLabel, maxCompetence, hasActivePlans, preview } = input;
  if (input.dueSoon) {
    return {
      title: `Nenhuma mensalidade vence nos próximos ${DUE_SOON_DAYS} dias.`,
      text: "Se o mês que vem ainda não foi gerado, as mensalidades dele não aparecem aqui.",
      link: null,
    };
  }
  if (filtered) {
    return {
      title: "Nenhuma mensalidade com esse filtro.",
      text: "Troque a situação ou a busca, ou limpe os filtros.",
      link: null,
    };
  }
  const title = `Nenhuma mensalidade em ${monthLabel}.`;
  if (hasActivePlans === false) {
    return {
      title,
      text: canManage
        ? "Cadastre um plano e ligue cada aluno a ele na ficha do aluno. Depois, gere as mensalidades do mês."
        : "A academia ainda não tem plano de mensalidade. O dono ou o financeiro cadastra os planos.",
      link: canManage ? "plans" : null,
    };
  }
  if (!canManage) {
    return {
      title,
      text: "O dono ou o financeiro gera as mensalidades de cada mês.",
      link: null,
    };
  }
  if (preview && preview.toCreate > 0) {
    return { title, text: "Use “Gerar mensalidades” acima para criar as do mês.", link: null };
  }
  if (preview?.nextPlanMonth) {
    const next = preview.nextPlanMonth;
    return {
      title,
      text: `${preview.zeroAmount > 0 ? "Quem já tem plano neste mês não paga (bolsa ou desconto total). Os outros planos" : "Os planos dos alunos"} começam em ${formatCompetence(next)}.`,
      link: next <= maxCompetence ? { month: competenceMonth(next) } : null,
    };
  }
  if (preview && preview.zeroAmount > 0) {
    return {
      title,
      text: "Os alunos com plano neste mês têm bolsa ou desconto total: não há o que cobrar.",
      link: null,
    };
  }
  if (preview) {
    return {
      title,
      text: "Nenhum aluno tem plano neste mês. Ligue os alunos a um plano na ficha de cada aluno.",
      link: "plans",
    };
  }
  return { title, text: "Gere as mensalidades do mês para elas aparecerem aqui.", link: null };
}
