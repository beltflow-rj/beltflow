import { type NextRequest, NextResponse } from "next/server";

import { searchDropInCandidatesAction } from "@/features/attendance/actions";
import type { CandidateSearchResult, DropInCandidate } from "@/lib/classes/results";
import { fromThisSite } from "@/lib/http/same-origin";

/** Maior corpo aceito: o nome procurado tem até 80 letras (SEARCH_QUERY_MAX). */
export const SEARCH_BODY_MAX = 1024;

/**
 * A busca de "Incluir avulso" (POST JSON `{ query }`), num caminho próprio como o das marcações
 * (marks/route.ts), e pelo mesmo motivo: na fila de Server Actions do Next, a busca sem resposta não tem
 * corte e segura o que vem depois, como "Fechar chamada". A academia vem da URL, e as regras são as da
 * ação (papel, aula da academia, texto da busca). É POST, e não GET, porque o nome procurado é o de um
 * aluno: no endereço, ele ficaria nos registros do servidor.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  if (!fromThisSite(request)) return reply({ ok: false, error: "Pedido recusado." }, 403);
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return reply({ ok: false, error: "Pedido inválido." }, 415);
  }
  // Como nas marcações: o tamanho declarado e, porque ele pode faltar ou mentir, também o texto lido.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > SEARCH_BODY_MAX) {
    return reply({ ok: false, error: "Pedido grande demais." }, 413);
  }
  let query: unknown;
  try {
    const text = await request.text();
    if (text.length > SEARCH_BODY_MAX) {
      return reply({ ok: false, error: "Pedido grande demais." }, 413);
    }
    query = (JSON.parse(text) as { query?: unknown } | null)?.query;
  } catch {
    return reply({ ok: false, error: "Pedido inválido." }, 400);
  }
  const { academySlug, sessionId } = await params;
  // O tipo de `query` é conferido na ação (Zod).
  return reply(await searchDropInCandidatesAction(academySlug, sessionId, query as string));
}

function reply(result: CandidateSearchResult<DropInCandidate>, status = 200) {
  return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
