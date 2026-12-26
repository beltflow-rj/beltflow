"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { refuseOtherAccount } from "@/features/auth/other-account";
import { isCalendarDate, todayIn } from "@/lib/classes/domain";
import { ROUTE_FILES } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { studentExists } from "@/lib/data/classes";
import {
  getPlan,
  invoiceForPayment,
  invoiceStudentId,
  paymentStudentId,
  planInAcademy,
  previewInvoiceGeneration,
  stoppedWithOpenPlan,
  subscriptionInAcademy,
} from "@/lib/data/finance";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { canGenerateCompetence, generationTotal } from "@/lib/finance/domain";
import {
  CANCEL_ERROR_FIELDS,
  type CancelResult,
  CANCELLED_INVOICE_FIELD,
  END_SUBSCRIPTION_ERROR_FIELDS,
  END_SUBSCRIPTION_FIELDS,
  FINANCE_MESSAGES,
  FINANCE_SETTINGS_FIELDS,
  financeFieldError,
  fieldErrorState,
  GENERATE_ERROR_FIELDS,
  GENERATE_FIELDS,
  generatedMessage,
  LAST_DAY_ERROR_FIELDS,
  PAYMENT_ALREADY_RECORDED,
  PAYMENT_ERROR_FIELDS,
  PAYMENT_FIELDS,
  type PaymentResult,
  PLAN_ERROR_FIELDS,
  PLAN_FIELDS,
  PLAN_VERSION_FIELD,
  REASON_FIELDS,
  REVERSE_ERROR_FIELDS,
  SETTINGS_ERROR_FIELDS,
  SHOWN_TOTAL_FIELD,
  shownTotal,
  SUBSCRIPTION_FIELDS,
  subscriptionErrorFields,
  VOID_ERROR_FIELDS,
  withDefaultDate,
} from "@/lib/finance/form-data";
import { settingsPath } from "@/lib/finance/paths";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import {
  cancelInvoiceSchema,
  competenceSchema,
  financeSettingsSchema,
  paymentSchema,
  planSchema,
  reversePaymentSchema,
  subscriptionSchema,
  voidSubscriptionSchema,
} from "@/lib/validations/finance";
import { uuidSchema } from "@/lib/validations/schemas";

import { revalidateFinanceViews } from "./revalidate";

// Financeiro (Sprint 05). Regra de todas as ações, como nas de turmas e graduação: o slug vem da
// URL e a academia é resolvida no servidor (requireAcademy); o can.manageFinance (dono e
// financeiro, D-S5-5; o admin só consulta) só evita trabalho e dá a mensagem certa, a autorização
// final é das RPCs. Todo id que vem do cliente (aluno, plano, assinatura, mensalidade, pagamento)
// passa pelo Zod e é conferido contra a academia da URL antes da RPC; um id de outra academia dá
// "Registro não encontrado." academy_id nunca vem do formulário. Dinheiro chega como texto em
// reais ("180,00") e vai ao banco em centavos inteiros (parseBRLToCents, pelos schemas). Datas
// vazias viram hoje no fuso da academia. Revalidação e links usam o slug canônico da academia.
// Toda ação leva o id de quem abriu a tela (`userId`), e com a sessão de outra conta nada é feito
// (refuseOtherAccount).

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });
const STALE = translateDbError({ message: "stale_record" });
const ALREADY_ENDED = translateDbError({ message: "subscription_ended" });

/** Hoje no fuso da academia. */
async function academyToday(academyId: string): Promise<string> {
  const { timezone } = await getAcademySettings(academyId);
  return todayIn(timezone);
}

/** Roda a conferência de escopo; erro de leitura vira a mensagem genérica. */
async function scoped<T>(check: Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await check };
  } catch {
    return { ok: false };
  }
}

/** Vencimento padrão da academia (update_finance_settings). Bind: (slug, userId). Campo: defaultDueDay. */
export async function updateFinanceSettingsAction(
  slug: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o vencimento padrão não foi salvo");
  if (refused) return { ...refused, values: formValues(formData, [...FINANCE_SETTINGS_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, [...FINANCE_SETTINGS_FIELDS]);
  const parsed = financeSettingsSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_finance_settings", {
    p_academy_id: academy.id,
    p_default_due_day: parsed.data.defaultDueDay,
  });
  if (error) {
    return (
      financeFieldError(error, SETTINGS_ERROR_FIELDS, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidatePath(settingsPath(academy.slug));
  revalidateFinanceViews(academy.slug);
  return { status: "success", message: "Vencimento padrão salvo." };
}

/**
 * Cria (planId null) ou edita um plano (save_membership_plan). Bind: (slug, planId, userId). Campos:
 * name, amount (reais), description e, na edição, PLAN_VERSION_FIELD (o updatedAt que a tela leu):
 * com a tela velha, nada é salvo. O valor novo vale só para as próximas mensalidades.
 * Sucesso: `data.planId`.
 */
export async function saveMembershipPlanAction(
  slug: string,
  planId: string | null,
  userId: string,
  _prev: ActionState<{ planId: string }>,
  formData: FormData,
): Promise<ActionState<{ planId: string }>> {
  const refused = await refuseOtherAccount(userId, "o plano não foi salvo");
  if (refused) return { ...refused, values: formValues(formData, [...PLAN_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = planId === null || planId === undefined ? null : uuidSchema.safeParse(planId);
  if (id && !id.success) return { status: "error", message: NOT_FOUND };
  const targetId = id ? id.data : null;

  const values = formValues(formData, [...PLAN_FIELDS]);
  const parsed = planSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  if (targetId) {
    const check = await scoped(getPlan(academy.id, targetId));
    if (!check.ok) return { status: "error", message: GENERIC_ERROR, values };
    const saved = check.value;
    if (!saved) return { status: "error", message: NOT_FOUND, values };
    // O plano mudou depois que a tela abriu: salvar agora traria de volta o preço antigo. Se ele já
    // está igual ao enviado, passa: a primeira resposta se perdeu, e a pessoa tentou de novo.
    const same =
      saved.name === parsed.data.name &&
      saved.amountCents === parsed.data.amount &&
      saved.description === parsed.data.description;
    if (!same && saved.updatedAt !== formData.get(PLAN_VERSION_FIELD)) {
      return { status: "error", message: STALE, values };
    }
  }

  const supabase = await createClient();
  const { data: savedId, error } = await supabase.rpc("save_membership_plan", {
    p_academy_id: academy.id,
    p_plan_id: sqlNullable(targetId),
    p_name: parsed.data.name,
    p_amount_cents: parsed.data.amount,
    p_description: sqlNullable(parsed.data.description),
  });
  if (error || !savedId) {
    return (
      financeFieldError(error, PLAN_ERROR_FIELDS, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateFinanceViews(academy.slug);
  // O nome do plano aparece na seção "Mensalidades" da ficha de cada aluno ligado a ele.
  revalidatePath(ROUTE_FILES.studentPage, "page");
  return {
    status: "success",
    message: targetId ? "Plano salvo." : "Plano criado.",
    data: { planId: savedId },
  };
}

/** Arquiva ou desarquiva um plano (set_plan_archived). Bind: (slug, planId, archived, userId). */
export async function setPlanArchivedAction(
  slug: string,
  planId: string,
  archived: boolean,
  userId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(
    userId,
    archived ? "o plano não foi arquivado" : "o plano não foi desarquivado",
  );
  if (refused) return refused;
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(planId);
  const flag = z.boolean().safeParse(archived);
  if (!id.success || !flag.success) return { status: "error", message: NOT_FOUND };
  const check = await scoped(planInAcademy(academy.id, id.data));
  if (!check.ok) return { status: "error", message: GENERIC_ERROR };
  if (!check.value) return { status: "error", message: NOT_FOUND };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_plan_archived", {
    p_plan_id: id.data,
    p_archived: flag.data,
  });
  if (error?.message === "plan_name_taken" || error?.code === "23505") {
    return { status: "error", message: FINANCE_MESSAGES.planNameTakenOnRestore };
  }
  if (error) return { status: "error", message: translateDbError(error) };
  revalidateFinanceViews(academy.slug);
  revalidatePath(ROUTE_FILES.studentPage, "page");
  return { status: "success", message: flag.data ? "Plano arquivado." : "Plano desarquivado." };
}

/**
 * Liga o aluno a um plano (subscribe_student): abre a assinatura ou troca o plano (a anterior
 * termina na véspera de startsOn). Bind: (slug, studentId, userId). Campos: SUBSCRIPTION_FIELDS;
 * startsOn vazio = hoje; discountPercent (1 a 99) ou discountAmount (reais) conforme discountKind;
 * dueDay vazio = o padrão da academia. Sucesso: `data.subscriptionId`.
 */
export async function subscribeStudentAction(
  slug: string,
  studentId: string,
  userId: string,
  _prev: ActionState<{ subscriptionId: string }>,
  formData: FormData,
): Promise<ActionState<{ subscriptionId: string }>> {
  const refused = await refuseOtherAccount(userId, "o plano do aluno não foi salvo");
  if (refused) return { ...refused, values: formValues(formData, [...SUBSCRIPTION_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const student = uuidSchema.safeParse(studentId);
  if (!student.success) return { status: "error", message: NOT_FOUND };

  const raw = formValues(formData, [...SUBSCRIPTION_FIELDS]);
  const values = withDefaultDate(raw, "startsOn", await academyToday(academy.id));
  const parsed = subscriptionSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const check = await scoped(
    Promise.all([
      studentExists(academy.id, student.data),
      planInAcademy(academy.id, parsed.data.planId),
    ]),
  );
  if (!check.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!check.value.every(Boolean)) return { status: "error", message: NOT_FOUND, values };

  const supabase = await createClient();
  const { data: subscriptionId, error } = await supabase.rpc("subscribe_student", {
    p_student_id: student.data,
    p_plan_id: parsed.data.planId,
    p_starts_on: parsed.data.startsOn,
    p_discount_kind: parsed.data.discountKind,
    p_discount_value: sqlNullable(parsed.data.discountValue),
    p_due_day: sqlNullable(parsed.data.dueDay),
    p_notes: sqlNullable(parsed.data.notes),
  });
  if (error?.message === "student_not_eligible") {
    return { status: "error", message: FINANCE_MESSAGES.studentNotEligible, values };
  }
  if (error || !subscriptionId) {
    return (
      financeFieldError(error, subscriptionErrorFields(values.discountKind), values, {
        subscription_overlap: FINANCE_MESSAGES.subscriptionOverlap,
        subscription_has_invoices: FINANCE_MESSAGES.switchHasInvoices,
      }) ?? { status: "error", message: translateDbError(error), values }
    );
  }
  revalidateFinanceViews(academy.slug, student.data);
  return {
    status: "success",
    message: "Plano do aluno salvo.",
    data: { subscriptionId },
  };
}

/**
 * Encerra a assinatura aberta (end_subscription). Bind: (slug, subscriptionId, userId). Campo: endsOn,
 * o último dia (inclusive); vazio = hoje.
 */
export async function endSubscriptionAction(
  slug: string,
  subscriptionId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o plano do aluno não foi encerrado");
  if (refused) return { ...refused, values: formValues(formData, [...END_SUBSCRIPTION_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(subscriptionId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const raw = formValues(formData, [...END_SUBSCRIPTION_FIELDS]);
  const values = withDefaultDate(raw, "endsOn", await academyToday(academy.id));
  const endsOn = (values.endsOn ?? "").trim();
  if (!isCalendarDate(endsOn)) {
    return fieldErrorState("endsOn", "Informe o último dia do plano.", values);
  }
  const sub = await scoped(subscriptionInAcademy(academy.id, id.data));
  if (!sub.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!sub.value) return { status: "error", message: NOT_FOUND, values };
  // A RPC também corrige o último dia de quem já tem fim: numa tela antiga, "Encerrar plano" mudaria
  // sem avisar a data que outra pessoa marcou.
  if (sub.value.endsOn !== null) return { status: "error", message: ALREADY_ENDED, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("end_subscription", {
    p_subscription_id: id.data,
    p_ends_on: endsOn,
  });
  if (error) {
    return (
      financeFieldError(error, END_SUBSCRIPTION_ERROR_FIELDS, values, {
        invalid_subscription: FINANCE_MESSAGES.endBeforeStart,
      }) ?? { status: "error", message: translateDbError(error), values }
    );
  }
  revalidateFinanceViews(academy.slug, sub.value.studentId);
  return { status: "success", message: "Plano do aluno encerrado." };
}

/**
 * Corrige o último dia de um plano já encerrado (a data da troca ou do encerramento saiu errada).
 * Bind: (slug, subscriptionId, userId). Campo: endsOn, sem data padrão. A mesma RPC de encerrar, que aqui só
 * antecipa: nunca para antes do início nem de um mês já cobrado.
 */
export async function correctSubscriptionEndAction(
  slug: string,
  subscriptionId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o último dia do plano não foi corrigido");
  if (refused) return { ...refused, values: formValues(formData, [...END_SUBSCRIPTION_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(subscriptionId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, [...END_SUBSCRIPTION_FIELDS]);
  const endsOn = (values.endsOn ?? "").trim();
  if (!isCalendarDate(endsOn)) {
    return fieldErrorState("endsOn", "Informe o último dia do plano.", values);
  }
  const sub = await scoped(subscriptionInAcademy(academy.id, id.data));
  if (!sub.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!sub.value) return { status: "error", message: NOT_FOUND, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("end_subscription", {
    p_subscription_id: id.data,
    p_ends_on: endsOn,
  });
  if (error) {
    return (
      financeFieldError(error, LAST_DAY_ERROR_FIELDS, values, {
        invalid_subscription: FINANCE_MESSAGES.endBeforeStart,
        subscription_ended: FINANCE_MESSAGES.lastDayNotEarlier,
      }) ?? { status: "error", message: translateDbError(error), values }
    );
  }
  revalidateFinanceViews(academy.slug, sub.value.studentId);
  return { status: "success", message: `Último dia corrigido: ${formatDateBR(endsOn)}.` };
}

/**
 * Anula uma ligação feita errada, aberta ou já encerrada (void_subscription), com motivo. Bind:
 * (slug, subscriptionId, userId). Campo: reason. O banco recusa se ela ainda tem mensalidade não cancelada,
 * e não reabre o plano anterior.
 */
export async function voidSubscriptionAction(
  slug: string,
  subscriptionId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "a ligação não foi anulada");
  if (refused) return { ...refused, values: formValues(formData, [...REASON_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(subscriptionId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, [...REASON_FIELDS]);
  const parsed = voidSubscriptionSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const sub = await scoped(subscriptionInAcademy(academy.id, id.data));
  if (!sub.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!sub.value) return { status: "error", message: NOT_FOUND, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_subscription", {
    p_subscription_id: id.data,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return (
      financeFieldError(error, VOID_ERROR_FIELDS, values, {
        reason_required: FINANCE_MESSAGES.voidReasonRequired,
      }) ?? { status: "error", message: translateDbError(error), values }
    );
  }
  revalidateFinanceViews(academy.slug, sub.value.studentId);
  return { status: "success", message: "Ligação anulada." };
}

/**
 * Gera as mensalidades de um mês (generate_invoices), idempotente. Campo: competence ("AAAA-MM"),
 * até o mês seguinte ao de hoje (fuso da academia). Com CANCELLED_INVOICE_FIELD (as canceladas que a
 * tela mostrou), também para quem teve a do mês cancelada; se elas mudaram, nada é gerado e a tela se
 * atualiza. A que for cancelada entre esta conferência e a RPC fica de fora: quem garante é o banco.
 * SHOWN_TOTAL_FIELD é a conta que a pessoa confirmou, com os vencimentos: se agora sairia outra, também
 * nada é gerado. Sem nada a gerar (a resposta de antes se perdeu, ou outra pessoa já gerou), a RPC responde
 * que não havia.
 * Sucesso: `data.created` (quantas criou) e `data.competence` ("AAAA-MM-01").
 */
export async function generateInvoicesAction(
  slug: string,
  userId: string,
  _prev: ActionState<{ created: number; competence: string }>,
  formData: FormData,
): Promise<ActionState<{ created: number; competence: string }>> {
  const refused = await refuseOtherAccount(userId, "as mensalidades não foram geradas");
  if (refused) return { ...refused, values: formValues(formData, [...GENERATE_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, [...GENERATE_FIELDS]);
  const parsed = competenceSchema.safeParse(values.competence);
  if (!parsed.success) {
    return fieldErrorState(
      "competence",
      translateDbError({ message: "invalid_competence" }),
      values,
    );
  }
  if (!canGenerateCompetence(parsed.data, await academyToday(academy.id))) {
    return fieldErrorState("competence", FINANCE_MESSAGES.competenceTooLate, values);
  }

  const shown = formData.getAll(CANCELLED_INVOICE_FIELD);
  const cancelledIds = z.array(uuidSchema).safeParse(shown);
  if (!cancelledIds.success) return { status: "error", message: GENERIC_ERROR, values };
  const again = cancelledIds.data.length > 0;
  const confirmed = formData.get(SHOWN_TOTAL_FIELD);
  if (again || confirmed !== null) {
    const check = await scoped(previewInvoiceGeneration(academy.id, parsed.data));
    if (!check.ok) return { status: "error", message: GENERIC_ERROR, values };
    const now = check.value.cancelled.flatMap((s) => s.invoiceIds);
    const listChanged = again && now.toSorted().join() !== cancelledIds.data.toSorted().join();
    const total = generationTotal(check.value, again);
    const totalChanged = confirmed !== null && total.count > 0 && confirmed !== shownTotal(total);
    if (listChanged || totalChanged) {
      revalidateFinanceViews(academy.slug);
      const message = listChanged
        ? FINANCE_MESSAGES.cancelledChanged
        : FINANCE_MESSAGES.totalChanged;
      return { status: "error", message, values };
    }
  }

  const supabase = await createClient();
  const { data: created, error } = await supabase.rpc("generate_invoices", {
    p_academy_id: academy.id,
    p_competence: parsed.data,
    p_cancelled_invoice_ids: again ? cancelledIds.data : undefined,
  });
  if (error || typeof created !== "number") {
    return (
      financeFieldError(error, GENERATE_ERROR_FIELDS, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateFinanceViews(academy.slug);
  // As mensalidades novas aparecem na ficha de cada aluno do mês.
  revalidatePath(ROUTE_FILES.studentPage, "page");
  return {
    status: "success",
    message: generatedMessage(created, parsed.data),
    data: { created, competence: parsed.data },
  };
}

/** Cancela uma mensalidade sem pagamento ativo (cancel_invoice). Bind: (slug, invoiceId, userId). Campo: reason. */
export async function cancelInvoiceAction(
  slug: string,
  invoiceId: string,
  userId: string,
  _prev: ActionState<CancelResult>,
  formData: FormData,
): Promise<ActionState<CancelResult>> {
  const refused = await refuseOtherAccount(userId, "a mensalidade não foi cancelada");
  if (refused) return { ...refused, values: formValues(formData, [...REASON_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(invoiceId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, [...REASON_FIELDS]);
  const parsed = cancelInvoiceSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const owner = await scoped(invoiceStudentId(academy.id, id.data));
  if (!owner.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!owner.value) return { status: "error", message: NOT_FOUND, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_invoice", {
    p_invoice_id: id.data,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return (
      financeFieldError(error, CANCEL_ERROR_FIELDS, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateFinanceViews(academy.slug, owner.value);
  // Cancelar uma não para as próximas. A mensalidade já foi cancelada: se esta leitura falhar, só o atalho não aparece.
  const open = await scoped(stoppedWithOpenPlan(academy.id, owner.value));
  if (!open.ok || !open.value) return { status: "success", message: "Mensalidade cancelada." };
  return {
    status: "success",
    message:
      "Mensalidade cancelada. O aluno parou, mas o plano dele continua aberto, e as próximas ainda saem.",
    data: { stopStudentId: owner.value },
  };
}

/**
 * Registra um pagamento manual (record_payment), integral ou parcial (D-S5-2). Bind: (slug,
 * invoiceId). Campos: amount (reais), paidOn (vazio = hoje; nunca no futuro, fuso da academia),
 * method, reference e requestId (escondido). Sucesso: `data.paymentId`. O mesmo id com outros dados,
 * ou de um pagamento estornado: `data.requestRefused`, e nada é gravado.
 */
export async function recordPaymentAction(
  slug: string,
  invoiceId: string,
  userId: string,
  _prev: ActionState<PaymentResult>,
  formData: FormData,
): Promise<ActionState<PaymentResult>> {
  const refused = await refuseOtherAccount(userId, "o pagamento não foi registrado");
  if (refused) return { ...refused, values: formValues(formData, [...PAYMENT_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(invoiceId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const today = await academyToday(academy.id);
  const values = withDefaultDate(formValues(formData, [...PAYMENT_FIELDS]), "paidOn", today);
  const parsed = paymentSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  if (parsed.data.paidOn > today) {
    return fieldErrorState("paidOn", FINANCE_MESSAGES.paidOnFuture, values);
  }
  // Id do envio do formulário (opcional): o reenvio do mesmo formulário devolve o pagamento já
  // gravado em vez de gravar outro (record_payment). Um id malformado é recusado, não ignorado.
  const rawRequestId = formData.get("requestId");
  const requestId =
    typeof rawRequestId === "string" && rawRequestId !== ""
      ? uuidSchema.safeParse(rawRequestId)
      : null;
  if (requestId && !requestId.success) return { status: "error", message: GENERIC_ERROR, values };
  const invoice = await scoped(invoiceForPayment(academy.id, id.data));
  if (!invoice.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!invoice.value) return { status: "error", message: NOT_FOUND, values };

  const supabase = await createClient();
  const { data: paymentId, error } = await supabase.rpc("record_payment", {
    p_request_id: requestId?.success ? requestId.data : undefined,
    p_invoice_id: id.data,
    p_amount_cents: parsed.data.amount,
    p_paid_on: parsed.data.paidOn,
    p_method: parsed.data.method,
    p_reference: sqlNullable(parsed.data.reference),
  });
  if (error || !paymentId) {
    // Sem revalidar: com a folha aberta, a mensalidade já paga sairia da tela com a mensagem junto. A
    // lista se atualiza quando a folha fecha.
    if (error?.message === "payment_request_mismatch") {
      const message = translateDbError(error);
      return { status: "error", message, values, data: { requestRefused: true } };
    }
    return (
      financeFieldError(error, PAYMENT_ERROR_FIELDS, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateFinanceViews(academy.slug, invoice.value.studentId);
  const replayed = invoice.value.paymentIds.includes(paymentId);
  return {
    status: "success",
    message: replayed ? PAYMENT_ALREADY_RECORDED : "Pagamento registrado.",
    data: { paymentId },
  };
}

/** Estorna um pagamento (reverse_payment), com motivo. Bind: (slug, paymentId, userId). Campo: reason. */
export async function reversePaymentAction(
  slug: string,
  paymentId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o pagamento não foi estornado");
  if (refused) return { ...refused, values: formValues(formData, [...REASON_FIELDS]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageFinance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(paymentId);
  if (!id.success) return { status: "error", message: NOT_FOUND };
  const values = formValues(formData, [...REASON_FIELDS]);
  const parsed = reversePaymentSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const owner = await scoped(paymentStudentId(academy.id, id.data));
  if (!owner.ok) return { status: "error", message: GENERIC_ERROR, values };
  if (!owner.value) return { status: "error", message: NOT_FOUND, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_payment", {
    p_payment_id: id.data,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return (
      financeFieldError(error, REVERSE_ERROR_FIELDS, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );
  }
  revalidateFinanceViews(academy.slug, owner.value);
  return { status: "success", message: "Pagamento estornado." };
}
