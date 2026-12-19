import { type NextRequest, NextResponse } from "next/server";

import { recordAttendance } from "@/features/attendance/record-attendance";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { fromThisSite } from "@/lib/http/same-origin";

/**
 * Caminho próprio das marcações da chamada (POST JSON `{ userId, entries }`; entries com
 * `studentId`, `status`, `tabId` e `seq`). Faz o mesmo que recordAttendanceAction (o núcleo é
 * recordAttendance), mas fora da fila de Server Actions do Next, que manda uma ação por vez: com
 * uma gravação presa (conexão que caiu em silêncio), as marcações seguintes ficariam paradas atrás
 * dela no navegador. Aqui cada envio sai na hora, e a ordem fica com o banco (o seq da aba).
 * A academia vem do slug da URL (requireAcademy) e a aula é conferida contra ela; nada no corpo
 * autoriza nada. Pedido de outro site (sem a conferência de origem das Server Actions) é recusado.
 * A resposta é sempre JSON e nunca vai para cache.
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ ok: false, error: "Pedido inválido." }, 400);
  }
  // Só as chaves do próprio objeto JSON (um array traria Array.prototype.entries, por exemplo).
  const fields: Record<string, unknown> =
    body !== null && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const own = (key: string) => (Object.hasOwn(fields, key) ? fields[key] : undefined);
  const { academySlug, sessionId } = await params;
  return reply(await recordAttendance(academySlug, sessionId, own("entries"), own("userId")));
}

function reply(result: RecordAttendanceResult, status = 200) {
  return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
