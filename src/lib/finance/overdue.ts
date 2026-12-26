import type { AlertContact, ContactBlockedReason, MessageTemplate } from "@/lib/actions/domain";
import { fillTemplate, firstName, plainName, templateBodyFor } from "@/lib/actions/messages";
import { formatCompetence } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { type WhatsappOffer, whatsappOffer } from "@/lib/finance/reminders";
import { formatDateBR } from "@/lib/students/domain";

// "Quem atrasou" (Sprint 20b): as linhas de overdue_students viram um cartão por aluno, com uma mensagem só. Sem dependência
// de servidor (testado em tests/unit/overdue.test.ts). O telefone nunca vai solto para a tela: só dentro do link.

export type OverdueRow = {
  student_id: string;
  student_name: string;
  invoice_id: string;
  competence: string;
  balance_cents: number;
  due_on: string;
  contact_target: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_blocked: string | null;
};

export type OverdueInvoice = {
  id: string;
  competence: string;
  balanceCents: number;
  dueOn: string;
  daysLate: number;
};
export type OverdueStudent = {
  studentId: string;
  studentName: string;
  /** Da mais antiga para a mais nova. */
  invoices: OverdueInvoice[];
  offer: WhatsappOffer;
};

/** O máximo que o banco devolve. */
export const OVERDUE_LIMIT = 500;

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** "Venceu ontem" ou "Venceu há 5 dias". */
export const lateText = (days: number) => (days === 1 ? "Venceu ontem" : `Venceu há ${days} dias`);

/**
 * A mensagem. Com um mês só, o texto que a academia escreveu em Ações: prazos e mensagens. Com mais de um, ele diria só um
 * valor: o app lista todos.
 */
export function overdueMessage(
  student: { studentName: string; invoices: readonly OverdueInvoice[] },
  contact: Pick<AlertContact, "target" | "name">,
  { academyName, template }: { academyName: string; template: MessageTemplate },
): string {
  const [first] = student.invoices;
  const toGuardian = contact.target === "guardian";
  const to = toGuardian ? contact.name : student.studentName;
  if (student.invoices.length === 1 && first)
    return fillTemplate(templateBodyFor(template, contact.target), {
      nome: to,
      aluno: student.studentName,
      academia: academyName,
      dias: first.daysLate,
      valorCents: first.balanceCents,
      vencimento: first.dueOn,
    });
  const lines = student.invoices.map(
    (i) =>
      `- ${formatCompetence(i.competence)}: ${formatBRL(i.balanceCents)}, venceu em ${formatDateBR(i.dueOn)}`,
  );
  const whose = toGuardian
    ? `mensalidades de ${firstName(student.studentName)}`
    : "mensalidades suas";
  return `Oi, ${firstName(to)}! Aqui é da ${plainName(academyName)}. Há ${student.invoices.length} ${whose} em aberto:\n${lines.join("\n")}\nSe já pagou, desconsidere esta mensagem. Qualquer dúvida, é só responder.`;
}

export function groupOverdue(
  rows: readonly OverdueRow[],
  options: { today: string; academyName: string; template: MessageTemplate },
): OverdueStudent[] {
  const byStudent = Map.groupBy(rows, (row) => row.student_id);
  return [...byStudent.values()].map((list) => {
    const row = list[0]!;
    const student = {
      studentId: row.student_id,
      studentName: row.student_name,
      invoices: list.map((r) => ({
        id: r.invoice_id,
        competence: r.competence,
        balanceCents: r.balance_cents,
        dueOn: r.due_on,
        daysLate: daysBetween(r.due_on, options.today),
      })),
    };
    const blockedReason = row.contact_blocked as ContactBlockedReason | null;
    const contact: AlertContact = {
      target: row.contact_target === "guardian" ? "guardian" : "student",
      name: row.contact_name,
      phone: row.contact_phone,
      whatsappAllowed: blockedReason === null,
      blockedReason,
    };
    return { ...student, offer: whatsappOffer(contact, overdueMessage(student, contact, options)) };
  });
}
