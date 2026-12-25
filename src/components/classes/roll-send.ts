import { ROLL_SEND_TIMEOUT_MS } from "@/components/classes/roll-state";
import type { SentMark } from "@/components/classes/roll-store";
import { rollPath } from "@/lib/classes/paths";
import type {
  CandidateSearchResult,
  DropInCandidate,
  RecordAttendanceResult,
} from "@/lib/classes/results";
import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";

// Caminhos próprios da chamada no navegador (Route Handlers em attendance/[sessionId]/): as marcações, a
// busca de avulso e "Fechar chamada". As Server Actions do Next saem uma por vez, sem como cancelar a que está no ar: com
// uma gravação presa (conexão que caiu em silêncio), toda marcação seguinte esperaria atrás dela e
// estouraria o tempo-limite sem nem ter saído do navegador. Pelo fetch, cada envio sai na hora, a presa é
// cortada (createRollSender), e a ordem fica com o banco (o seq da aba:
// docs/sprints/ATTENDANCE_ORDERING_PLAN.md). Sem React (testado em
// tests/unit/attendance-roll-send.test.ts).

/** Endereço do caminho próprio das marcações da aula. */
export function marksPath(slug: string, sessionId: string): string {
  return `${rollPath(slug, sessionId)}/marks`;
}

/**
 * A resposta do caminho próprio, conferida. Qualquer coisa fora do formato (página de erro,
 * redirecionamento, JSON estranho) é um erro: a fila trata como sem resposta (pode ter sido
 * gravada), e nunca como sucesso.
 */
export function parseMarksResponse(body: unknown): RecordAttendanceResult {
  if (body === null || typeof body !== "object") throw new Error("Resposta inválida.");
  const { ok, saved, at, error, code } = body as Record<string, unknown>;
  if (ok === true && typeof saved === "number" && Number.isFinite(saved)) {
    return typeof at === "number" && Number.isFinite(at) ? { ok, saved, at } : { ok, saved };
  }
  if (ok === false && typeof error === "string") {
    return typeof code === "string" ? { ok, error, code } : { ok, error };
  }
  throw new Error("Resposta inválida.");
}

/**
 * Manda marcações da aula pelo caminho próprio. A sessão vai nos cookies (mesma origem); `userId`
 * é quem fez a chamada (o servidor recusa se a sessão for de outro usuário). Falha de rede, corte
 * (`signal`) ou resposta fora do formato: rejeita (createRollSender trata como sem resposta).
 */
export async function postMarks(
  slug: string,
  sessionId: string,
  userId: string,
  entries: readonly SentMark[],
  signal: AbortSignal,
): Promise<RecordAttendanceResult> {
  const response = await fetch(marksPath(slug, sessionId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, entries }),
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  return parseMarksResponse(await response.json());
}

/** Quanto tempo a busca de avulso espera a resposta antes de ser cortada. */
export const SEARCH_TIMEOUT_MS = 10_000;

/**
 * Busca quem pode entrar como avulso, pelo caminho próprio (drop-ins/route.ts): com o Wi-Fi sem internet,
 * ela é cortada em SEARCH_TIMEOUT_MS e não segura "Fechar chamada". `controller`: quem chama também pode
 * cortá-la. Falha de rede, corte ou resposta fora do formato: rejeita.
 */
export async function searchDropIns(
  slug: string,
  sessionId: string,
  query: string,
  controller: AbortController,
): Promise<CandidateSearchResult<DropInCandidate>> {
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    const response = await fetch(`${rollPath(slug, sessionId)}/drop-ins`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
      credentials: "same-origin",
      cache: "no-store",
      // Sem sessão, a resposta manda para o login.
      redirect: "manual",
      signal: controller.signal,
    });
    if (response.type === "opaqueredirect") {
      return { ok: false, error: translateDbError({ message: "not_authenticated" }) };
    }
    const body = (await response.json()) as CandidateSearchResult<DropInCandidate> | null;
    if (body?.ok === true && Array.isArray(body.students)) return body;
    if (body?.ok === false && typeof body.error === "string") return body;
    throw new Error("Resposta inválida.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fecha a chamada pelo caminho próprio (close/route.ts), cortado em ROLL_SEND_TIMEOUT_MS: com o Wi-Fi sem
 * internet, a tela volta a andar e diz que não houve resposta. `userId`: quem abriu a chamada, como em
 * postMarks. "signed_out": sem sessão, a resposta manda para o login. Falha de rede, corte ou resposta fora do
 * formato: rejeita (settleFormAction).
 */
export async function closeRoll(
  slug: string,
  sessionId: string,
  userId: string,
): Promise<ActionState<{ absences: number }> | "signed_out"> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ROLL_SEND_TIMEOUT_MS);
  try {
    const response = await fetch(`${rollPath(slug, sessionId)}/close`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
      credentials: "same-origin",
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    });
    if (response.type === "opaqueredirect") return "signed_out";
    // A conta não vê mais a academia ou a chamada.
    if (response.status === 404) {
      return { status: "error", message: translateDbError({ message: "forbidden" }) };
    }
    const body = (await response.json()) as ActionState<{ absences: number }> | null;
    if (typeof body?.message !== "string" || !["success", "error"].includes(body.status)) {
      throw new Error("Resposta inválida.");
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}
