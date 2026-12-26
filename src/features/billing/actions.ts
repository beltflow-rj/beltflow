"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  ADD_CUSTOMIZATION_FIELDS,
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
  PAYMENT_REQUEST_ID_FIELD,
  paymentSchema,
  PILOT_FIELDS,
  pilotSchema,
  PLAN_FEATURES_FIELD,
  planValues,
  planPayload,
  planSchema,
  REACTIVATE_FIELDS,
  reasonSchema,
  REMOVE_CUSTOMIZATION_FIELDS,
  SETTINGS_FIELDS,
  settingsPayload,
  settingsSchema,
  SUSPEND_FIELDS,
  suspendSchema,
  TERMS_FIELDS,
  termsSchema,
  TRIAL_END_FIELD,
  VOID_PAYMENT_FIELDS,
} from "@/features/billing/schemas";
import { untyped } from "@/lib/actions/db";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  academySubscriptionPath,
  billingToday,
  formatBillingDate,
  formatBRL,
  formatPeriod,
  isPlanCode,
  PLATFORM_ACADEMIES_PATH,
  PLATFORM_BILLING_SETTINGS_PATH,
  PLATFORM_PLANS_PATH,
  platformSubscriptionPath,
} from "@/lib/billing/domain";
import {
  type PlatformAcademyRef,
  platformAcademyInvoices,
  platformAcademySubscription,
  type PlatformInvoicePreview,
  previewPlatformInvoices,
  resolvePlatformAcademy,
} from "@/lib/data/platform-billing";
import { translateDbError } from "@/lib/errors";
import { PAYMENT_ALREADY_RECORDED, type PaymentResult } from "@/lib/finance/form-data";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 09a — ações da cobrança da BeltFlow (contrato, seção 2). TODAS são da equipe BeltFlow:
// conferem checkPlatformAdmin() aqui (só para a mensagem e para não ir ao banco à toa) e as funções do
// banco conferem platform_admins de novo. Regra de todas: o academy_id NUNCA vem do formulário. Nas
// telas de uma academia (/platform/academies/<slug>/subscription) o slug vem da URL pelo bind e é
// resolvido aqui no servidor (resolvePlatformAcademy); um campo academy_id enviado é ignorado. Os
// ids de fatura e de pagamento vêm do bind e são validados. Os erros do banco saem só traduzidos.
// Nada aqui fala com gateway de pagamento (B10): o pagamento é registrado à mão.
//
// API para a frente TELAS (todas no formato de useActionState: (prev, formData) depois do bind):
//   savePlatformPlanAction(code)                      campos PLAN_FIELDS + "features" (várias)
//   setAcademyPlanAction(slug)                        CHANGE_PLAN_FIELDS
//   extendTrialAction(slug)                           EXTEND_TRIAL_FIELDS + TRIAL_END_FIELD (escondido)
//   startAcademyPilotAction(slug)                     PILOT_FIELDS
//   changePilotDateAction(slug)                       PILOT_FIELDS
//   endAcademyPilotAction(slug)                       END_PILOT_FIELDS
//   setSubscriptionDiscountAction(slug)               DISCOUNT_FIELDS
//   setSubscriptionTermsAction(slug)                  TERMS_FIELDS
//   previewPlatformInvoicesAction(slug | null)        GENERATE_INVOICES_FIELDS; data.rows (nada grava)
//   generatePlatformInvoicesAction(slug | null)       GENERATE_INVOICES_FIELDS; data.created e data.rows
//   cancelPlatformInvoiceAction(slug, invoiceId)      CANCEL_INVOICE_FIELDS
//   recordPlatformPaymentAction(slug, invoiceId)      PAYMENT_FIELDS + PAYMENT_REQUEST_ID_FIELD
//                                                     (escondido); data.paymentId
//   voidPlatformPaymentAction(slug, paymentId)        VOID_PAYMENT_FIELDS
//   addCustomizationAction(slug)                      sem campo: o valor é do banco
//   removeCustomizationAction(slug)                   REMOVE_CUSTOMIZATION_FIELDS
//   setInvoiceEmailsAction(slug, ligar)               sem campo
//   suspendAcademyAction(slug)                        SUSPEND_FIELDS
//   reactivateAcademyAction(slug)                     REACTIVATE_FIELDS
//   cancelAcademySubscriptionAction(slug)             CANCEL_CONTRACT_FIELDS
//   savePlatformSettingsAction()                      SETTINGS_FIELDS
// O estado inicial é initialActionState (src/lib/forms.ts). Os tipos dos estados com dado são
// PreviewInvoicesState, GenerateInvoicesState e RecordPaymentState.

export type PreviewInvoicesState = ActionState<{
  /** AAAA-MM-01. */
  period: string;
  rows: PlatformInvoicePreview[];
}>;
export type GenerateInvoicesState = ActionState<{
  created: number;
  /** AAAA-MM-01. */
  period: string;
  /** As faturas da prévia feita junto com a geração (as que foram criadas agora). */
  rows: PlatformInvoicePreview[];
}>;
export type RecordPaymentState = ActionState<PaymentResult>;

type Gate = { ok: true } | { ok: false; state: ActionState<never> };
type AcademyGate =
  { ok: true; academy: PlatformAcademyRef } | { ok: false; state: ActionState<never> };

/** Sessão + equipe BeltFlow. `nextPath`: para onde o login volta. */
async function platformGate(nextPath: string): Promise<Gate> {
  await requireUser(nextPath);
  if (!(await checkPlatformAdmin()))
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

/**
 * SEG-B1: a fatura (ou o pagamento) do bind é mesmo da academia da URL? Carrega as faturas DELA e
 * confere; um id de outra academia vira "não encontrado", em vez de mexer na academia errada e
 * mostrar o aviso de sucesso na tela da certa. O banco confere platform_admins de novo.
 */
async function academyInvoice(academyId: string, invoiceId: string) {
  const invoices = await platformAcademyInvoices(academyId);
  return invoices.find((inv) => inv.id === invoiceId) ?? null;
}

async function paymentBelongs(academyId: string, paymentId: string): Promise<boolean> {
  const invoices = await platformAcademyInvoices(academyId);
  return invoices.some((inv) => inv.payments.some((p) => p.id === paymentId));
}

const NOT_THIS_ACADEMY: ActionState<never> = { status: "error", message: BILLING_NOT_FOUND };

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
  const values = planValues(formData);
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

  // extend_trial soma os dias ao fim atual: reenviar depois de uma resposta perdida somaria duas vezes.
  // Sem fim do teste, quem recusa é o banco.
  const trialEndsOn = (await platformAcademySubscription(gate.academy.id))?.trialEndsOn;
  if (trialEndsOn && trialEndsOn !== formData.get(TRIAL_END_FIELD))
    return {
      status: "error",
      message: `O fim do teste mudou depois que esta tela abriu: agora é ${formatBillingDate(trialEndsOn)}. Nada mudou neste envio. Atualize a página antes de estender de novo.`,
      values,
    };

  const { error } = await rpc("extend_trial", {
    p_academy_id: gate.academy.id,
    p_days: parsed.data.days,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Teste estendido." };
}

/**
 * Pôr em piloto (start_academy_pilot): de `trial` ou `active`, sem fatura. Sem data vale. A situação
 * é conferida antes: em `pilot` a mesma função só troca a data, e uma tela velha apagaria a que outra
 * pessoa combinou. Já em piloto até a data pedida, é o reenvio de uma resposta perdida.
 */
export async function startAcademyPilotAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...PILOT_FIELDS]);
  const parsed = pilotSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const { until, reason } = parsed.data;

  const current = await platformAcademySubscription(gate.academy.id);
  const inPilot = current?.storedStatus === "pilot";
  if (inPilot && current.pilotUntil !== until)
    return dbError({ message: "platform_status_transition_invalid" }, values);

  if (!inPilot) {
    const { error } = await rpc("start_academy_pilot", {
      p_academy_id: gate.academy.id,
      p_until: until,
      p_reason: reason,
    });
    if (error) return dbError(error, values);
  }

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: until
      ? `Academia em piloto até ${formatBillingDate(until)}.`
      : "Academia em piloto, sem data de fim.",
  };
}

/**
 * Mudar a data do piloto (start_academy_pilot, que em `pilot` só troca a data). A situação é
 * conferida antes: a mesma função põe em piloto, e uma tela velha não pode trazer de volta a
 * academia que já saiu dele.
 */
export async function changePilotDateAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...PILOT_FIELDS]);
  const parsed = pilotSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const { until, reason } = parsed.data;

  const current = await platformAcademySubscription(gate.academy.id);
  if (current?.storedStatus !== "pilot")
    return dbError({ message: "platform_status_transition_invalid" }, values);
  if (current.pilotUntil === until) {
    revalidateAcademy(gate.academy.slug);
    return { status: "success", message: "O fim do piloto já era esse. Nada mudou." };
  }

  const { error } = await rpc("start_academy_pilot", {
    p_academy_id: gate.academy.id,
    p_until: until,
    p_reason: reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: until ? `Piloto até ${formatBillingDate(until)}.` : "Piloto sem data de fim.",
  };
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

  const { data, error } = await rpc("set_subscription_terms", {
    p_academy_id: gate.academy.id,
    p_due_day: parsed.data.dueDay,
    p_grace_days: parsed.data.graceDays,
    p_notes: parsed.data.notes,
    p_keep_month: values.keepMonth === "on",
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message:
      Number(data) > 0
        ? "Vencimento e carência salvos. A fatura do mês saiu agora, com o dia antigo."
        : "Vencimento e carência salvos.",
  };
}

/**
 * Lançar a personalização do aplicativo (add_platform_customization): entra na primeira fatura ainda sem pagamento ou espera a
 * próxima. Nada vem do formulário: o valor e a fatura são do banco.
 */
export async function addCustomizationAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const { data, error } = await rpc("add_platform_customization", {
    p_academy_id: gate.academy.id,
  });
  if (error) return dbError(error, formValues(formData, [...ADD_CUSTOMIZATION_FIELDS]));

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: data
      ? "Personalização lançada na primeira fatura ainda sem pagamento."
      : "Personalização lançada: ela entra na próxima fatura.",
  };
}

/** Retirar a personalização ainda não paga (remove_platform_customization). A linha retirada fica no registro. */
export async function removeCustomizationAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...REMOVE_CUSTOMIZATION_FIELDS]);
  const parsed = reasonSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("remove_platform_customization", {
    p_academy_id: gate.academy.id,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Personalização retirada." };
}

/** Ligar ou desligar os e-mails de cobrança ao dono (set_platform_invoice_emails). */
export async function setInvoiceEmailsAction(
  slug: string,
  enabled: boolean,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const gate = await academyGate(slug);
  if (!gate.ok) return gate.state;
  if (typeof enabled !== "boolean") return { status: "error", message: BILLING_INVALID };

  const { error } = await rpc("set_platform_invoice_emails", {
    p_academy_id: gate.academy.id,
    p_enabled: enabled,
  });
  if (error) return dbError(error, {});

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: enabled ? "E-mails de cobrança ligados." : "E-mails de cobrança desligados.",
  };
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

const endedSchema = z.object({
  cancelled: z.number(),
  open: z.number(),
  open_cents: z.number(),
  paid_cents: z.number(),
});

/**
 * Encerrar o contrato (cancel_academy_subscription): a academia fica somente leitura. Dentro do teste, o banco cancela as faturas
 * sem pagamento; fora dele, só se a equipe marcar. A resposta diz o que ficou, pelo que o banco contou.
 */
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

  const { data, error } = await rpc("cancel_academy_subscription", {
    p_academy_id: gate.academy.id,
    p_reason: parsed.data.reason,
    p_cancel_unpaid: values.cancelUnpaid === "on",
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  const ended = endedSchema.safeParse(data);
  const {
    cancelled,
    open,
    open_cents: cents,
    paid_cents: paid,
  } = ended.success ? ended.data : { cancelled: 0, open: 0, open_cents: 0, paid_cents: 0 };
  const n = (count: number) => (count === 1 ? "1 fatura" : `${count} faturas`);
  return {
    status: "success",
    message: [
      "Contrato encerrado: a academia está somente leitura.",
      ...(cancelled > 0
        ? [
            `${n(cancelled)} sem pagamento ${cancelled === 1 ? "foi cancelada" : "foram canceladas"}.`,
          ]
        : []),
      ...(open > 0
        ? [`${open === 1 ? "Fica" : "Ficam"} ${n(open)} em aberto: ${formatBRL(cents)}.`]
        : []),
      ...(paid > 0
        ? [
            `Esta academia pagou ${formatBRL(paid)} durante o teste: combine a devolução com o dono.`,
          ]
        : []),
    ].join(" "),
  };
}

// ---------------------------------------------------------------------------- faturas e pagamentos
type GenerateGate =
  { ok: true; academy: PlatformAcademyRef | null } | { ok: false; state: ActionState<never> };

/** O portão de "Gerar faturas": `slug` null é a plataforma inteira; com slug, só aquela academia. */
async function generateGate(slug: string | null): Promise<GenerateGate> {
  if (slug === null) {
    const gate = await platformGate(PLATFORM_ACADEMIES_PATH);
    return gate.ok ? { ok: true, academy: null } : gate;
  }
  return academyGate(slug);
}

/** "Academia X (R$ 63,92, vence 05/01/2027)". */
function previewLine(row: PlatformInvoicePreview): string {
  return `${row.name} (${formatBRL(row.amountCents)}, vence ${formatBillingDate(row.dueOn)})`;
}

/**
 * A prévia de "Gerar faturas" (preview_platform_invoices, UX-M4): quais academias, quanto e quando
 * vence, sem gravar nada. `slug` null: todas as academias que cobram; com slug, só aquela.
 */
export async function previewPlatformInvoicesAction(
  slug: string | null,
  _prev: PreviewInvoicesState,
  formData: FormData,
): Promise<PreviewInvoicesState> {
  const gate = await generateGate(slug);
  if (!gate.ok) return gate.state;
  const values = formValues(formData, [...GENERATE_INVOICES_FIELDS]);
  const parsed = generateInvoicesSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  let rows: PlatformInvoicePreview[];
  try {
    rows = await previewPlatformInvoices(parsed.data.period, gate.academy?.id ?? null);
  } catch {
    return { status: "error", message: translateDbError(null), values };
  }
  const month = formatPeriod(parsed.data.period);
  return {
    status: "success",
    message:
      rows.length === 0
        ? `Nenhuma fatura a gerar em ${month}: as faturas desse mês já existem ou nenhuma academia cobra nele.`
        : rows.length === 1
          ? `Vai gerar 1 fatura de ${month}.`
          : `Vai gerar ${rows.length} faturas de ${month}.`,
    data: { period: parsed.data.period, rows },
    values,
  };
}

/**
 * Gerar as faturas da competência (generate_platform_invoices). `slug` null: todas as academias
 * que cobram (a ação laranja de /platform/academies); com slug, só aquela academia. Repetir não
 * duplica: o banco devolve quantas criou agora. A prévia é refeita logo antes, para o aviso dizer
 * quais academias receberam fatura (UX-M4).
 */
export async function generatePlatformInvoicesAction(
  slug: string | null,
  _prev: GenerateInvoicesState,
  formData: FormData,
): Promise<GenerateInvoicesState> {
  const gate = await generateGate(slug);
  if (!gate.ok) return gate.state;
  const academy = gate.academy;
  const values = formValues(formData, [...GENERATE_INVOICES_FIELDS]);
  const parsed = generateInvoicesSchema(billingToday()).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const period = parsed.data.period;

  let rows: PlatformInvoicePreview[] = [];
  try {
    rows = await previewPlatformInvoices(period, academy?.id ?? null);
  } catch {
    // Sem a prévia, o aviso diz só quantas foram criadas.
    rows = [];
  }
  const { data, error } = await rpc("generate_platform_invoices", {
    p_period: period,
    p_academy_id: academy?.id ?? null,
  });
  if (error) return dbError(error, values);
  const created = typeof data === "number" && Number.isInteger(data) && data >= 0 ? data : 0;
  // A lista só vale quando bate com o número criado (outra sessão pode ter gerado no meio).
  const createdRows = created > 0 && rows.length === created ? rows : [];

  if (academy) revalidateAcademy(academy.slug);
  else {
    revalidatePath(PLATFORM_ACADEMIES_PATH, "layout");
    revalidatePath("/app/[academySlug]", "layout");
  }
  const month = formatPeriod(period);
  const list = createdRows.length > 0 ? `: ${createdRows.map(previewLine).join("; ")}.` : ".";
  return {
    status: "success",
    message:
      created === 0
        ? `Nenhuma fatura nova: as faturas de ${month} já existiam ou nenhuma academia cobra nesse mês.`
        : created === 1
          ? `1 fatura de ${month} gerada${list}`
          : `${created} faturas de ${month} geradas${list}`,
    data: { created, period, rows: createdRows },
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
  if (!(await academyInvoice(gate.academy.id, id))) return NOT_THIS_ACADEMY;

  const { error } = await rpc("cancel_platform_invoice", {
    p_invoice_id: id,
    p_reason: parsed.data.reason,
  });
  if (error) return dbError(error, values);

  revalidateAcademy(gate.academy.slug);
  return { status: "success", message: "Fatura cancelada." };
}

/**
 * Registrar pagamento (record_platform_payment): parcial vira "Paga em parte"; o total, "Paga". O id
 * do envio (campo escondido, opcional) segura o reenvio: o banco devolve o pagamento já gravado ou,
 * se alguém o cancelou nesse meio-tempo, recusa (payment_request_mismatch).
 */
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
  // Um id de envio malformado é recusado, não ignorado: sem ele, o reenvio gravaria em dobro.
  const sentRequestId = formData.get(PAYMENT_REQUEST_ID_FIELD);
  const requestId = sentRequestId ? readId(sentRequestId) : null;
  if (sentRequestId && !requestId) return { status: "error", message: BILLING_INVALID, values };
  const invoice = await academyInvoice(gate.academy.id, id);
  if (!invoice) return NOT_THIS_ACADEMY;

  const { data, error } = await rpc("record_platform_payment", {
    p_invoice_id: id,
    p_amount_cents: parsed.data.amount,
    p_paid_on: parsed.data.paidOn,
    p_method: parsed.data.method,
    p_reference: parsed.data.reference,
    p_request_id: requestId,
  });
  if (error) {
    if (error.message === "platform_payment_exceeds_balance")
      return {
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { amount: [translateDbError(error)] },
        values,
      };
    if (error.message === "payment_request_mismatch")
      return { ...dbError(error, values), data: { requestRefused: true } };
    return dbError(error, values);
  }
  const paymentId = readId(data);
  // A função devolve o pagamento de um envio anterior: dizer "registrado" faria parecer que entrou outro.
  const replayed = invoice.payments.some((p) => p.id === paymentId);

  revalidateAcademy(gate.academy.slug);
  return {
    status: "success",
    message: replayed ? PAYMENT_ALREADY_RECORDED : "Pagamento registrado.",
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
  if (!(await paymentBelongs(gate.academy.id, id))) return NOT_THIS_ACADEMY;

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
