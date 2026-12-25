import { type NextRequest, NextResponse } from "next/server";

import { closeSessionAction } from "@/features/attendance/actions";
import { type ActionState, initialActionState } from "@/lib/forms";
import { fromThisSite } from "@/lib/http/same-origin";

/**
 * "Fechar chamada" (POST JSON, sem campos), num caminho próprio como o das marcações (marks/route.ts), e pelo
 * mesmo motivo: a Server Action não tem corte. Com o Wi-Fi sem internet, a tela ficava em "Fechando…", com a
 * lista parada, e a tentativa seguinte esperava atrás da presa. A academia vem da URL, e as regras são as da
 * ação (papel, aula da academia, prazo do professor). Repetir é seguro: fechar de novo não muda nada.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  if (!fromThisSite(request)) return reply({ status: "error", message: "Pedido recusado." }, 403);
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return reply({ status: "error", message: "Pedido inválido." }, 415);
  }
  const { academySlug, sessionId } = await params;
  return reply(await closeSessionAction(academySlug, sessionId, initialActionState));
}

function reply(result: ActionState<{ absences: number }>, status = 200) {
  return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
