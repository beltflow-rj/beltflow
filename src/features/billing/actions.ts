"use server";

import { revalidatePath } from "next/cache";

import {
  BILLING_FORBIDDEN,
  BILLING_INVALID,
  BILLING_NOT_FOUND,
  CANCEL_CONTRACT_FIELDS,
  CANCEL_INVOICE_FIELDS,
  CHANGE_PLAN_FIELDS,
  changePlanSchema,
  DISCOUNT_FIELDS,
  discountSchema,
  END_PILOT_FIELDS,
  endPilotSchema,
  EXTEND_TRIAL_FIELDS,
  extendTrialSchema,
  GENERATE_INVOICES_FIELDS,
  generateInvoicesSchema,
  PAYMENT_FIELDS,
  paymentSchema,
  PLAN_FEATURES_FIELD,
  PLAN_FIELDS,
  planPayload,
  planSchema,
  REACTIVATE_FIELDS,
  reasonSchema,
  SETTINGS_FIELDS,
  settingsPayload,
  settingsSchema,
  SUSPEND_FIELDS,
  suspendSchema,
  TERMS_FIELDS,
  termsSchema,
  VOID_PAYMENT_FIELDS,
} from "@/features/billing/schemas";
import { untyped } from "@/lib/actions/db";
import { isPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  academySubscriptionPath,
  billingToday,
  isPlanCode,
  PLATFORM_ACADEMIES_PATH,
  PLATFORM_BILLING_SETTINGS_PATH,
  PLATFORM_PLANS_PATH,
  platformSubscriptionPath,
} from "@/lib/billing/domain";
import { type PlatformAcademyRef, resolvePlatformAcademy } from "@/lib/data/platform-billing";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 09a — ações da cobrança da BeltFlow (contrato, seção 2). TODAS são da equipe BeltFlow:
// conferem isPlatformAdmin() aqui (só para a mensagem e para não ir ao banco à toa) e as funções do
// banco conferem platform_admins de novo. Regra de todas: o academy_id NUNCA vem do formulário. Nas
// telas de uma academia (/platform/academies/<slug>/subscription) o slug vem da URL pelo bind e é
// resolvido aqui no servidor (resolvePlatformAcademy); um campo academy_id enviado é ignorado. Os
// ids de fatura e de pagamento vêm do bind e são validados. Os erros do banco saem só traduzidos.
// Nada aqui fala com gateway de pagamento (B10): o pagamento é registrado à mão.
//
// API para a frente TELAS (todas no formato de useActionState: (prev, formData) depois do bind):
//   savePlatformPlanAction(code)                      campos PLAN_FIELDS + "features" (várias)
//   setAcademyPlanAction(slug)                        CHANGE_PLAN_FIELDS
//   extendTrialAction(slug)                           EXTEND_TRIAL_FIELDS
//   endAcademyPilotAction(slug)                       END_PILOT_FIELDS
//   setSubscriptionDiscountAction(slug)               DISCOUNT_FIELDS
//   setSubscriptionTermsAction(slug)                  TERMS_FIELDS
//   generatePlatformInvoicesAction(slug | null)       GENERATE_INVOICES_FIELDS; data.created
//   cancelPlatformInvoiceAction(slug, invoiceId)      CANCEL_INVOICE_FIELDS
//   recordPlatformPaymentAction(slug, invoiceId)      PAYMENT_FIELDS; data.paymentId
//   voidPlatformPaymentAction(slug, paymentId)        VOID_PAYMENT_FIELDS
//   suspendAcademyAction(slug)                        SUSPEND_FIELDS
//   reactivateAcademyAction(slug)                     REACTIVATE_FIELDS
//   cancelAcademySubscriptionAction(slug)             CANCEL_CONTRACT_FIELDS
//   savePlatformSettingsAction()                      SETTINGS_FIELDS
// O estado inicial é initialActionState (src/lib/forms.ts). Os tipos dos estados com dado são
// GenerateInvoicesState e RecordPaymentState.

export type GenerateInvoicesState = ActionState<{ created: number }>;
export type RecordPaymentState = ActionState<{ paymentId: string }>;

type Gate = { ok: true } | { ok: false; state: ActionState<never> };
type AcademyGate =
  { ok: true; academy: PlatformAcademyRef } | { ok: false; state: ActionState<never> };

/** Sessão + equipe BeltFlow. `nextPath`: para onde o login volta. */
async function platformGate(nextPath: string): Promise<Gate> {
  await requireUser(nextPath);
  if (!(await isPlatformAdmin()))
    return { ok: false, state: { status: "error", message: BILLING_FORBIDDEN } };
  return { ok: true };
}

/** Sessão + equipe BeltFlow + a academia do slug da URL (o único lugar de onde sai o id). */
async function academyGate(slug: string): Promise<AcademyGate> {
  const gate = await platformGate(platformSubscriptionPath(slug));
  if (!gate.ok) return gate;
  const academy = await resolvePlatformAcademy(slug);
  if (!academy) return { ok: false, state: { status: "error", message: BILLING_NOT_FOUND } };
  return { ok: true, academy };
}

/** O id do bind da página, ou null. */
function readId(value: unknown): string | null {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

async function rpc(name: string, args: Record<string, unknown>) {
  const supabase = untyped(await createClient());
  return supabase.rpc(name, args);
}

function dbError(
  error: { message?: string; code?: string } | null,
  values?: Record<string, string>,
): ActionState<never> {
  return { status: "error", message: translateDbError(error), ...(values ? { values } : {}) };
}

/** Tudo que mostra a assinatura de uma academia: as telas da plataforma e as da academia. */
function revalidateAcademy(slug: string) {
  revalidatePath(PLATFORM_ACADEMIES_PATH);
  revalidatePath(platformSubscriptionPath(slug));
  revalidatePath(academySubscriptionPath(slug));
  // A faixa de aviso fica no layout da academia (e a situação muda o que dá para gravar).
  revalidatePath(`/app/${slug}`, "layout");
  revalidatePath("/platform");
}

// ---------------------------------------------------------------------------- catálogo
/** Nova versão do plano `code` (save_platform_plan). A versão anterior deixa de ser a atual. */
export async function savePlatformPlanAction(
  code: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await platformGate(PLATFORM_PLANS_PATH);
  if (!gate.ok) return gate.state;
  if (!isPlanCode(code)) return { status: "error", message: BILLING_INVALID };
  const values = formValues(formData, [...PLAN_FIELDS]);
  const features = formData.getAll(PLAN_FEATURES_FIELD).filter((v) => typeof v === "string");
  const parsed = planSchema.safeParse({ ...values, features });
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("save_platform_plan", {
    p_code: code,
    p_payload: planPayload(parsed.data),
  });
  if (error) return dbError(error, values);

  revalidatePath(PLATFORM_PLANS_PATH);
  revalidatePath(PLATFORM_ACADEMIES_PATH);
  return { status: "success", message: "Nova versão do plano salva." };
}

// ---------------------------------------------------------------------------- assinatura
/** Trocar o plano (set_academy_plan): copia o preço da versão escolhida; vale para as próximas faturas. */
export async function setAcademyPlanAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...CHANGE_PLAN_FIELDS]);
  const parsed = changePlanSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("set_academy_plan", {
    p_academy_id: gate.academy.id,
    p_plan_id: parsed.data.planId,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: "Plano trocado. O preço novo vale a partir da próxima fatura.",
  };
}

/** Estender o teste (extend_trial): só em `trial`, de 1 a 30 dias por vez. */
export async function extendTrialAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...EXTEND_TRIAL_FIELDS]);
  const parsed = extendTrialSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("extend_trial", {
    p_academy_id: gate.academy.id,
    p_days: parsed.data.days,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Teste estendido." };
}

/** Encerrar o piloto (end_academy_pilot): para `trial` (dias padrão) ou `active`. */
export async function endAcademyPilotAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...END_PILOT_FIELDS]);
  const parsed = endPilotSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("end_academy_pilot", {
    p_academy_id: gate.academy.id,
    p_to: parsed.data.to,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Piloto encerrado." };
}

/** Desconto (set_subscription_discount): fixo, percentual ou nenhum (tira o desconto). */
export async function setSubscriptionDiscountAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...DISCOUNT_FIELDS]);
  const parsed = discountSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("set_subscription_discount", {
    p_academy_id: gate.academy.id,
    p_discount_cents: parsed.data.discountCents,
    p_discount_percent: parsed.data.discountPercent,
    p_until: parsed.data.until,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: parsed.data.until ? "Desconto salvo." : "Desconto retirado.",
  };
}

/** Vencimento, carência e observações (set_subscription_terms). */
export async function setSubscriptionTermsAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...TERMS_FIELDS]);
  const parsed = termsSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("set_subscription_terms", {
    p_academy_id: gate.academy.id,
    p_due_day: parsed.data.dueDay,
    p_grace_days: parsed.data.graceDays,
    p_notes: parsed.data.notes,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Vencimento e carência salvos." };
}

/** Suspender (suspend_academy): a academia fica somente leitura. Nada é apagado. */
export async function suspendAcademyAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...SUSPEND_FIELDS]);
  const parsed = suspendSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("suspend_academy", {
    p_academy_id: gate.academy.id,
    p_reason_code: parsed.data.reasonCode,
    p_note: parsed.data.note,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Academia suspensa: agora ela está somente leitura." };
}

/** Reativar (reactivate_academy): de `suspended` para `active` (ou `trial`, se ainda no prazo). */
export async function reactivateAcademyAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...REACTIVATE_FIELDS]);
  const parsed = reasonSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("reactivate_academy", {
    p_academy_id: gate.academy.id,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Academia reativada." };
}

/** Encerrar o contrato (cancel_academy_subscription): a academia fica somente leitura. */
export async function cancelAcademySubscriptionAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...CANCEL_CONTRACT_FIELDS]);
  const parsed = reasonSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("cancel_academy_subscription", {
    p_academy_id: gate.academy.id,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Contrato encerrado. A academia fica somente leitura." };
}

// ---------------------------------------------------------------------------- faturas e pagamentos
/**
 * Gerar as faturas da competência (generate_platform_invoices). `slug` null: todas as academias
 * que cobram (a ação laranja de /platform/academies); com slug, só aquela academia. Repetir não
 * duplica: o banco devolve quantas criou agora.
 */
export async function generatePlatformInvoicesAction(
  slug: string | null,
  _prev: GenerateInvoicesState,
  formData: FormData,
): Promise<GenerateInvoicesState> {
  let academy: PlatformAcademyRef | null = null;
  if (slug === null) {
    const gate = await platformGate(PLATFORM_ACADEMIES_PATH);
    if (!gate.ok) return gate.state;
  } else {
    const gate = await academyGate(slug);
    if (!gate.ok) return gate.state;
    academy = gate.academy;
  }
  const values = formValues(formData, [...GENERATE_INVOICES_FIELDS]);
  const parsed = generateInvoicesSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { data, error } = await rpc("generate_platform_invoices", {
    p_period: parsed.data.period,
    p_academy_id: academy?.id ?? null,
  });
  if (error) return dbError(error, values);
  const created = typeof data === "number" && Number.isInteger(data) && data >= 0 ? data : 0;

  if (academy) revalidateAcademy(academy.slug);
  else {
    revalidatePath(PLATFORM_ACADEMIES_PATH, "layout");
    revalidatePath("/app/[academySlug]", "layout");
  }
  return {
    status: "success",
    message:
      created === 0
        ? "Nenhuma fatura nova: as deste mês já existiam ou nenhuma academia cobra agora."
        : created === 1
          ? "1 fatura gerada."
          : `${created} faturas geradas.`,
    data: { created },
  };
}

/** Cancelar a fatura (cancel_platform_invoice): só sem pagamento válido. */
export async function cancelPlatformInvoiceAction(
  slug: string,
  invoiceId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const id = readId(invoiceId);
  if (!id) return { status: "error", message: BILLING_INVALID };
  const values = formValues(formData, [...CANCEL_INVOICE_FIELDS]);
  const parsed = reasonSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("cancel_platform_invoice", {
    p_invoice_id: id,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Fatura cancelada." };
}

/** Registrar pagamento (record_platform_payment): parcial vira "Paga em parte"; o total, "Paga". */
export async function recordPlatformPaymentAction(
  slug: string,
  invoiceId: string,
  _prev: RecordPaymentState,
  formData: FormData,
): Promise<RecordPaymentState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const id = readId(invoiceId);
  if (!id) return { status: "error", message: BILLING_INVALID };
  const values = formValues(formData, [...PAYMENT_FIELDS]);
  const parsed = paymentSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { data, error } = await rpc("record_platform_payment", {
    p_invoice_id: id,
    p_amount_cents: parsed.data.amount,
    p_paid_on: parsed.data.paidOn,
    p_method: parsed.data.method,
    p_reference: parsed.data.reference,
  });
  if (error) {
    if (error.message === "platform_payment_exceeds_balance")
      return {
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { amount: [translateDbError(error)] },
        values,
      };
    return dbError(error, values);
  }
  const paymentId = readId(data);

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: "Pagamento registrado.",
    ...(paymentId ? { data: { paymentId } } : {}),
  };
}

/** Cancelar um pagamento (void_platform_payment): marca, nunca apaga; a fatura é recalculada. */
export async function voidPlatformPaymentAction(
  slug: string,
  paymentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const id = readId(paymentId);
  if (!id) return { status: "error", message: BILLING_INVALID };
  const values = formValues(formData, [...VOID_PAYMENT_FIELDS]);
  const parsed = reasonSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("void_platform_payment", {
    p_payment_id: id,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Pagamento cancelado. A fatura foi recalculada." };
}

// ---------------------------------------------------------------------------- configurações
/** Instruções de pagamento, contato de suporte e dias padrão (save_platform_settings). */
export async function savePlatformSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await platformGate(PLATFORM_BILLING_SETTINGS_PATH);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...SETTINGS_FIELDS]);
  const parsed = settingsSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("save_platform_settings", {
    p_payload: settingsPayload(parsed.data),
  });
  if (error) return dbError(error, values);

  revalidatePath(PLATFORM_BILLING_SETTINGS_PATH);
  // As instruções aparecem na assinatura de todas as academias.
  revalidatePath("/app/[academySlug]", "layout");
  return { status: "success", message: "Configurações da cobrança salvas." };
}
