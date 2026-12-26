"use server";

import { revalidatePath } from "next/cache";

import { refuseOtherAccount } from "@/features/auth/other-account";
import { todayIn } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { findOpenInvoices, getMyBalance, getMyReceipt, receiptContact } from "@/lib/data/receive";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import {
  FINANCE_MESSAGES,
  fieldErrorState,
  financeFieldError,
  PAYMENT_ERROR_FIELDS,
} from "@/lib/finance/form-data";
import { receivedPath } from "@/lib/finance/paths";
import {
  RECEIVE_FIELDS,
  RECEIVE_MESSAGES,
  type ReceiveResult,
  type ReceiveSearch,
  REFUSED_AFTER_REQUEST,
} from "@/lib/finance/receive";
import { receiptText, whatsappOffer } from "@/lib/finance/reminders";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { canRecordPayments } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { paymentSchema } from "@/lib/validations/finance";
import { uuidSchema } from "@/lib/validations/schemas";

import type { ReceiptView } from "./receipt";

// "Receber" (Sprint 19c): as ações do professor que o dono liberou. A de sempre (recordPaymentAction) lê a mensalidade pela
// RLS, que ele não tem. Aqui só se chamam as funções do contrato, que conferem a marca e a academia. A academia da busca vem
// do slug (requireAcademy). O id da mensalidade vem da tela: record_payment confere, na academia dela, quem está gravando.

const REMOVED = {
  status: "error",
  message: RECEIVE_MESSAGES.removed,
  data: { removed: true },
} as const;
const isForbidden = (error: { message?: string }) => error.message === "forbidden";

/** Acha as mensalidades em aberto: pela busca (campo `q`) ou de um aluno. Bind: (slug, studentId ou null, userId). */
export async function findOpenInvoicesAction(
  slug: string,
  studentId: string | null,
  userId: string,
  search: string,
): Promise<ActionState<ReceiveSearch>> {
  // A lista de quem entrou depois não aparece na tela de quem abriu a aba.
  const refused = await refuseOtherAccount(userId, "a busca não foi feita");
  if (refused) return refused;
  const { academy, membership } = await requireAcademy(slug);
  if (!canRecordPayments(membership.role, membership.permissions)) return REMOVED;
  if (
    typeof search !== "string" ||
    (studentId !== null && !uuidSchema.safeParse(studentId).success)
  )
    return { status: "error", message: translateDbError({ message: "not_found" }) };
  const found = await findOpenInvoices(academy.id, studentId ? { studentId } : { search });
  if ("invoices" in found) return { status: "success", data: found };
  if (isForbidden(found.error)) return REMOVED;
  if (found.error.message === "rate_limited")
    return { status: "error", message: RECEIVE_MESSAGES.tooMany };
  return { status: "error", message: translateDbError(found.error) };
}

/**
 * Registra o pagamento que o professor recebeu (record_payment). Bind: (slug, invoiceId, userId). Campos: RECEIVE_FIELDS,
 * requestId, que aqui é obrigatório, e seenToday, o dia que a tela chama de hoje: se ele já virou, nada é gravado, porque
 * "Hoje" sairia com a data de ontem. `again`: o envio sem resposta, de novo, que vale com a data de antes.
 * `data.refused`: o banco recusou este envio, e nada dele entrou.
 */
export async function receivePaymentAction(
  slug: string,
  invoiceId: string,
  userId: string,
  formData: FormData,
): Promise<ActionState<ReceiveResult>> {
  const values = formValues(formData, [...RECEIVE_FIELDS]);
  const refused = await refuseOtherAccount(userId, "o pagamento não foi registrado");
  if (refused) return { ...refused, values };
  const { academy, membership } = await requireAcademy(slug);
  if (!canRecordPayments(membership.role, membership.permissions)) return REMOVED;
  const id = uuidSchema.safeParse(invoiceId);
  if (!id.success) return { status: "error", message: translateDbError({ message: "not_found" }) };
  const requestId = uuidSchema.safeParse(formData.get("requestId"));
  if (!requestId.success) return { status: "error", message: GENERIC_ERROR, values };
  const parsed = paymentSchema.safeParse({ ...values, reference: "" });
  if (!parsed.success) return validationError(parsed.error, values);
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  if (formData.get("again") !== "1" && formData.get("seenToday") !== today)
    return {
      status: "error",
      message: RECEIVE_MESSAGES.dayChanged,
      data: { dayChanged: true },
      values,
    };
  if (parsed.data.paidOn > today)
    return fieldErrorState("paidOn", FINANCE_MESSAGES.paidOnFuture, values);

  const supabase = await createClient();
  const { data: paymentId, error } = await supabase.rpc("record_payment", {
    p_request_id: requestId.data,
    p_invoice_id: id.data,
    p_amount_cents: parsed.data.amount,
    p_paid_on: parsed.data.paidOn,
    p_method: parsed.data.method,
    p_reference: sqlNullable<string>(null),
  });
  if (error || !paymentId) {
    if (error && isForbidden(error)) return REMOVED;
    const state = financeFieldError(
      error,
      { ...PAYMENT_ERROR_FIELDS, payment_date_window: "paidOn" },
      values,
    ) ?? { status: "error", message: translateDbError(error), values };
    return REFUSED_AFTER_REQUEST.has(error?.message ?? "")
      ? { ...state, data: { refused: true } }
      : state;
  }
  revalidatePath(receivedPath(academy.slug));
  // O pagamento já entrou: a leitura que falhar não vira erro.
  const balanceCents = await getMyBalance(paymentId).catch(() => null);
  return {
    status: "success",
    message: "Pagamento registrado.",
    data: { paymentId, balanceCents },
  };
}

const SAME_NAME = "Há mais de um aluno com este nome. Copie o recibo e envie na conversa certa.";

/**
 * O recibo de um pagamento que a própria pessoa registrou. Só lê, e vai ao navegador só quando ela pede. `studentId`: a tela
 * que acabou de registrar sabe de quem é. O que falta da mensalidade não sai: a função dele não diz.
 */
export async function myPaymentReceiptAction(
  slug: string,
  paymentId: string,
  studentId?: string,
): Promise<ActionState<ReceiptView>> {
  const { academy, membership, user } = await requireAcademy(slug);
  if (!canRecordPayments(membership.role, membership.permissions))
    return { status: "error", message: RECEIVE_MESSAGES.removed };
  const id = uuidSchema.safeParse(paymentId);
  const found = id.success ? await getMyReceipt(id.data) : { error: { message: "not_found" } };
  if ("error" in found) {
    if (isForbidden(found.error)) return { status: "error", message: RECEIVE_MESSAGES.removed };
    if (found.error.message === "payment_reversed")
      return {
        status: "error",
        message: "Este pagamento foi estornado e não tem recibo. Recarregue a página.",
      };
    return { status: "error", message: translateDbError(found.error) };
  }
  // O pagamento é de outra academia em que ele também recebe: aqui, não existe.
  if (found.receipt.academyName !== academy.name)
    return { status: "error", message: translateDbError({ message: "not_found" }) };
  const text = receiptText({
    ...found.receipt,
    balanceCents: null,
    receivedBy: user.fullName || null,
  });
  const contact = await receiptContact(academy.id, found.receipt.studentName, studentId);
  return {
    status: "success",
    data: { text, whatsapp: contact ? whatsappOffer(contact, text) : { blocked: SAME_NAME } },
  };
}
