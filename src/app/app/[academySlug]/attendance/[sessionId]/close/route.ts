import { type NextRequest, NextResponse } from "next/server";

import { closeSession } from "@/features/attendance/roll-requests";
import type { ActionState } from "@/lib/forms";
import { ownField, readJsonBody } from "@/lib/http/json-body";

/** Maior corpo aceito, em letras: só leva o id de quem abriu a chamada. */
export const CLOSE_BODY_MAX = 256;

/**
 * "Fechar chamada" (POST JSON `{ userId }`), num caminho próprio como o das marcações (marks/route.ts), e pelo
 * mesmo motivo: a Server Action não tem corte. Com o Wi-Fi sem internet, a tela ficava em "Fechando…", com a
 * lista parada, e a tentativa seguinte esperava atrás da presa. A academia vem da URL, e as regras são as das
 * ações (papel, aula da academia, prazo do professor). `userId` é quem abriu a chamada, e só serve para recusar:
 * com a sessão de outra conta, as faltas ficariam em nome dela. Repetir é seguro: fechar de novo não muda nada.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  const read = await readJsonBody(request, CLOSE_BODY_MAX);
  if ("refusal" in read) return reply({ status: "error", message: read.refusal }, read.status);
  const { academySlug, sessionId } = await params;
  return reply(await closeSession(academySlug, sessionId, ownField(read.body, "userId")));
}

function reply(result: ActionState<{ absences: number }>, status = 200) {
  return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
