import { type NextRequest, NextResponse } from "next/server";

import { attendanceTabClockAction } from "@/features/attendance/actions";
import { recordAttendance } from "@/features/attendance/record-attendance";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { requireAcademy } from "@/lib/data/academies";
import { getSessionRoll } from "@/lib/data/attendance";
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
/** Maior corpo aceito, em bytes (300 marcações ocupam cerca de 60 KB). */
export const MARKS_BODY_MAX_BYTES = 128 * 1024;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  if (!fromThisSite(request)) return reply({ ok: false, error: "Pedido recusado." }, 403);
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return reply({ ok: false, error: "Pedido inválido." }, 415);
  }
  // Teto do corpo (SEC-AO-02): 300 marcações cabem em cerca de 60 KB. Confere o Content-Length
  // declarado e, como ele pode faltar ou mentir, também o texto lido, antes de interpretar.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MARKS_BODY_MAX_BYTES) {
    return reply({ ok: false, error: "Pedido grande demais." }, 413);
  }
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MARKS_BODY_MAX_BYTES)
      return reply({ ok: false, error: "Pedido grande demais." }, 413);
    body = JSON.parse(text);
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

/**
 * O que o banco tem da chamada agora, para a tela aberta mostrar o que outro aparelho mudou
 * (roll-refresh.ts). As mesmas regras da página: a academia vem do slug (requireAcademy) e o papel
 * decide se vê as presenças (getSessionRoll devolve null, e a resposta é 404).
 *
 * `?tab=<id da aba>`: devolve também o relógio dessa aba (`clock`), com que a chamada separa a própria
 * marcação que chegou sem resposta da igual que outra pessoa fez. É lido antes das listas: assim, a
 * marcação que ele traz já estava no banco quando elas foram lidas.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  const headers = { "Cache-Control": "no-store" };
  if (!fromThisSite(request)) return NextResponse.json(null, { status: 403, headers });
  const { academySlug, sessionId } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const tab = request.nextUrl.searchParams.get("tab");
  const read = tab ? await attendanceTabClockAction(academySlug, sessionId, tab) : null;
  const roll = await getSessionRoll(academy.id, sessionId, { role: membership.role });
  if (!roll) return NextResponse.json(null, { status: 404, headers });
  const { main, onLeave, dropIns, others } = roll;
  return NextResponse.json(
    {
      userId: user.id,
      renderedAt: roll.renderedAt,
      status: roll.session.status,
      changedAt: roll.session.changedAt,
      groups: { main, onLeave, dropIns, others },
      ...(read?.ok ? { clock: read.clock } : {}),
    },
    { headers },
  );
}

function reply(result: RecordAttendanceResult, status = 200) {
  return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
}
