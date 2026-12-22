"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { leadPath, leadsPath } from "@/components/leads/view";
import {
  createLeadArgs,
  LEADS_FORBIDDEN,
  LEADS_INVALID,
  leadEventArgs,
  leadEventSchema,
  NEW_LEAD_FIELDS,
  newLeadSchema,
  stageArgs,
  stageSchema,
} from "@/features/leads/form-data";
import { type RepeatedRecords, repeatedRecordWarning } from "@/features/students/repeated-records";
import { requireAcademy } from "@/lib/data/academies";
import { getLead } from "@/lib/data/leads";
import { getAcademySettings } from "@/lib/data/students";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { DATA_NOTICE_VERSION, todayIn } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import {
  conversionGuardianSchema,
  createStudentSchema,
  ENROLLED_IN_FUTURE_MESSAGE,
} from "@/lib/validations/students";
import { uuidSchema } from "@/lib/validations/schemas";

// Ações do CRM de interessados (Sprint 07b). Regra de todas: o slug vem da URL e a academia é
// resolvida no servidor (requireAcademy); o academy_id NUNCA vem do formulário (um campo
// academy_id enviado é ignorado). A checagem do papel (can.*) só evita a ida ao banco e dá a
// mensagem certa: a autorização final é das RPCs (private.require_role, academia do próprio lead,
// 'not_found' para lead de outra academia). Os erros do banco saem só traduzidos.

/** Lista, ficha e Visão geral: o que muda quando um lead muda. */
function revalidateLeads(slug: string, leadId?: string) {
  revalidatePath(leadsPath(slug));
  revalidatePath(`/app/${slug}`);
  if (leadId) revalidatePath(leadPath(slug, leadId));
}

/** O id do lead (do bind da página), ou null. */
function readLeadId(leadId: unknown): string | null {
  const parsed = uuidSchema.safeParse(leadId);
  return parsed.success ? parsed.data : null;
}

/** "Novo interessado" (recepção; dono e admin). Abre a ficha do lead criado. */
export async function createLeadAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageLeads(membership.role)) return { status: "error", message: LEADS_FORBIDDEN };
  const values = formValues(formData, [...NEW_LEAD_FIELDS]);
  const parsed = newLeadSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values, ["dataNotice"]);

  const args = createLeadArgs(parsed.data);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_lead", {
    p_academy_id: academy.id,
    ...args,
    p_participant_age: sqlNullable<number>(args.p_participant_age),
    p_class_id: sqlNullable<string>(args.p_class_id),
    p_preferred_period: sqlNullable<string>(args.p_preferred_period),
    p_message: sqlNullable<string>(args.p_message),
  });
  if (error || !id) return { status: "error", message: translateDbError(error), values };

  revalidateLeads(academy.slug);
  redirect(leadPath(academy.slug, id));
}

/**
 * Mudar a etapa (dono e admin): contatado, aula agendada (data e turma), perdido (motivo) ou
 * reabrir um perdido como contatado. "Virou aluno" é a conversão (convertLeadAction).
 */
export async function updateLeadStageAction(
  slug: string,
  leadId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readLeadId(leadId);
  if (!id) return { status: "error", message: LEADS_INVALID };
  if (!can.manageLeads(membership.role)) return { status: "error", message: LEADS_FORBIDDEN };
  const values = formValues(formData, ["stage", "trialOn", "trialClassId", "lostReason"]);
  const parsed = stageSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const args = stageArgs(id, parsed.data);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_lead_stage", {
    ...args,
    p_trial_on: sqlNullable<string>(args.p_trial_on),
    p_trial_class_id: sqlNullable<string>(args.p_trial_class_id),
    p_lost_reason: sqlNullable<string>(args.p_lost_reason),
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateLeads(academy.slug, id);
  const message =
    parsed.data.stage === "trial_scheduled"
      ? "Aula experimental agendada."
      : parsed.data.stage === "lost"
        ? "Marcado como perdido."
        : "Etapa atualizada.";
  return { status: "success", message };
}

/**
 * "Registrar contato" (canal e resultado) ou nota (dono e admin). O contato num lead novo o leva a
 * contatado (o banco faz, com o evento de etapa): 2 toques a partir da lista.
 */
export async function addLeadEventAction(
  slug: string,
  leadId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readLeadId(leadId);
  if (!id) return { status: "error", message: LEADS_INVALID };
  if (!can.manageLeads(membership.role)) return { status: "error", message: LEADS_FORBIDDEN };
  const values = formValues(formData, ["kind", "channel", "outcome", "note"]);
  const parsed = leadEventSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const args = leadEventArgs(id, parsed.data);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_lead_event", {
    ...args,
    p_channel: sqlNullable<string>(args.p_channel),
    p_outcome: sqlNullable<string>(args.p_outcome),
    p_note: sqlNullable<string>(args.p_note),
  });
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateLeads(academy.slug, id);
  return {
    status: "success",
    message: parsed.data.kind === "note" ? "Nota registrada." : "Contato registrado.",
  };
}

/**
 * "Virou aluno" (dono e admin, que também cadastram aluno): o formulário de aluno de sempre
 * (createStudentSchema), já preenchido pela página. convert_lead_to_student cria o aluno com as
 * MESMAS regras do create_student e liga o lead na mesma transação; depois, a ficha do aluno.
 * Lead de criança: a seção "Responsável" (conversionGuardianSchema) vai junto, e o banco cria o
 * responsável e o vínculo na mesma transação, antes de limpar o contato do lead (000500). Aluno
 * parecido com outro da academia: avisa antes, como no cadastro.
 */
export async function convertLeadAction(
  slug: string,
  leadId: string,
  _prev: ActionState<never>,
  formData: FormData,
): Promise<ActionState<RepeatedRecords | undefined>> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readLeadId(leadId);
  if (!id) return { status: "error", message: LEADS_INVALID };
  if (!can.manageLeads(membership.role) || !can.editStudents(membership.role))
    return { status: "error", message: LEADS_FORBIDDEN };

  const values = formValues(formData, [
    "fullName",
    "birthDate",
    "email",
    "phone",
    "enrolledOn",
    "declaredBelt",
    "declaredDegree",
    "status",
    "dataNotice",
    "guardianFullName",
    "guardianPhone",
    "guardianEmail",
    "guardianRelationship",
    "guardianIsLegal",
  ]);
  // O lead decide se o responsável vem junto (o banco confere de novo: criança sem responsável não
  // converte; adulto ignora os campos).
  const lead = await getLead(academy.id, id);
  if (!lead) return { status: "error", message: LEADS_INVALID };
  const parsed = createStudentSchema.safeParse(values);
  const guardian = lead.forMinor ? conversionGuardianSchema.safeParse(values) : null;
  // Matrícula depois de hoje, no fuso da academia (o schema não sabe que dia é hoje lá).
  let futureEnrollment = false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(values.enrolledOn ?? "")) {
    const { timezone } = await getAcademySettings(academy.id);
    futureEnrollment = (values.enrolledOn ?? "") > todayIn(timezone);
  }
  if (!parsed.success || futureEnrollment || (guardian && !guardian.success)) {
    const base = parsed.success
      ? { status: "error" as const, message: "Revise os campos destacados.", values }
      : validationError(parsed.error, values, ["dataNotice"]);
    const fieldErrors = {
      ...base.fieldErrors,
      ...(guardian && !guardian.success ? validationError(guardian.error, values).fieldErrors : {}),
    };
    if (futureEnrollment && !fieldErrors.enrolledOn)
      fieldErrors.enrolledOn = [ENROLLED_IN_FUTURE_MESSAGE];
    return { ...base, fieldErrors };
  }
  const d = parsed.data;
  const g = guardian?.success ? guardian.data : null;
  const repeated = await repeatedRecordWarning(
    academy,
    formData,
    values,
    d,
    g && { fullName: g.guardianFullName, email: g.guardianEmail, phone: g.guardianPhone },
  );
  if (repeated) return repeated;

  const supabase = await createClient();
  const { data: studentId, error } = await supabase.rpc("convert_lead_to_student", {
    p_lead_id: id,
    p_full_name: d.fullName,
    p_birth_date: d.birthDate,
    p_email: d.email,
    p_phone: d.phone,
    p_status: d.status,
    p_enrolled_on: sqlNullable(d.enrolledOn),
    p_declared_belt: sqlNullable(d.declaredBelt),
    p_declared_degree: sqlNullable(d.declaredDegree),
    p_notice_version: DATA_NOTICE_VERSION,
    ...(g
      ? {
          p_guardian_full_name: g.guardianFullName,
          p_guardian_email: g.guardianEmail,
          p_guardian_phone: g.guardianPhone,
          p_guardian_relationship: g.guardianRelationship,
          p_guardian_is_legal: g.guardianIsLegal,
        }
      : {}),
  });
  if (error || !studentId) return { status: "error", message: translateDbError(error), values };

  revalidateLeads(academy.slug, id);
  revalidatePath(`/app/${academy.slug}/students`);
  redirect(`/app/${academy.slug}/students/${studentId}`);
}

/** "Excluir dados deste interessado" (só o dono): apaga o lead e o histórico na hora. */
export async function deleteLeadAction(
  slug: string,
  leadId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readLeadId(leadId);
  if (!id) return { status: "error", message: LEADS_INVALID };
  if (!can.deleteLead(membership.role)) return { status: "error", message: LEADS_FORBIDDEN };

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_lead", { p_lead_id: id });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateLeads(academy.slug);
  revalidatePath(`/app/${academy.slug}/leads/quarantine`);
  redirect(leadsPath(academy.slug));
}

/** "Liberar" um pedido da quarentena (só o dono): ele volta para a lista como novo. */
export async function releaseSpamLeadAction(
  slug: string,
  leadId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = readLeadId(leadId);
  if (!id) return { status: "error", message: LEADS_INVALID };
  if (!can.deleteLead(membership.role)) return { status: "error", message: LEADS_FORBIDDEN };

  const supabase = await createClient();
  const { error } = await supabase.rpc("release_spam_lead", { p_lead_id: id });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateLeads(academy.slug, id);
  revalidatePath(`/app/${academy.slug}/leads/quarantine`);
  return { status: "success", message: "Pedido liberado. Ele está na lista como novo." };
}

/** "Descartar todos" da quarentena (só o dono): apaga os pedidos de vez. */
export async function discardSpamLeadsAction(
  slug: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.deleteLead(membership.role)) return { status: "error", message: LEADS_FORBIDDEN };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("discard_spam_leads", { p_academy_id: academy.id });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateLeads(academy.slug);
  revalidatePath(`/app/${academy.slug}/leads/quarantine`);
  const count = typeof data === "number" ? data : 0;
  return {
    status: "success",
    message:
      count === 0
        ? "Não havia pedidos na quarentena."
        : count === 1
          ? "1 pedido descartado."
          : `${count} pedidos descartados.`,
  };
}
