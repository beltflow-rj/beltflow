"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { todayIn } from "@/lib/classes/domain";
import { attendancePath, classPath, homePath, rollPath } from "@/lib/classes/paths";
import { FORBIDDEN, inScope, NOT_FOUND } from "@/features/attendance/record-attendance";
import { INVALID_SESSION, revalidateSessionViews } from "@/features/attendance/roll-requests";
import { refuseOtherAccount } from "@/features/auth/other-account";
import { openSessionArgs } from "@/lib/classes/payloads";
import { ATTENDANCE_LOOKBACK_DAYS, isAttendanceDateAllowed } from "@/lib/classes/slots";
import { requireAcademy } from "@/lib/data/academies";
import { getScheduledSlot, type ScheduledSlot } from "@/lib/data/attendance";
import { classExists, classNameOf, sessionExists } from "@/lib/data/classes";
import { noClassPeriodOn } from "@/lib/data/days";
import { getAcademySettings } from "@/lib/data/students";
import { noClassKey, rangeText } from "@/lib/days/domain";
import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import {
  cancelSessionSchema,
  openSessionSchema,
  sessionInstructorSchema,
  skipMissedRollSchema,
} from "@/lib/validations/classes";
import { uuidSchema } from "@/lib/validations/schemas";

// Aulas e chamada. Regra de todas as ações: o slug vem da URL e a academia é resolvida no
// servidor (requireAcademy); can.takeAttendance só evita trabalho e dá a mensagem certa, a
// autorização final (papel, prazo de 72 h do professor, aula cancelada ou futura) é das RPCs.
// Todo id vem do cliente (inclusive os argumentos do .bind()) e passa pelo Zod, e o id da aula ou
// da turma é conferido contra a academia da URL antes da RPC (inScope). Os caminhos revalidados e
// o redirecionamento usam o slug canônico da academia, nunca o recebido. Marcar, fechar e buscar
// avulso não são ações: têm caminho próprio (record-attendance.ts e roll-requests.ts). Todas levam quem
// abriu a tela (`userId`), e com a sessão de outra conta nada é feito (refuseOtherAccount).

const INSTRUCTOR_GONE = "Este professor não está mais ativo. Escolha outro ou deixe sem professor.";
/** Com duas aulas no mesmo horário, a resposta pode ficar perto do botão da outra: ela diz de qual turma fala. */
const gridChanged = (className: string | null) =>
  `A grade da turma${className ? ` ${className}` : ""} mudou, e a tela já foi atualizada. Se ainda faltar a chamada, toque de novo em Abrir chamada.`;

const OPEN_SESSION_FIELDS = [
  "classId",
  "scheduleId",
  "sessionDate",
  "startTime",
  "durationMinutes",
];

/** O aviso de antes de abrir uma chamada num dia sem aula; null: pode abrir. Sem conseguir conferir, abre. */
async function noClassWarning(
  academyId: string,
  classId: string,
  date: string,
  evenSo: FormDataEntryValue | null,
): Promise<string | null> {
  // A confirmação vale só para a turma e o dia do aviso: na aula extra, a pessoa pode trocar os dois.
  if (evenSo === noClassKey(classId, date)) return null;
  const period = await noClassPeriodOn(academyId, classId, date).catch(() => null);
  if (!period) return null;
  return `Esta turma está sem aula ${rangeText(period.startsOn, period.endsOn)}. Se houve treino, abra mesmo assim: o dia volta a contar para ela.`;
}

/**
 * Abre a chamada (open_session, idempotente: se a aula já existe, devolve a mesma). Campos do
 * FormData: classId e sessionDate sempre; horário da grade → scheduleId; aula extra → startTime
 * e durationMinutes. A data vale de hoje − 30 até hoje (fuso da academia). Sucesso: redireciona
 * para a chamada da aula. No erro, `message` já traz o motivo (o card "Abrir chamada" só tem
 * campos ocultos) e `fieldErrors` marca o campo no formulário "Aula extra". Se o horário saiu da
 * grade com a tela aberta, ela se atualiza: na lista de aulas sem chamada, a aula volta como extra. Num dia sem aula
 * (Sprint 19b), avisa antes (`no_class_day`), e só abre com o `evenSo` do aviso.
 * Bind: (slug, userId).
 */
export async function openSessionAction(
  slug: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = formValues(formData, OPEN_SESSION_FIELDS);
  const refused = await refuseOtherAccount(userId, "a chamada não foi aberta");
  if (refused) return { ...refused, values };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const parsed = openSessionSchema.safeParse(values);
  if (!parsed.success) {
    const state = validationError(parsed.error, values);
    return { ...state, message: parsed.error.issues[0]?.message ?? state.message };
  }

  const outOfScope = await inScope(classExists(academy.id, parsed.data.classId));
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const date = parsed.data.sessionDate;
  if (!isAttendanceDateAllowed(date, today)) {
    const message =
      date > today
        ? translateDbError({ message: "session_in_future" })
        : `Escolha uma data dos últimos ${ATTENDANCE_LOOKBACK_DAYS} dias.`;
    return { status: "error", message, fieldErrors: { sessionDate: [message] }, values };
  }
  const { classId } = parsed.data;
  const warning = await noClassWarning(academy.id, classId, date, formData.get("evenSo"));
  if (warning) {
    return {
      status: "error",
      message: warning,
      code: "no_class_day",
      values: { ...values, evenSo: noClassKey(classId, date) },
    };
  }

  const supabase = await createClient();
  const { data: sessionId, error } = await supabase.rpc(
    "open_session",
    openSessionArgs(parsed.data),
  );
  if (dbErrorKey(error) === "schedule_inactive") {
    revalidatePath(attendancePath(academy.slug));
    const name = await classNameOf(academy.id, parsed.data.classId).catch(() => null);
    return { status: "error", message: gridChanged(name), values };
  }
  if (error || !sessionId) return { status: "error", message: translateDbError(error), values };

  revalidatePath(attendancePath(academy.slug));
  revalidatePath(homePath(academy.slug));
  revalidatePath(classPath(academy.slug, parsed.data.classId));
  redirect(rollPath(academy.slug, sessionId));
}

/** Recusas de cancel_session que dizem que a chamada na tela está velha (outro aparelho mexeu nela). */
const STALE_ROLL_KEYS = ["session_has_attendance", "session_closed"];

/**
 * Cancela a aula (cancel_session): só sem nenhuma marcação, com motivo de 3 a 300 caracteres. Se a
 * recusa mostra que outro aparelho marcou ou fechou, a página volta com o retrato novo:
 * sem ele, as marcações que impedem o cancelamento não aparecem, nem o botão de desfazê-las.
 * Bind: (slug, sessionId, userId); campo do FormData: reason.
 */
export async function cancelSessionAction(
  slug: string,
  sessionId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "a aula não foi cancelada");
  if (refused) return { ...refused, values: formValues(formData, ["reason"]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(sessionId);
  if (!id.success) return { status: "error", message: INVALID_SESSION };
  const values = formValues(formData, ["reason"]);
  const parsed = cancelSessionSchema.safeParse({ sessionId: id.data, reason: values.reason });
  if (!parsed.success) return validationError(parsed.error, values);
  const outOfScope = await inScope(sessionExists(academy.id, parsed.data.sessionId));
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_session", {
    p_session_id: parsed.data.sessionId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    if (STALE_ROLL_KEYS.includes(dbErrorKey(error) ?? "")) {
      revalidateSessionViews(academy.slug, parsed.data.sessionId);
    }
    return { status: "error", message: translateDbError(error), values };
  }

  revalidateSessionViews(academy.slug, parsed.data.sessionId);
  return { status: "success", message: "Aula cancelada." };
}

const ALREADY_OPENED = "Alguém já abriu a chamada desta aula. Recarregue a página para ver.";
const LEFT_OPEN =
  "A aula foi aberta, mas o cancelamento não foi salvo. Ela está em Chamadas em aberto: entre nela e toque em Cancelar aula.";
const UNCONFIRMED = "Não foi possível confirmar se ficou registrado. Recarregue a página para ver.";

/**
 * "Não houve aula" num horário da grade sem chamada: abre a aula e a cancela com o motivo (open_session e
 * cancel_session). Campos do FormData: classId, scheduleId, sessionDate (de hoje − 30 até ontem) e reason. O horário
 * que já saiu da grade abre como aula extra, com a hora e a duração dele, lidas aqui no banco. Com a
 * aula já aberta ou fechada por alguém, recusa: open_session devolveria essa mesma aula, e o cancelamento cairia
 * nela. Já cancelada é sucesso. São duas gravações: se só a primeira valer, a resposta diz onde a aula ficou. Se o
 * banco não responder a uma delas, a gravação pode ter valido, e a resposta sai de como a aula está agora.
 * Bind: (slug, userId).
 */
export async function skipMissedRollAction(
  slug: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = formValues(formData, ["classId", "scheduleId", "sessionDate", "reason"]);
  const refused = await refuseOtherAccount(userId, "nada foi registrado");
  if (refused) return { ...refused, values };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const parsed = skipMissedRollSchema.safeParse(values);
  if (!parsed.success) {
    const state = validationError(parsed.error, values);
    // Só o motivo tem campo na tela: o erro de um campo oculto vai na mensagem.
    if (state.fieldErrors?.reason) return state;
    return { ...state, message: parsed.error.issues[0]?.message ?? state.message };
  }
  const { reason, ...slot } = parsed.data;

  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  if (slot.sessionDate >= today || !isAttendanceDateAllowed(slot.sessionDate, today)) {
    const message = `Escolha uma data dos últimos ${ATTENDANCE_LOOKBACK_DAYS} dias, antes de hoje.`;
    return { status: "error", message, values };
  }

  let scheduled: ScheduledSlot | null;
  try {
    scheduled = await getScheduledSlot(academy.id, slot);
  } catch {
    return { status: "error", message: GENERIC_ERROR, values };
  }
  if (!scheduled) return { status: "error", message: NOT_FOUND, values };
  const { className, startTime, durationMinutes, offGrid, session } = scheduled;
  if (session && session.status !== "cancelled") {
    return { status: "error", message: ALREADY_OPENED, values };
  }
  const done: ActionState = {
    status: "success",
    message: `Registrado: não houve aula de ${className} em ${formatDateBR(slot.sessionDate)}, às ${startTime}. Para desfazer, escolha esse dia em Frequência, toque em Ver chamada e em Reabrir aula.`,
  };
  if (session) {
    revalidateSessionViews(academy.slug, session.id);
    return done;
  }

  const supabase = await createClient();
  const { data: sessionId, error: openError } = await supabase.rpc(
    "open_session",
    openSessionArgs(
      offGrid
        ? { ...slot, scheduleId: null, startTime, durationMinutes }
        : { ...slot, startTime: null, durationMinutes: null },
    ),
  );
  if (dbErrorKey(openError)) {
    return { status: "error", message: translateDbError(openError), values };
  }
  if (sessionId) {
    const { error } = await supabase.rpc("cancel_session", {
      p_session_id: sessionId,
      p_reason: reason,
    });
    const refusal = dbErrorKey(error);
    if (!error || refusal) revalidateSessionViews(academy.slug, sessionId);
    if (!error) return done;
    if (refusal) {
      // Alguém marcou ou fechou entre a conferência e o cancelamento.
      const taken = STALE_ROLL_KEYS.includes(refusal);
      return { status: "error", message: taken ? ALREADY_OPENED : LEFT_OPEN, values };
    }
  }

  // Erro sem chave nossa: o banco não respondeu.
  const current = await getScheduledSlot(academy.id, slot).catch(() => undefined);
  if (current === undefined) return { status: "error", message: UNCONFIRMED, values };
  if (!current?.session) return { status: "error", message: translateDbError(openError), values };
  revalidateSessionViews(academy.slug, current.session.id);
  if (current.session.status === "cancelled") return done;
  const message = current.session.status === "open" ? LEFT_OPEN : ALREADY_OPENED;
  return { status: "error", message, values };
}

/**
 * Reabre a aula cancelada (reopen_session): ela volta aberta e sem marcação, como nasceu. Mesmos
 * papéis e mesmo prazo do cancelamento. Bind: (slug, sessionId, userId).
 */
export async function reopenSessionAction(
  slug: string,
  sessionId: string,
  userId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "a aula não foi reaberta");
  if (refused) return refused;
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(sessionId);
  if (!id.success) return { status: "error", message: INVALID_SESSION };
  const outOfScope = await inScope(sessionExists(academy.id, id.data));
  if (outOfScope) return { status: "error", message: outOfScope };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_session", { p_session_id: id.data });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateSessionViews(academy.slug, id.data);
  return { status: "success", message: "Aula reaberta. Já dá para fazer a chamada." };
}

/**
 * Troca o professor da aula (set_session_instructor). Bind: (slug, sessionId, userId); campo do
 * FormData: instructorId (vazio = sem professor). Só professores ativos.
 */
export async function setSessionInstructorAction(
  slug: string,
  sessionId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o professor não foi trocado");
  if (refused) return { ...refused, values: formValues(formData, ["instructorId"]) };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(sessionId);
  if (!id.success) return { status: "error", message: INVALID_SESSION };
  const values = formValues(formData, ["instructorId"]);
  const parsed = sessionInstructorSchema.safeParse({
    sessionId: id.data,
    instructorId: values.instructorId,
  });
  if (!parsed.success) return validationError(parsed.error, values);
  // A aula é desta academia; o professor, a RPC confere na academia da aula (a mesma).
  const outOfScope = await inScope(sessionExists(academy.id, parsed.data.sessionId));
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_session_instructor", {
    p_session_id: parsed.data.sessionId,
    p_instructor_id: sqlNullable(parsed.data.instructorId),
  });
  if (error?.message === "not_found" && parsed.data.instructorId) {
    return {
      status: "error",
      message: INSTRUCTOR_GONE,
      fieldErrors: { instructorId: [INSTRUCTOR_GONE] },
      values,
    };
  }
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateSessionViews(academy.slug, parsed.data.sessionId);
  return {
    status: "success",
    message: parsed.data.instructorId
      ? "Professor da aula atualizado."
      : "A aula ficou sem professor.",
  };
}
