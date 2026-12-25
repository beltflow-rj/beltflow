import { WEEKDAY_LABELS, weekdayOf } from "@/lib/classes/domain";
import { formatCompetence, type PaymentMethod } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, formatRegistration, nameKey } from "@/lib/students/domain";

// Vários pagamentos de uma vez (Sprint 17b): os tipos, a busca e os textos que a tela e a ação usam, sem
// dependência de servidor (testados em tests/unit/finance-batch-payments-view.test.ts).

/** Quantos pagamentos vão por vez. A ação também recusa mais. */
export const BATCH_MAX = 50;

/** Uma mensalidade a receber, com o mínimo que a tela precisa. */
export type PendingInvoice = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: number;
  /** Todos os responsáveis, o legal primeiro. */
  guardians: string[];
  competence: string;
  dueOn: string;
  /** O que falta: é o valor que se registra. */
  balanceCents: number;
};

export type BatchPayment = {
  paidOn: string;
  method: PaymentMethod;
  /** O número do envio, um só para todas: o banco separa por mensalidade. */
  requestId: string;
  /** Cada mensalidade com o valor que a tela mostrou. */
  items: { invoiceId: string; amountCents: number }[];
};

/** Por que uma mensalidade ficou de fora. */
export type LeftReason =
  | "paid"
  | "cancelled"
  | "changed"
  | "date"
  | "mismatch"
  /** Nem saiu: passou do tempo. */
  | "no_time"
  /** Foi ao banco e não teve resposta clara: pode ter entrado. */
  | "unconfirmed";

export type LeftInvoice = {
  invoiceId: string;
  reason: LeftReason;
  /** O que falta agora, quando mudou. */
  balanceCents?: number;
};

/** O que o servidor diz de cada mensalidade do envio, na ordem em que ela veio. */
export type BatchResult = {
  recorded: { invoiceId: string; amountCents: number }[];
  left: LeftInvoice[];
};

/** As que não entraram e continuam marcadas: basta tentar de novo. */
export const STAYS_MARKED: ReadonlySet<LeftReason> = new Set(["no_time", "unconfirmed"]);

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

// ---------------------------------------------------------------- busca

/**
 * A busca da tela, na lista que já veio: todas as palavras no nome do aluno ou no de um mesmo responsável,
 * sem acento, ou o número da matrícula. Vazia, acha todas.
 */
export function pendingMatcher(
  invoices: readonly PendingInvoice[],
): (query: string) => PendingInvoice[] {
  const keys = invoices.map((i) => [i.studentName, ...i.guardians].map(nameKey));
  return (query) => {
    const key = nameKey(query);
    if (!key) return [...invoices];
    const number = /^\d{1,6}$/.test(key) ? Number(key) : null;
    const words = key.split(" ");
    return invoices.filter(
      (invoice, i) =>
        invoice.registrationNumber === number ||
        keys[i]!.some((name) => words.every((word) => name.includes(word))),
    );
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

/** O mesmo, na barra que fica à vista com a lista rolada. */
export const BATCH_WAITING = "Envio sem resposta: toque em Conferir para repetir o mesmo.";

/** Na folha, ao lado do botão. */
export const batchUnansweredMessage = (n: number) =>
  `Não recebemos a resposta do servidor. Toque de novo em ${batchSubmitLabel(n)}: o que já entrou não entra em dobro.`;

/** Os nomes que dois alunos da lista têm: a tela mostra a matrícula junto. */
export function homonyms(invoices: readonly PendingInvoice[]): ReadonlySet<string> {
  const owners = new Map<string, string>();
  const repeated = new Set<string>();
  for (const { studentName, studentId } of invoices) {
    const key = nameKey(studentName);
    const owner = owners.get(key);
    if (owner === undefined) owners.set(key, studentId);
    else if (owner !== studentId) repeated.add(key);
  }
  return repeated;
}

/** "Theo Martins" ou, com outro de mesmo nome, "Theo Martins, matrícula 0012". */
export function studentLabel(invoice: PendingInvoice, repeated: ReadonlySet<string>): string {
  return repeated.has(nameKey(invoice.studentName))
    ? `${invoice.studentName}, matrícula ${formatRegistration(invoice.registrationNumber)}`
    : invoice.studentName;
}

/** "Theo Martins, março de 2027, R$ 150,00". */
export function invoiceLine(invoice: PendingInvoice, repeated: ReadonlySet<string>): string {
  return `${studentLabel(invoice, repeated)}, ${formatCompetence(invoice.competence)}, ${formatBRL(invoice.balanceCents)}`;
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
export function leftReasonText({ reason, balanceCents = 0 }: LeftInvoice): string {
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
    case "no_time":
      return "não deu tempo de registrar: continua marcada";
    case "unconfirmed":
      return "não deu para confirmar: continua marcada";
  }
}
