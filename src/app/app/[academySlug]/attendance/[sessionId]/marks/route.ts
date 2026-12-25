import { type NextRequest, NextResponse } from "next/server";

import { recordAttendance } from "@/features/attendance/record-attendance";
import { readTabClock } from "@/features/attendance/roll-requests";
import { isOtherAccount } from "@/features/auth/other-account";
import { ROLL_USER_HEADER } from "@/lib/classes/paths";
import type { RecordAttendanceResult } from "@/lib/classes/results";
import { requireAcademy } from "@/lib/data/academies";
import { getSessionRoll } from "@/lib/data/attendance";
import { ownField, readJsonBody } from "@/lib/http/json-body";
import { fromThisSite } from "@/lib/http/same-origin";

/**
 * Caminho próprio das marcações da chamada (POST JSON `{ userId, entries }`; entries com
 * `studentId`, `status`, `tabId` e `seq`; quem grava é recordAttendance). Fica fora da fila de
 * Server Actions do Next, que manda uma ação por vez: com uma gravação presa (conexão que caiu em
 * silêncio), as marcações seguintes ficariam paradas atrás dela no navegador. Aqui cada envio sai
 * na hora, e a ordem fica com o banco (o seq da aba).
 * A academia vem do slug da URL (requireAcademy) e a aula é conferida contra ela; nada no corpo
 * autoriza nada. Pedido de outro site (sem a conferência de origem das Server Actions) é recusado.
 * A resposta é sempre JSON e nunca vai para cache.
 */
/** Maior corpo aceito, em bytes (SEC-AO-02): 300 marcações ocupam cerca de 60 KB. */
export const MARKS_BODY_MAX_BYTES = 128 * 1024;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  const read = await readJsonBody(request, MARKS_BODY_MAX_BYTES);
  if ("refusal" in read) return reply({ ok: false, error: read.refusal }, read.status);
  const own = (key: string) => ownField(read.body, key);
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
 *
 * Com a sessão de outra conta (ROLL_USER_HEADER diz quem abriu a tela), 409: ela pode nem ser desta academia, e o 404
 * diria a quem fez a chamada que o acesso dele acabou.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; sessionId: string }> },
) {
  const headers = { "Cache-Control": "no-store" };
  if (!fromThisSite(request)) return NextResponse.json(null, { status: 403, headers });
  const reader = request.headers.get(ROLL_USER_HEADER);
  if (reader && (await isOtherAccount(reader))) {
    return NextResponse.json(null, { status: 409, headers });
  }
  const { academySlug, sessionId } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const tab = request.nextUrl.searchParams.get("tab");
  const read = tab ? await readTabClock(academySlug, sessionId, tab) : null;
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
