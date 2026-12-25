"use server";

import { revalidatePath } from "next/cache";

import {
  ACT_FIELDS,
  ACTIONS_FORBIDDEN,
  ACTIONS_INVALID,
  actOnAlertSchema,
  ALERT_SETTINGS_FIELDS,
  alertSettingsPayload,
  alertSettingsSchema,
  CONTACT_NOT_RESTED,
  DISMISS_FIELDS,
  dismissSchema,
  isOptOutSubjectType,
  MESSAGE_TEMPLATE_FIELDS,
  messageTemplateSchema,
  OPT_OUT_FIELDS,
  optOutSchema,
  PILOT_IN_FUTURE_MESSAGE,
  SNOOZE_FIELDS,
  SNOOZE_RANGE_MESSAGE,
  snoozeSchema,
  snoozeUntil,
} from "@/features/actions/schemas";
import { untyped } from "@/lib/actions/db";
import {
  type AlertReply,
  actionsPath,
  actionsSettingsPath,
  alertPath,
  ANSWERED_REST_DAYS,
} from "@/lib/actions/domain";
import { addDaysIso } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getAlert } from "@/lib/data/actions";
import { getAcademySettings } from "@/lib/data/students";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { formatDateBR, todayIn } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Ações dos avisos e da configuração (Sprint 08a; contrato, seção 2). Regra de todas: o slug vem
// da URL e a academia é resolvida no servidor (requireAcademy); o academy_id NUNCA vem do
// formulário (um campo academy_id enviado é ignorado). Os ids (aviso, aluno, responsável) vêm do
// bind da página e são validados aqui. A checagem do papel (can.*) só evita a ida ao banco e dá a
// mensagem certa: a autorização final é das RPCs (papel, tipos de aviso do papel, alunos do
// professor, academia do aviso). As RPCs de um aviso recebem a academia da URL (revisão da 08a,
// SEG-B1): aviso de outra academia dá alert_not_found. Os erros do banco saem só traduzidos.
// Nada aqui envia mensagem: "Abrir WhatsApp" é um link do próprio aparelho, e só o "Sim, mandei"
// chama actOnAlertAction (WHATSAPP_SENT em src/lib/actions/domain.ts).

/** Lista, histórico do aviso, Visão geral e as fichas: o que muda quando um aviso muda. */
function revalidateAlerts(slug: string, alertId?: string) {
  revalidatePath(actionsPath(slug));
  revalidatePath(`/app/${slug}`);
  if (alertId) revalidatePath(alertPath(slug, alertId));
  // O painel de avisos das fichas do aluno e do interessado.
  revalidatePath(`/app/${slug}/students/[studentId]`, "page");
  revalidatePath(`/app/${slug}/leads/[leadId]`, "page");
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

/** "O aviso volta em 28/12 se nada mudar.": o que vale para quem guardou e para quem só registrou o contato. */
const restText = (until: string) =>
  `O aviso volta em ${formatDateBR(until).slice(0, 5)} se nada mudar.`;

/** Até quando o aviso já estava guardado; null se não estava, ou se não deu para ler. Registrar o contato apaga isso. */
async function keptUntil(academyId: string, alertId: string): Promise<string | null> {
  try {
    return (await getAlert(academyId, alertId))?.snoozedUntil ?? null;
  } catch {
    return null;
  }
}

/**
 * Guarda o aviso já respondido por ANSWERED_REST_DAYS, no dia da academia, e devolve até quando; null se não deu. O
 * prazo maior, que a pessoa tinha escolhido (`kept`), fica.
 * Nunca lança: o contato já está gravado, e um erro aqui faria a pessoa registrar o mesmo contato de novo.
 */
async function restAnswered(
  academyId: string,
  alertId: string,
  kept: string | null,
): Promise<string | null> {
  try {
    const { timezone } = await getAcademySettings(academyId);
    const rest = addDaysIso(todayIn(timezone), ANSWERED_REST_DAYS);
    const until = kept && kept > rest ? kept : rest;
    const { error } = await rpc("snooze_alert", {
      p_academy_id: academyId,
      p_alert_id: alertId,
      p_until: until,
    });
    return error ? null : until;
  } catch {
    return null;
  }
}

/**
 * "Registrar contato" num aviso (ou o "Sim, mandei" depois de abrir o WhatsApp). Registrado, o aviso vai sozinho para
 * "Lembrar depois" (Sprint 18, S1). São duas gravações: se a segunda falha, o contato vale e a frase diz a verdade.
 */
export async function actOnAlertAction(
  slug: string,
  alertId: string,
  _prev: ActionState<AlertReply>,
  formData: FormData,
): Promise<ActionState<AlertReply>> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readId(alertId);
  if (!id) return { status: "error", message: ACTIONS_INVALID };
  if (!can.seeActions(membership.role)) return { status: "error", message: ACTIONS_FORBIDDEN };
  const values = formValues(formData, [...ACT_FIELDS]);
  const parsed = actOnAlertSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const kept = await keptUntil(academy.id, id);
  const { error } = await rpc("act_on_alert", {
    p_academy_id: academy.id,
    p_alert_id: id,
    p_channel: parsed.data.channel,
    p_outcome: parsed.data.outcome,
    p_note: parsed.data.note,
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  const until = await restAnswered(academy.id, id, kept);
  revalidateAlerts(academy.slug, id);
  if (!until) return { status: "success", message: CONTACT_NOT_RESTED };
  return {
    status: "success",
    message: `Contato registrado. ${restText(until)}`,
    data: { until },
  };
}

/** "Lembrar em 3 dias", "em 7 dias" ou numa data (até 30 dias). */
export async function snoozeAlertAction(
  slug: string,
  alertId: string,
  _prev: ActionState<AlertReply>,
  formData: FormData,
): Promise<ActionState<AlertReply>> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readId(alertId);
  if (!id) return { status: "error", message: ACTIONS_INVALID };
  if (!can.seeActions(membership.role)) return { status: "error", message: ACTIONS_FORBIDDEN };
  const values = formValues(formData, [...SNOOZE_FIELDS]);
  const parsed = snoozeSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  // "Hoje" no fuso da academia (o banco usa o mesmo e confere de novo).
  const { timezone } = await getAcademySettings(academy.id);
  const until = snoozeUntil(parsed.data, todayIn(timezone));
  if (!until)
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { [parsed.data.days !== null ? "days" : "until"]: [SNOOZE_RANGE_MESSAGE] },
      values,
    };

  const { error } = await rpc("snooze_alert", {
    p_academy_id: academy.id,
    p_alert_id: id,
    p_until: until,
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateAlerts(academy.slug, id);
  return { status: "success", message: restText(until), data: { until } };
}

/** Dispensar com motivo da lista ("Outro" com nota). Some até o próximo episódio. */
export async function dismissAlertAction(
  slug: string,
  alertId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readId(alertId);
  if (!id) return { status: "error", message: ACTIONS_INVALID };
  if (!can.seeActions(membership.role)) return { status: "error", message: ACTIONS_FORBIDDEN };
  const values = formValues(formData, [...DISMISS_FIELDS]);
  const parsed = dismissSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("dismiss_alert", {
    p_academy_id: academy.id,
    p_alert_id: id,
    p_reason: parsed.data.reason,
    p_note: parsed.data.note,
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateAlerts(academy.slug, id);
  return { status: "success", message: "Aviso dispensado." };
}

/** Configurações → Ações: prazos, sinais ligados e início do piloto (só o dono). */
export async function saveAlertSettingsAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.configureActions(membership.role))
    return { status: "error", message: ACTIONS_FORBIDDEN };
  const values = formValues(
    formData,
    ALERT_SETTINGS_FIELDS.filter((f) => f !== "enabledKinds"),
  );
  // Os sinais ligados são caixas de marcar: vários valores com o mesmo nome.
  const enabledKinds = formData.getAll("enabledKinds").filter((v) => typeof v === "string");
  values.enabledKinds = enabledKinds.join(",");
  const parsed = alertSettingsSchema.safeParse({ ...values, enabledKinds });
  if (!parsed.success) return validationError(parsed.error, values);

  const { timezone } = await getAcademySettings(academy.id);
  if (parsed.data.pilotStartedOn && parsed.data.pilotStartedOn > todayIn(timezone))
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { pilotStartedOn: [PILOT_IN_FUTURE_MESSAGE] },
      values,
    };

  const { error } = await rpc("save_alert_settings", {
    p_academy_id: academy.id,
    p_settings: alertSettingsPayload(parsed.data),
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidatePath(actionsSettingsPath(academy.slug));
  revalidatePath(actionsPath(academy.slug));
  revalidatePath(`/app/${academy.slug}/results`);
  return { status: "success", message: "Configuração salva." };
}

/** Modelo de mensagem de um sinal (só o dono). Texto vazio volta ao padrão do app. */
export async function saveMessageTemplateAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.configureActions(membership.role))
    return { status: "error", message: ACTIONS_FORBIDDEN };
  const values = formValues(formData, [...MESSAGE_TEMPLATE_FIELDS]);
  const parsed = messageTemplateSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("save_message_template", {
    p_academy_id: academy.id,
    p_kind: parsed.data.kind,
    p_body: parsed.data.body,
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidatePath(actionsSettingsPath(academy.slug));
  revalidatePath(actionsPath(academy.slug));
  return {
    status: "success",
    message: parsed.data.body === "" ? "Modelo voltou ao texto padrão." : "Modelo salvo.",
  };
}

/**
 * "Não quer mensagens" na ficha do aluno ou do responsável (dono e admin). O tipo e o id vêm do
 * bind da página; o banco confere que o cadastro é da academia do papel (e audita).
 */
export async function setContactOptOutAction(
  slug: string,
  subjectType: string,
  subjectId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readId(subjectId);
  if (!id || !isOptOutSubjectType(subjectType))
    return { status: "error", message: ACTIONS_INVALID };
  if (!can.setContactOptOut(membership.role))
    return { status: "error", message: ACTIONS_FORBIDDEN };
  const values = formValues(formData, [...OPT_OUT_FIELDS]);
  const parsed = optOutSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const { error } = await rpc("set_contact_opt_out", {
    p_subject_type: subjectType,
    p_subject_id: id,
    p_value: parsed.data.value,
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  if (subjectType === "student") revalidatePath(`/app/${academy.slug}/students/${id}`);
  else {
    revalidatePath(`/app/${academy.slug}/guardians/${id}`, "layout");
    revalidatePath(`/app/${academy.slug}/students/[studentId]`, "page");
  }
  revalidatePath(actionsPath(academy.slug));
  return {
    status: "success",
    message: parsed.data.value
      ? "Marcado: não quer receber mensagens."
      : "Pode voltar a receber mensagens.",
  };
}
