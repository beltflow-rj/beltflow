import { type NextRequest, NextResponse } from "next/server";

import { findDropInCandidates } from "@/features/attendance/roll-requests";
import type { CandidateSearchResult, DropInCandidate } from "@/lib/classes/results";
import { ownField, readJsonBody } from "@/lib/http/json-body";

/** Maior corpo aceito: o nome procurado tem até 80 letras (SEARCH_QUERY_MAX). */
export const SEARCH_BODY_MAX = 1024;

/**
 * A busca de "Incluir avulso" (POST JSON `{ query }`), num caminho próprio como o das marcações
 * (marks/route.ts), e pelo mesmo motivo: na fila de Server Actions do Next, a busca sem resposta não tem
 * corte e segura o que vem depois, como "Fechar chamada". A academia vem da URL, e as regras são as das
 * ações (papel, aula da academia, texto da busca). É POST, e não GET, porque o nome procurado é o de um
 * aluno: no endereço, ele ficaria nos registros do servidor.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  const read = await readJsonBody(request, SEARCH_BODY_MAX);
  if ("refusal" in read) return reply({ ok: false, error: read.refusal }, read.status);
  const { academySlug, sessionId } = await params;
  return reply(await findDropInCandidates(academySlug, sessionId, ownField(read.body, "query")));
}

function reply(result: CandidateSearchResult<DropInCandidate>, status = 200) {
  return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
