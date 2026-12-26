import {
  type AlertContact,
  CONTACT_BLOCKED_LABELS,
  type ContactBlockedReason,
} from "@/lib/actions/domain";
import { firstName, plainName, whatsappMessageHref } from "@/lib/actions/messages";
import { formatCompetence, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, isMinor } from "@/lib/students/domain";

// O lembrete de "Vence em breve" e o recibo (Sprint 19a): para quem vai e o que diz. Sem dependência de servidor (testado
// em tests/unit/finance-reminders.test.ts). No WhatsApp NADA sai sozinho, e nada fica gravado: o link abre o WhatsApp do
// aparelho com o texto, e quem aperta enviar é a pessoa. O texto só leva dado daquele aluno.

type Reachable = { full_name: string; phone: string | null; contact_opt_out: boolean };

/** As colunas do aluno que dizem com quem falar. */
export const CONTACT_COLUMNS =
  "birth_date, phone, contact_opt_out, student_guardians(is_legal_guardian, linked_at, guardians(id, full_name, phone, contact_opt_out))";

export type ContactStudent = Reachable & {
  birth_date: string;
  student_guardians: {
    is_legal_guardian: boolean;
    linked_at: string;
    guardians: Reachable & { id: string };
  }[];
};

/**
 * Com quem falar sobre o aluno, com a regra dos avisos (private.alert_list): o adulto, com ele; o menor, com o
 * responsável legal, primeiro o que tem telefone e aceita mensagem. "Não quer mensagens", de um ou do outro, tira o link.
 */
export function contactFor(student: ContactStudent, today: string): AlertContact {
  const contact = (
    target: "student" | "guardian",
    person: Reachable | undefined,
    blockedReason: ContactBlockedReason | null,
  ): AlertContact => ({
    target,
    name: person?.full_name ?? null,
    phone: blockedReason ? null : (person?.phone ?? null),
    whatsappAllowed: blockedReason === null,
    blockedReason,
  });
  if (!isMinor(student.birth_date, today))
    return contact(
      "student",
      student,
      student.contact_opt_out ? "opt_out" : student.phone ? null : "no_phone",
    );
  const reach = (g: Reachable) => (g.phone ? (g.contact_opt_out ? 1 : 2) : 0);
  const guardian = student.student_guardians
    .filter((g) => g.is_legal_guardian)
    .toSorted(
      (a, b) =>
        reach(b.guardians) - reach(a.guardians) ||
        a.linked_at.localeCompare(b.linked_at) ||
        a.guardians.id.localeCompare(b.guardians.id),
    )[0]?.guardians;
  if (!guardian) return contact("guardian", undefined, "no_legal_guardian");
  const refused = student.contact_opt_out || guardian.contact_opt_out;
  return contact("guardian", guardian, refused ? "opt_out" : guardian.phone ? null : "no_phone");
}

/** O que a tela recebe: o link pronto e o nome de quem vai ler, ou por que não há link. Nunca o telefone solto. */
export type WhatsappOffer = { href: string; to: string | null } | { blocked: string };

export function whatsappOffer(contact: AlertContact, text: string): WhatsappOffer {
  if (contact.blockedReason) return { blocked: CONTACT_BLOCKED_LABELS[contact.blockedReason] };
  const href = whatsappMessageHref(contact.phone, text);
  // Telefone incompleto não abre conversa.
  return href ? { href, to: contact.name } : { blocked: CONTACT_BLOCKED_LABELS.no_phone };
}

/** "Oi, Carla! Aqui é da Academia X. A mensalidade de Lara, de janeiro de 2027, no valor de R$ 120,00, vence em…" */
export function dueSoonMessage(
  invoice: {
    studentName: string;
    competence: string;
    dueOn: string;
    balanceCents: number;
    paidCents: number;
  },
  contact: Pick<AlertContact, "target" | "name">,
  academyName: string,
): string {
  const toGuardian = contact.target === "guardian";
  const hello = `Oi, ${firstName(contact.name ?? invoice.studentName)}! Aqui é da ${plainName(academyName)}.`;
  const month = formatCompetence(invoice.competence);
  const amount = formatBRL(invoice.balanceCents);
  const due = formatDateBR(invoice.dueOn);
  const whose = toGuardian ? `de ${firstName(invoice.studentName)}, ` : "";
  // Com uma parte paga, o valor é só o que falta.
  const fact =
    invoice.paidCents > 0
      ? `Faltam ${amount} da ${toGuardian ? "mensalidade" : "sua mensalidade"} ${whose}de ${month}. O vencimento é ${due}.`
      : `A ${toGuardian ? "mensalidade" : "sua mensalidade"} ${whose}de ${month}, de ${amount}, vence em ${due}.`;
  return `${hello} ${fact} Se já pagou, desconsidere esta mensagem. Qualquer dúvida, é só responder.`;
}

export type Receipt = {
  academyName: string;
  studentName: string;
  competence: string;
  amountCents: number;
  method: PaymentMethod;
  paidOn: string;
  /** O que ainda falta da mensalidade agora. Zero: quitada. null: quem pediu não sabe (o professor), e a linha não sai. */
  balanceCents: number | null;
  /** Quem registrou. null: a pessoa não é mais visível, e a linha não sai. */
  receivedBy: string | null;
};

export const NOT_A_TAX_INVOICE = "Este recibo não é nota fiscal.";

export function receiptText(receipt: Receipt): string {
  return [
    "Recibo de pagamento",
    `Academia: ${plainName(receipt.academyName)}`,
    `Aluno: ${plainName(receipt.studentName)}`,
    `Mensalidade: ${formatCompetence(receipt.competence)}`,
    `Valor pago: ${formatBRL(receipt.amountCents)}`,
    `Forma: ${PAYMENT_METHOD_LABELS[receipt.method]}`,
    `Data: ${formatDateBR(receipt.paidOn)}`,
    ...(receipt.balanceCents
      ? [`Falta desta mensalidade: ${formatBRL(receipt.balanceCents)}`]
      : []),
    ...(receipt.receivedBy ? [`Recebido por: ${plainName(receipt.receivedBy)}`] : []),
    NOT_A_TAX_INVOICE,
  ].join("\n");
}
