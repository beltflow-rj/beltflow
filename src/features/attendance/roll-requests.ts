import "server-only";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { FORBIDDEN, inScope } from "@/features/attendance/record-attendance";
import { getCurrentUser } from "@/lib/auth/session";
import { attendancePath, homePath, ROUTE_FILES, rollPath } from "@/lib/classes/paths";
import type { CandidateSearchResult, DropInCandidate } from "@/lib/classes/results";
import { searchQuerySchema } from "@/lib/classes/search";
import { requireAcademy } from "@/lib/data/academies";
import { searchDropInCandidates } from "@/lib/data/attendance";
import { sessionExists } from "@/lib/data/classes";
import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// O que os caminhos próprios da chamada (attendance/[sessionId]/*/route.ts) fazem, além de gravar marcações
// (record-attendance.ts). As regras são as das ações (actions.ts): a academia vem do slug da URL, e todo id do cliente é
// conferido contra ela antes da RPC, que autoriza.
//
// Fora do "use server" de propósito: um route.ts que alcança um arquivo desses vira, para o Next, dono das ações dele. A
// ação que sai com a pessoa já em outra tela (a de antes demorou) é entregue ao primeiro dono; o route.ts não sabe
// responder, e ela se perde calada (tests/unit/route-actions-static.test.ts).

export const INVALID_SESSION = "Aula inválida.";
const SEARCH_FAILED = "Não foi possível buscar alunos. Tente de novo.";

/** Telas que mostram a aula: a chamada dela, a tela "Chamada", o início e as páginas de turma. */
export function revalidateSessionViews(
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
 * A tela foi aberta por `userId`, e a sessão agora é de outra conta (alguém entrou com a própria noutra aba)? Como em
 * recordAttendance, o `userId` do cliente só serve para recusar. Sem sessão, quem responde é requireAcademy, que leva
 * ao login.
 */
export async function isOtherAccount(userId: unknown): Promise<boolean> {
  const user = await getCurrentUser();
  return user !== null && user.id !== userId;
}

/**
 * A recusa do que chega com a sessão de outra conta, com o que não foi feito ("a chamada não foi fechada"), ou null.
 * Sem ela, o que uma pessoa manda ficaria em nome da outra.
 */
export async function refuseOtherAccount(
  userId: unknown,
  undone: string,
): Promise<ActionState<never> | null> {
  if (!(await isOtherAccount(userId))) return null;
  return {
    status: "error",
    message: `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`,
    code: "session_changed",
  };
}

function closedMessage(absences: number): string {
  if (absences === 0) return "Chamada fechada.";
  return absences === 1
    ? "Chamada fechada. 1 falta registrada para quem ficou sem marcação."
    : `Chamada fechada. ${absences} faltas registradas para quem ficou sem marcação.`;
}

/**
 * Fecha a chamada (close_session): quem ficou sem marcação na lista principal leva falta (os
 * trancados não). Fechar de novo não muda nada (0 faltas). `data.absences` = faltas criadas agora.
 * `userId`: quem abriu a chamada (refuseOtherAccount).
 */
export async function closeSession(
  slug: string,
  sessionId: string,
  userId: unknown,
): Promise<ActionState<{ absences: number }>> {
  const refused = await refuseOtherAccount(userId, "a chamada não foi fechada");
  if (refused) return refused;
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
 * Busca para "Incluir avulso": até 10 alunos que podem treinar, fora da lista da aula e ainda não marcados nela. Busca
 * vazia ou de uma letra devolve lista vazia. Incluir é gravar a marcação "present" (o banco marca como avulso).
 */
export async function findDropInCandidates(
  slug: string,
  sessionId: string,
  query: unknown,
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

/**
 * Relógio da aba na aula (attendance_tab_clock): o maior `seq` que o banco já aplicou desta aba em
 * cada aluno, só das marcações da própria conta. A chamada lê ao abrir (e depois de recarregar)
 * para recomeçar o contador acima dele: um `seq` repetido seria ignorado pelo banco como velho.
 */
export async function readTabClock(
  slug: string,
  sessionId: string,
  tabId: string,
): Promise<{ ok: true; clock: Record<string, number> } | { ok: false; error: string }> {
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
