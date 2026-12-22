import "server-only";

import { getCurrentUser } from "@/lib/auth/session";
import { recordAttendanceArgs } from "@/lib/classes/payloads";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { requireAcademy } from "@/lib/data/academies";
import { sessionExists } from "@/lib/data/classes";
import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { recordAttendanceSchema } from "@/lib/validations/classes";

// Gravação de marcações da chamada, a mesma para os dois caminhos que a chamam: a Server Action
// recordAttendanceAction e o Route Handler da chamada (attendance/[sessionId]/marks/route.ts), que
// a chamada usa para não esperar na fila de Server Actions do Next atrás de uma gravação presa.

export const FORBIDDEN = translateDbError({ message: "forbidden" });
export const NOT_FOUND = translateDbError({ message: "not_found" });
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

/**
 * O id que veio do cliente é desta academia? null = sim; senão, a mensagem a mostrar ("não
 * encontrado" para id de outra academia ou inexistente, sem dizer qual dos dois).
 */
export async function inScope(check: Promise<boolean>): Promise<string | null> {
  try {
    return (await check) ? null : NOT_FOUND;
  } catch {
    return GENERIC_ERROR;
  }
}

/**
 * Grava marcações de uma aula (record_attendance), um aluno ou vários (até 300) por vez. status
 * null apaga a marcação ("Remover avulso", "Desfazer marcações"). Cada marcação pode levar o id da
 * aba e o seq dela (os dois juntos): o banco ignora a marcação mais velha da mesma aba que chegar
 * depois, e recusa (`session_changed`) a de um id de aba já usado por outra conta nesta aula. NÃO
 * revalida nada: a tela mantém o próprio estado (otimista) sem recarregar. `saved` = linhas que
 * mudaram de fato (a marcação ignorada não conta); `at`, o instante do servidor depois da gravação
 * (a chamada o compara com o instante do retrato da página). Na falha da RPC, `code` traz a chave
 * do erro, só quando é uma das nossas (dbErrorKey): a RPC recusou, e nada foi gravado. Com a aula
 * conferida nesta academia, "not_found" é de um aluno, e a chamada isola o aluno que falhou
 * (ATTENDANCE_ENTRY_ERROR_CODES). Sem `code` (aula de outra academia, erro do sistema), a falha
 * vale para o envio inteiro, e a chamada trata a marcação como talvez gravada.
 *
 * `userId` é o usuário que fez a chamada na aba. A fila de envio continua depois de a pessoa sair
 * da chamada: se a sessão dela caiu e outra pessoa entrou na mesma aba, a marcação chegaria com a
 * sessão de outro usuário, gravada em nome dele. Ela é recusada (`session_changed`, nada gravado)
 * e fica para quem a fez. O valor do cliente só serve para recusar, nunca para autorizar. Sem
 * sessão, a recusa é `not_authenticated` (a chamada mostra o motivo e não fica em dúvida).
 * Todo argumento vem do cliente e passa pelo Zod (o slug pelo requireAcademy).
 */
export async function recordAttendance(
  slug: string,
  sessionId: unknown,
  entries: unknown,
  userId: unknown,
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
