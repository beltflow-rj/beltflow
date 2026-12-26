import { addDaysIso } from "@/lib/classes/domain";
import { formatCompetence, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

// "Receber" e "Recebi hoje" (Sprint 19c): o professor que o dono liberou dá baixa. Sem dependência de servidor (testado em
// tests/unit/receive-domain.test.ts). Contrato: docs/sprints/sprint-19/CONTRACT_19C.md.

/** Uma mensalidade em aberto de quem ele procurou (find_open_invoices). Nada de plano, desconto nem valor cheio. */
export type OpenInvoice = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: number;
  /** O responsável, só quando foi por ele que a busca achou. */
  guardianName: string | null;
  competence: string;
  /** O que falta. */
  balanceCents: number;
  dueOn: string;
  /** Já entrou uma parte. */
  partial: boolean;
  overdue: boolean;
};

/** Quantas mensalidades por aluno o banco devolve, das mais antigas. */
export const OPEN_PER_STUDENT = 12;

/** Quantos dias para trás "Recebi hoje" mostra. */
export const RECEIVED_DAYS = 7;

export const RECEIVE_FIELDS = ["amount", "paidOn", "method"] as const;

export const RECEIVE_MESSAGES = {
  noneFound: "Nenhuma mensalidade em aberto para esse nome.",
  noneForStudent: "Nenhuma mensalidade em aberto para este aluno.",
  tooMany: "Você fez muitas buscas na última hora. Espere alguns minutos e tente de novo.",
  removed: "O dono tirou esta permissão. Você não registra mais pagamentos.",
  /** O envio anterior ficou sem resposta, e agora ele não pode mais conferir em "Recebi hoje". */
  removedInDoubt:
    "O dono tirou esta permissão. Não sabemos se o último pagamento entrou: peça a ele para conferir no Caixa.",
  unanswered:
    "Não recebemos a resposta do servidor. Toque em Repetir o envio: se o pagamento já entrou, ele não entra em dobro.",
  dayChanged: "O dia mudou com a tela aberta. Confira quando a pessoa pagou.",
  mistake: "Registrou errado? Peça ao dono ou ao financeiro para estornar.",
} as const;

/**
 * O que a ação diz além da frase. `removed`: a marca foi desligada. `refused`: o banco recusou este envio. `dayChanged`: o
 * dia da tela não é mais o de hoje, e este envio nem chegou ao banco. Ele não diz se um de antes entrou.
 */
export type ReceiveRefusal = { removed: true } | { refused: true } | { dayChanged: true };
export type ReceiveSearch = { invoices: OpenInvoice[] } | { removed: true };
/** `balanceCents`: o que falta da mensalidade, lido do banco depois de gravar. null: não deu para ler. */
export type ReceiveResult = { paymentId: string; balanceCents: number | null } | ReceiveRefusal;

export const has = <K extends string>(data: unknown, key: K): boolean =>
  typeof data === "object" && data !== null && key in data;

/**
 * As recusas que o banco só dá depois de conferir o número do envio: com elas, o envio repetido também não entrou antes.
 * As outras (sessão, permissão, academia suspensa, falha) não falam do que ficou sem resposta.
 */
export const REFUSED_AFTER_REQUEST: ReadonlySet<string> = new Set([
  "payment_own_student",
  "invoice_cancelled",
  "invoice_paid",
  "invalid_amount",
  "payment_exceeds_balance",
  "invalid_payment_date",
  "payment_date_window",
  "invalid_payment_method",
  "payment_request_mismatch",
]);

/** "hoje, 26/12/2026", "ontem, 25/12/2026" ou só a data, na tela que virou a noite aberta. */
export function dayText(day: string, today: string): string {
  const date = formatDateBR(day);
  if (day === today) return `hoje, ${date}`;
  return day === addDaysIso(today, -1) ? `ontem, ${date}` : date;
}

/** "Ana Souza, dezembro de 2026: R$ 120,00 em Pix, hoje, 26/12/2026." O que se confere antes, e o que se lê depois. */
export function paymentSentence(
  invoice: Pick<OpenInvoice, "studentName" | "competence">,
  payment: { amountCents: number; method: PaymentMethod; paidOn: string },
  today: string,
): string {
  return `${invoice.studentName}, ${formatCompetence(invoice.competence)}: ${formatBRL(payment.amountCents)}, ${PAYMENT_METHOD_LABELS[payment.method]}, ${dayText(payment.paidOn, today)}.`;
}

/** As mensalidades de cada aluno, na ordem que o banco mandou. */
export function byStudent(invoices: readonly OpenInvoice[]): OpenInvoice[][] {
  return [...new Set(invoices.map((i) => i.studentId))].map((id) =>
    invoices.filter((i) => i.studentId === id),
  );
}

/** O dia pedido em "Recebi hoje": de hoje a 7 dias atrás. Qualquer outro vira hoje. */
export function receivedDay(asked: unknown, today: string): string {
  return receivedDays(today).find((day) => day === asked) ?? today;
}

/** Hoje, ontem e os outros, do mais novo ao mais antigo. */
export const receivedDays = (today: string): string[] =>
  Array.from({ length: RECEIVED_DAYS + 1 }, (_, i) => addDaysIso(today, -i));

/** Um pagamento que a própria pessoa registrou (my_received_payments). */
export type ReceivedPayment = {
  id: string;
  studentName: string;
  competence: string;
  amountCents: number;
  method: PaymentMethod;
  recordedAt: string;
  reversed: boolean;
};

export type Received = {
  payments: ReceivedPayment[];
  reversed: ReceivedPayment[];
  receivedCents: number;
  reversedCents: number;
};
