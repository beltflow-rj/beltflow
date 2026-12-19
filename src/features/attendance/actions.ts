"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIn } from "@/lib/classes/domain";
import { attendancePath, classPath, homePath, ROUTE_FILES, rollPath } from "@/lib/classes/paths";
import { openSessionArgs, recordAttendanceArgs } from "@/lib/classes/payloads";
import type {
  AttendanceEntryInput,
  CandidateSearchResult,
  DropInCandidate,
  RecordAttendanceResult,
} from "@/lib/classes/results";
import { getCurrentUser } from "@/lib/auth/session";
import { searchQuerySchema } from "@/lib/classes/search";
import { ATTENDANCE_LOOKBACK_DAYS, isAttendanceDateAllowed } from "@/lib/classes/slots";
import { requireAcademy } from "@/lib/data/academies";
import { searchDropInCandidates } from "@/lib/data/attendance";
import { classExists, sessionExists } from "@/lib/data/classes";
import { getAcademySettings } from "@/lib/data/students";
import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import {
  cancelSessionSchema,
  openSessionSchema,
  recordAttendanceSchema,
  sessionInstructorSchema,
} from "@/lib/validations/classes";
import { uuidSchema } from "@/lib/validations/schemas";

// Aulas e chamada. Regra de todas as ações: o slug vem da URL e a academia é resolvida no
// servidor (requireAcademy); can.takeAttendance só evita trabalho e dá a mensagem certa, a
// autorização final (papel, prazo de 48 h do professor, aula cancelada ou futura) é das RPCs.
// Todo id e toda marcação vêm do cliente (inclusive os argumentos do .bind()) e passam pelo Zod,
// e o id da aula ou da turma é conferido contra a academia da URL antes da RPC (inScope). Os
// caminhos revalidados e o redirecionamento usam o slug canônico da academia, nunca o recebido.

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });
/**
 * A marcação chegou sem sessão (ela venceu ou foi encerrada). A chamada mostra "Entrar de novo"
 * junto (navegação suave: a memória da aba fica), e a marcação espera nela até a pessoa voltar.
 */
const SESSION_EXPIRED =
  "Sua sessão terminou. Toque em Entrar de novo: a marcação fica guardada nesta aba até você voltar.";
/**
 * A marcação chegou com a sessão de outro usuário (outra pessoa entrou na mesma aba). Quem lê é
 * quem fez a chamada: "Tentar de novo" daria o mesmo erro enquanto a outra conta estiver
 * conectada, então o caminho é entrar de novo com a própria conta (a chamada mostra o link).
 */
const SESSION_CHANGED =
  "Outra conta entrou neste aparelho, e a marcação não foi salva. Toque em Entrar de novo para voltar à sua conta.";
const SEARCH_FAILED = "Não foi possível buscar alunos. Tente de novo.";
const INVALID_SESSION = "Aula inválida.";
const INSTRUCTOR_GONE = "Este professor não está mais ativo. Escolha outro ou deixe sem professor.";

/** Telas que mostram a aula: a chamada dela, a tela "Chamada", o início e as páginas de turma. */
function revalidateSessionViews(
  slug: string,
  sessionId: string,
  opts: { students?: boolean } = {},
) {
  revalidatePath(rollPath(slug, sessionId));
  revalidatePath(attendancePath(slug));
  revalidatePath(homePath(slug));
  revalidatePath(ROUTE_FILES.classPage, "page");
  // Faltas novas mudam a frequência na ficha dos alunos.
  if (opts.students) revalidatePath(ROUTE_FILES.studentPage, "page");
}

/**
 * O id que veio do cliente é desta academia? null = sim; senão, a mensagem a mostrar ("não
 * encontrado" para id de outra academia ou inexistente, sem dizer qual dos dois).
 */
async function inScope(check: Promise<boolean>): Promise<string | null> {
  try {
    return (await check) ? null : NOT_FOUND;
  } catch {
    return GENERIC_ERROR;
  }
}

const OPEN_SESSION_FIELDS = [
  "classId",
  "scheduleId",
  "sessionDate",
  "startTime",
  "durationMinutes",
];

/**
 * Abre a chamada (open_session, idempotente: se a aula já existe, devolve a mesma). Campos do
 * FormData: classId e sessionDate sempre; horário da grade → scheduleId; aula extra → startTime
 * e durationMinutes. A data vale de hoje − 30 até hoje (fuso da academia). Sucesso: redireciona
 * para a chamada da aula. No erro, `message` já traz o motivo (o card "Abrir chamada" só tem
 * campos ocultos) e `fieldErrors` marca o campo no formulário "Aula extra".
 */
export async function openSessionAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, OPEN_SESSION_FIELDS);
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

  const supabase = await createClient();
  const { data: sessionId, error } = await supabase.rpc(
    "open_session",
    openSessionArgs(parsed.data),
  );
  if (error || !sessionId) return { status: "error", message: translateDbError(error), values };

  revalidatePath(attendancePath(academy.slug));
  revalidatePath(homePath(academy.slug));
  revalidatePath(classPath(academy.slug, parsed.data.classId));
  redirect(rollPath(academy.slug, sessionId));
}

/**
 * Grava marcações de uma aula (record_attendance), um aluno ou vários (até 300) por vez:
 * argumentos simples, chamada direto pelo componente da chamada a cada toque. status null apaga
 * a marcação (use só para "Remover avulso"). NÃO revalida nada: a tela mantém o próprio estado
 * (otimista) sem recarregar. `saved` = linhas que mudaram de fato; `at`, o instante do servidor
 * depois da gravação (a chamada o compara com o instante do retrato da página). Na falha da RPC,
 * `code` traz a chave do erro, só quando é uma das nossas (dbErrorKey): a RPC recusou, e nada foi
 * gravado. Com a aula conferida nesta academia, "not_found" é de um aluno, e a chamada isola o
 * aluno que falhou (ATTENDANCE_ENTRY_ERROR_CODES). Sem `code` (aula de outra academia, erro do
 * sistema), a falha vale para o envio inteiro, e a chamada trata a marcação como talvez gravada.
 *
 * `userId` é o usuário que fez a chamada na aba. A fila de envio continua depois de a pessoa sair
 * da chamada: se a sessão dela caiu e outra pessoa entrou na mesma aba, a marcação chegaria com a
 * sessão de outro usuário, gravada em nome dele. Ela é recusada (`session_changed`, nada gravado)
 * e fica para quem a fez. O valor do cliente só serve para recusar, nunca para autorizar. Sem
 * sessão, a recusa é `not_authenticated` (a chamada mostra o motivo e não fica em dúvida): o
 * redirecionamento para o login fica para a navegação seguinte.
 */
export async function recordAttendanceAction(
  slug: string,
  sessionId: string,
  entries: readonly AttendanceEntryInput[],
  userId: string,
): Promise<RecordAttendanceResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: SESSION_EXPIRED, code: "not_authenticated" };
  if (user.id !== userId) return { ok: false, error: SESSION_CHANGED, code: "session_changed" };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { ok: false, error: FORBIDDEN };
  const parsed = recordAttendanceSchema.safeParse({ sessionId, entries });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? translateDbError({ message: "invalid_attendance" }),
    };
  }
  // Uma consulta por chave primária a cada envio (os toques no meio de um envio saem juntos).
  const outOfScope = await inScope(sessionExists(academy.id, parsed.data.sessionId));
  if (outOfScope) return { ok: false, error: outOfScope };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "record_attendance",
    recordAttendanceArgs(parsed.data.sessionId, parsed.data.entries),
  );
  if (error) {
    // Só a chave conhecida vai ao navegador; a mensagem bruta do banco fica no servidor.
    const code = dbErrorKey(error);
    return { ok: false, error: translateDbError(error), ...(code ? { code } : {}) };
  }
  // Depois da gravação: um retrato da página feito antes deste instante pode não ter a marcação.
  return { ok: true, saved: data ?? 0, at: Date.now() };
}

function closedMessage(absences: number): string {
  if (absences === 0) return "Chamada fechada.";
  return absences === 1
    ? "Chamada fechada. 1 falta registrada para quem ficou sem marcação."
    : `Chamada fechada. ${absences} faltas registradas para quem ficou sem marcação.`;
}

/**
 * Fecha a chamada (close_session): quem ficou sem marcação na lista principal leva falta (os
 * trancados não). Fechar de novo não muda nada (0 faltas). Bind: (slug, sessionId).
 * `data.absences` = faltas criadas agora.
 */
export async function closeSessionAction(
  slug: string,
  sessionId: string,
  _prev: ActionState<{ absences: number }>,
): Promise<ActionState<{ absences: number }>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(sessionId);
  if (!id.success) return { status: "error", message: INVALID_SESSION };
  const outOfScope = await inScope(sessionExists(academy.id, id.data));
  if (outOfScope) return { status: "error", message: outOfScope };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("close_session", { p_session_id: id.data });
  if (error) return { status: "error", message: translateDbError(error) };

  const absences = data ?? 0;
  revalidateSessionViews(academy.slug, id.data, { students: true });
  return { status: "success", message: closedMessage(absences), data: { absences } };
}

/**
 * Cancela a aula (cancel_session): só sem nenhuma marcação, com motivo de 3 a 300 caracteres.
 * Bind: (slug, sessionId); campo do FormData: reason.
 */
export async function cancelSessionAction(
  slug: string,
  sessionId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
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
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateSessionViews(academy.slug, parsed.data.sessionId);
  return { status: "success", message: "Aula cancelada." };
}

/**
 * Troca o professor da aula (set_session_instructor). Bind: (slug, sessionId); campo do
 * FormData: instructorId (vazio = sem professor). Só professores ativos.
 */
export async function setSessionInstructorAction(
  slug: string,
  sessionId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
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

/**
 * Busca para "Incluir avulso": argumentos simples, chamada direto pelo componente da chamada.
 * Até 10 alunos que podem treinar, fora da lista da aula e ainda não marcados nela. Busca vazia
 * ou de uma letra devolve lista vazia. Para incluir, chame recordAttendanceAction com
 * status "present" (o banco marca como avulso).
 */
export async function searchDropInCandidatesAction(
  slug: string,
  sessionId: string,
  query: string,
): Promise<CandidateSearchResult<DropInCandidate>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.takeAttendance(membership.role)) return { ok: false, error: FORBIDDEN };
  const id = uuidSchema.safeParse(sessionId);
  if (!id.success) return { ok: false, error: INVALID_SESSION };
  const q = searchQuerySchema.safeParse(query);
  if (!q.success) return { ok: false, error: q.error.issues[0]?.message ?? "Busca inválida." };
  try {
    const students = await searchDropInCandidates(academy.id, id.data, q.data);
    return students === null
      ? { ok: false, error: "Aula não encontrada." }
      : { ok: true, students };
  } catch {
    return { ok: false, error: SEARCH_FAILED };
  }
}

export type TabClockResult =
  { ok: true; clock: Record<string, number> } | { ok: false; error: string };

/**
 * Relógio da aba na aula (attendance_tab_clock): o maior `seq` que o banco já aplicou desta aba em
 * cada aluno, só das marcações da própria conta. A chamada lê ao abrir (e depois de recarregar)
 * para recomeçar o contador acima dele: um `seq` repetido seria ignorado pelo banco como velho.
 */
export async function attendanceTabClockAction(
  slug: string,
  sessionId: string,
  tabId: string,
): Promise<TabClockResult> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.seeAttendanceDetails(membership.role)) return { ok: false, error: FORBIDDEN };
  const ids = z
    .object({ sessionId: uuidSchema, tabId: uuidSchema })
    .safeParse({ sessionId, tabId });
  if (!ids.success) return { ok: false, error: INVALID_SESSION };
  const outOfScope = await inScope(sessionExists(academy.id, ids.data.sessionId));
  if (outOfScope) return { ok: false, error: outOfScope };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("attendance_tab_clock", {
    p_session_id: ids.data.sessionId,
    p_tab_id: ids.data.tabId,
  });
  if (error) return { ok: false, error: translateDbError(error) };
  return {
    ok: true,
    clock: Object.fromEntries((data ?? []).map((r) => [r.student_id, Number(r.seq)])),
  };
}
