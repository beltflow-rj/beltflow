import { daysBetween } from "@/lib/billing/domain";
import { WEEKDAY_LABELS, weekdayOf } from "@/lib/classes/domain";
import { punctuationAsSpace } from "@/lib/classes/search";
import { formatCompetence, type PaymentMethod } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, formatRegistration, nameKey } from "@/lib/students/domain";

// Vários pagamentos de uma vez (Sprint 17b): os tipos, a busca e os textos que a tela e a ação usam, sem
// dependência de servidor (testados em tests/unit/finance-batch-payments-view.test.ts).

/** Quantos pagamentos vão por vez. A ação também recusa mais. */
export const BATCH_MAX = 50;

/** Um pagamento que o aluno já tem, não estornado. */
export type DayPayment = { id: string; paidOn: string; amountCents: number; method: PaymentMethod };

/** Uma mensalidade a receber, com o mínimo que a tela precisa. */
export type PendingInvoice = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: number;
  /** Outro aluno da academia tem o mesmo nome: a matrícula vai junto. */
  homonym: boolean;
  /** Todos os responsáveis, o legal primeiro. */
  guardians: string[];
  competence: string;
  dueOn: string;
  /** O que falta: é o valor que se registra. */
  balanceCents: number;
  /** A última mudança da mensalidade no banco. */
  version: string;
  /** Do envio sem resposta: a mensalidade mudou depois da marca, e o valor pode ser outro. A ação a deixa de fora. */
  stale?: boolean;
  /** Os últimos pagamentos do aluno, em qualquer mensalidade: o mesmo Pix não entra duas vezes. */
  payments: DayPayment[];
};

export type BatchPayment = {
  paidOn: string;
  method: PaymentMethod;
  /** O número do envio, um só para todas: o banco separa por mensalidade. */
  requestId: string;
  /** Cada mensalidade com o valor que a tela mostrou. */
  items: { invoiceId: string; amountCents: number; stale?: boolean }[];
  /** Os pagamentos deste dia que a tela avisou que o aluno já tem. */
  shown: string[];
};

/** O envio que ficou sem resposta, como a aba o guardou. */
export type LostBatch = { requestId: string; items: { invoiceId: string; version: string }[] };

/** Por que uma mensalidade ficou de fora. */
export type LeftReason =
  | "paid"
  | "cancelled"
  | "changed"
  | "date"
  | "mismatch"
  /** O aluno tem um pagamento deste dia que a tela não mostrou. */
  | "same_day"
  /** Nem saiu: passou do tempo. */
  | "no_time"
  /** Foi ao banco e não teve resposta clara: pode ter entrado. */
  | "unconfirmed";

export type LeftInvoice = {
  invoiceId: string;
  reason: LeftReason;
  /** O que falta agora, quando mudou. */
  balanceCents?: number;
  /** Os do mesmo dia que a tela não mostrou. */
  payments?: DayPayment[];
};

/** O que o servidor diz de cada mensalidade do envio, na ordem em que ela veio. */
export type BatchResult = {
  recorded: { invoiceId: string; amountCents: number }[];
  left: LeftInvoice[];
};

/** As que não entraram e continuam marcadas: basta tentar de novo. */
export const STAYS_MARKED: ReadonlySet<LeftReason> = new Set([
  "no_time",
  "unconfirmed",
  "same_day",
]);

export const BATCH_MESSAGES = {
  dateRequired: "Escolha a data do pagamento.",
  noneMarked: "Marque pelo menos uma mensalidade.",
  limitReached: `${BATCH_MAX} marcadas, o máximo por vez. Registre estas e continue.`,
  /** Só chegam a quem monta o pedido à mão: a tela não deixa. */
  tooMany: `São até ${BATCH_MAX} pagamentos por vez. Nada foi registrado.`,
  repeated: "A mesma mensalidade veio mais de uma vez. Nada foi registrado.",
  /** A sessão não leva ao login: as marcas se perderiam. */
  sessionEnded:
    "Sua sessão terminou. Entre de novo em outra aba e volte aqui: as marcações continuam nesta tela.",
} as const;

// ---------------------------------------------------------------- o mesmo dia

/** Quantos pagamentos já vistos um envio cita, no máximo: folga de sobra para 50 alunos. */
export const SHOWN_MAX = 500;

/** Os pagamentos que o aluno já tem no dia. `found`: os que só a resposta do servidor contou, por aluno. */
export function dayPayments(
  { studentId, payments }: PendingInvoice,
  paidOn: string,
  found: ReadonlyMap<string, DayPayment[]>,
): DayPayment[] {
  const here = payments.filter((p) => p.paidOn === paidOn);
  const more = (found.get(studentId) ?? []).filter(
    (p) => p.paidOn === paidOn && !here.some((h) => h.id === p.id),
  );
  return [...here, ...more];
}

/** "R$ 180,00 por Pix em 10/12/2026"; vários do dia, com "e". */
function dayPaymentsText(payments: readonly DayPayment[]): string {
  const each = payments.map((p) => `${formatBRL(p.amountCents)} ${BY_METHOD[p.method]}`);
  return `${new Intl.ListFormat("pt-BR").format(each)} em ${formatDateBR(payments[0]!.paidOn)}`;
}

/** "Já tem R$ 180,00 por Pix em 10/12/2026."; null para quem não tem. */
export const alreadyText = (payments: readonly DayPayment[]): string | null =>
  payments.length === 0 ? null : `Já tem ${dayPaymentsText(payments)}.`;

/** Mais que isto, e o ano da data pode estar errado. */
const OLD_DATE_DAYS = 60;

export const BATCH_OLD_DATE = "Esta data é de há mais de dois meses. Confira o ano.";

export const isOldDate = (paidOn: string, today: string) =>
  paidOn !== "" && daysBetween(paidOn, today) > OLD_DATE_DAYS;

// ---------------------------------------------------------------- busca

/** Alguém na lista do Financeiro, com os nomes já em nameKey. */
type Payer = { registrationNumber: number; student: string; guardians: readonly string[] };

/**
 * Quem a busca do Financeiro acha: todas as palavras no nome do aluno ou no de um mesmo responsável, sem acento e com
 * a pontuação como espaço (punctuationAsSpace), ou o número da matrícula. "guardian": só pelo responsável. null: a busca está vazia, e não filtra ninguém.
 */
export function payerMatcher(
  query: string,
): ((payer: Payer) => "student" | "guardian" | null) | null {
  if (!query.trim()) return null;
  const key = punctuationAsSpace(nameKey(query));
  // Só pontuação não acha ninguém.
  if (!key) return () => null;
  const number = /^\d{1,6}$/.test(key) ? Number(key) : null;
  const words = key.split(" ");
  const has = (name: string) => {
    const plain = punctuationAsSpace(name);
    return words.every((word) => plain.includes(word));
  };
  return ({ registrationNumber, student, guardians }) =>
    registrationNumber === number || has(student)
      ? "student"
      : guardians.some(has)
        ? "guardian"
        : null;
}

/** A busca da tela, na lista que já veio (payerMatcher). Vazia, acha todas. */
export function pendingMatcher(
  invoices: readonly PendingInvoice[],
): (query: string) => PendingInvoice[] {
  const payers = invoices.map((i) => ({
    registrationNumber: i.registrationNumber,
    student: nameKey(i.studentName),
    guardians: i.guardians.map(nameKey),
  }));
  return (query) => {
    const match = payerMatcher(query);
    return match ? invoices.filter((_, i) => match(payers[i]!)) : [...invoices];
  };
}

// ---------------------------------------------------------------- textos

export const totalCents = (items: readonly { balanceCents: number }[]) =>
  items.reduce((sum, i) => sum + i.balanceCents, 0);

const payments = (n: number) => (n === 1 ? "1 pagamento" : `${n} pagamentos`);

/** "3 marcadas, 1 fora da busca". */
export function markedCountText(marked: number, hidden: number): string {
  const count =
    marked === 0 ? "Nenhuma marcada" : marked === 1 ? "1 marcada" : `${marked} marcadas`;
  return hidden === 0 ? count : `${count}, ${hidden} fora da busca`;
}

const BY_METHOD: Record<PaymentMethod, string> = {
  pix: "por Pix",
  cash: "em dinheiro",
  card: "no cartão",
  transfer: "por transferência",
  other: "por outra forma",
};

/** "na quarta-feira, 10/03/2027", "no sábado, 13/03/2027". */
function onDay(isoDate: string): string {
  const weekday = weekdayOf(isoDate);
  const article = weekday === 0 || weekday === 6 ? "no" : "na";
  return `${article} ${WEEKDAY_LABELS[weekday].toLowerCase()}, ${formatDateBR(isoDate)}`;
}

/** A frase final, para bater com o extrato. */
export function batchQuestion(
  marked: readonly PendingInvoice[],
  method: PaymentMethod,
  paidOn: string,
): string {
  const total = formatBRL(totalCents(marked));
  const how = `${payments(marked.length)} ${BY_METHOD[method]}`;
  return marked.length === 1
    ? `Registrar ${how}, recebido ${onDay(paidOn)}, de ${total}?`
    : `Registrar ${how}, recebidos ${onDay(paidOn)}, no total de ${total}?`;
}

export const batchSubmitLabel = (n: number) => `Registrar ${payments(n)}`;

/** Sem resposta, com a folha fechada: a tela para, e o caminho de volta é "Conferir". */
export const BATCH_UNANSWERED_CLOSED =
  "Não recebemos a resposta do servidor. Até ele responder, as marcas, a data e a forma ficam paradas. Toque em Conferir e repita o mesmo envio: o que já entrou não entra em dobro.";

/** De volta à tela, com o que a aba guardou. */
export const BATCH_RESTORED = "Suas marcas de antes continuam aqui.";

/** O mesmo, na barra que fica à vista com a lista rolada. */
export const BATCH_WAITING = "Envio sem resposta: toque em Conferir para repetir o mesmo.";

/** Na folha, ao lado do botão. */
export const batchUnansweredMessage = (n: number) =>
  `Não recebemos a resposta do servidor. Toque de novo em ${batchSubmitLabel(n)}: o que já entrou não entra em dobro.`;

/** Os nomes (nameKey) que dois alunos têm. */
export function repeatedNames(names: readonly string[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const key of names.map(nameKey)) (seen.has(key) ? repeated : seen).add(key);
  return repeated;
}

/** "Theo Martins" ou, com outro de mesmo nome, "Theo Martins, matrícula 0012". */
export function studentLabel(invoice: PendingInvoice): string {
  return invoice.homonym
    ? `${invoice.studentName}, matrícula ${formatRegistration(invoice.registrationNumber)}`
    : invoice.studentName;
}

/** "Theo Martins, março de 2027, R$ 150,00". */
export function invoiceLine(invoice: PendingInvoice): string {
  return `${studentLabel(invoice)}, ${formatCompetence(invoice.competence)}, ${formatBRL(invoice.balanceCents)}`;
}

/** "Responsáveis: Ana Lima e Beto Lima"; null para quem não tem. */
export function guardiansText(guardians: readonly string[]): string | null {
  if (guardians.length === 0) return null;
  const names = new Intl.ListFormat("pt-BR").format(guardians);
  return `${guardians.length === 1 ? "Responsável" : "Responsáveis"}: ${names}`;
}

/** "3 pagamentos registrados, no total de R$ 450,00.": a soma do que o banco gravou. */
export function recordedText(recorded: BatchResult["recorded"]): string {
  const total = formatBRL(recorded.reduce((sum, r) => sum + r.amountCents, 0));
  if (recorded.length === 0) return "Nenhum pagamento registrado.";
  if (recorded.length === 1) return `1 pagamento registrado, de ${total}.`;
  return `${recorded.length} pagamentos registrados, no total de ${total}.`;
}

/** O motivo de quem ficou de fora, depois do nome. */
export function leftReasonText({ reason, balanceCents = 0, payments = [] }: LeftInvoice): string {
  switch (reason) {
    case "paid":
      return "já estava paga";
    case "cancelled":
      return "foi cancelada";
    case "changed":
      return `o que falta mudou para ${formatBRL(balanceCents)}: confira e marque de novo`;
    case "date":
      return "a data é mais de um ano antes do mês dela";
    case "mismatch":
      return "um envio anterior gravou outros dados: confira na ficha";
    case "same_day":
      return `já tem ${dayPaymentsText(payments)}: continua marcada, confira com o extrato`;
    case "no_time":
      return "não deu tempo de registrar: continua marcada";
    case "unconfirmed":
      return "não deu para confirmar: continua marcada";
  }
}
