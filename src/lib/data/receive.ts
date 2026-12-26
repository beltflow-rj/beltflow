import "server-only";

import { z } from "zod";

import type { AlertContact } from "@/lib/actions/domain";
import { todayIn } from "@/lib/classes/domain";
import { getAcademySettings } from "@/lib/data/students";
import type { OpenInvoice, Received } from "@/lib/finance/receive";
import {
  CONTACT_COLUMNS,
  contactFor,
  type ContactStudent,
  type Receipt,
} from "@/lib/finance/reminders";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// DAL de "Receber" e "Recebi hoje" (Sprint 19c). O professor não lê payments, invoices nem planos: tudo sai das
// funções do contrato (docs/sprints/sprint-19/CONTRACT_19C.md), que conferem a marca dele. Nada daqui lê aquelas tabelas.

type DbError = { message?: string; code?: string };

/** Uma linha de find_open_invoices, que devolve a lista em jsonb. */
const openInvoiceRow = z.object({
  student_id: z.string(),
  student_name: z.string(),
  registration_number: z.number(),
  guardian_name: z.string().nullable(),
  invoice_id: z.string(),
  competence: z.string(),
  balance_cents: z.number(),
  due_on: z.string(),
  status: z.enum(["open", "partial"]),
  overdue: z.boolean(),
});

/**
 * As mensalidades em aberto de quem foi procurado, ou do aluno. Em duas chamadas: a primeira conta no limite do professor e
 * dá a senha; a segunda responde. Juntas, uma requisição que falhasse de propósito desfaria a contagem.
 */
export async function findOpenInvoices(
  academyId: string,
  asked: { search: string } | { studentId: string },
): Promise<{ invoices: OpenInvoice[] } | { error: DbError }> {
  const supabase = await createClient();
  const query = {
    p_academy_id: academyId,
    ...("studentId" in asked ? { p_student_id: asked.studentId } : { p_search: asked.search }),
  };
  const { data: ticket, error: refused } = await supabase.rpc("start_invoice_search", query);
  if (refused) return { error: refused };
  const { data, error } = await supabase.rpc("find_open_invoices", { p_ticket: ticket, ...query });
  if (error) return { error };
  return {
    invoices: z
      .array(openInvoiceRow)
      .parse(data)
      .map((i) => ({
        id: i.invoice_id,
        studentId: i.student_id,
        studentName: i.student_name,
        registrationNumber: i.registration_number,
        guardianName: i.guardian_name,
        competence: i.competence,
        balanceCents: i.balance_cents,
        dueOn: i.due_on,
        partial: i.status === "partial",
        overdue: i.overdue,
      })),
  };
}

/** O que a própria pessoa registrou com a data daquele dia. null: a marca foi desligada. */
export async function getReceived(academyId: string, day: string): Promise<Received | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_received_payments", {
    p_academy_id: academyId,
    p_on: day,
  });
  if (error?.message === "forbidden") return null;
  if (error) throw new Error("Falha ao carregar o que você recebeu.");
  const all = (data ?? []).map((p) => ({
    id: p.payment_id,
    studentName: p.student_name,
    competence: p.competence,
    amountCents: p.amount_cents,
    method: p.method,
    recordedAt: p.recorded_at,
    reversed: p.reversed,
  }));
  return {
    payments: all.filter((p) => !p.reversed),
    reversed: all.filter((p) => p.reversed),
    receivedCents: Number(data?.[0]?.received_total_cents ?? 0),
    reversedCents: Number(data?.[0]?.reversed_total_cents ?? 0),
  };
}

/** Quanto falta da mensalidade agora, no banco, logo depois de a pessoa registrar. null: não deu para ler. */
export async function getMyBalance(paymentId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_payment_balance", { p_payment_id: paymentId });
  return error ? null : data;
}

/** O recibo de um pagamento que a própria pessoa registrou (my_payment_receipt). */
export async function getMyReceipt(
  paymentId: string,
): Promise<{ receipt: Omit<Receipt, "balanceCents" | "receivedBy"> } | { error: DbError }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_payment_receipt", { p_payment_id: paymentId });
  if (error) return { error };
  const r = data?.[0];
  if (!r) return { error: { message: "not_found" } };
  return {
    receipt: {
      academyName: r.academy_name,
      studentName: r.student_name,
      competence: r.competence,
      amountCents: r.amount_cents,
      method: r.method,
      paidOn: r.paid_on,
    },
  };
}

/**
 * Com quem falar sobre o aluno do recibo. A função do recibo devolve só o nome: `studentId` vem da tela que acabou de
 * registrar, e vale só se o nome bate. Sem ele, dois alunos com o mesmo nome dão null: o recibo de um não pode ir para o
 * outro. Lê o cadastro que o professor já abre.
 */
export async function receiptContact(
  academyId: string,
  studentName: string,
  studentId?: string,
): Promise<AlertContact | null> {
  const supabase = await createClient();
  let query = supabase
    .from("students")
    .select(`full_name, ${CONTACT_COLUMNS}`)
    .eq("academy_id", academyId)
    .eq("full_name", studentName);
  if (studentId && uuidSchema.safeParse(studentId).success) query = query.eq("id", studentId);
  const [{ data, error }, { timezone }] = await Promise.all([
    query.limit(2),
    getAcademySettings(academyId),
  ]);
  if (error) throw new Error("Falha ao preparar o recibo.");
  const [student] = data ?? [];
  if (!student || data!.length > 1) return null;
  return contactFor(student as ContactStudent, todayIn(timezone));
}
