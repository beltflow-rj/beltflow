import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/session";
import { pushDeviceSchema, renewPushDevice } from "@/lib/data/notices";
import { fromThisSite } from "@/lib/http/same-origin";

// O navegador trocou o endereço dos avisos deste aparelho (pushsubscriptionchange em public/sw.js). É uma rota, e não uma
// Server Action, porque quem chama é o script do aplicativo, sem página aberta. Só troca o que já estava ligado para a
// conta conectada (renewPushDevice): nunca liga nada novo. Responde sem dado nenhum.

const body = z.object({ old: z.string().max(1000), device: pushDeviceSchema });

const answer = (status: number) =>
  new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  if (!fromThisSite(request)) return answer(403);
  if (!(await getCurrentUser())) return answer(401);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer(400);
  try {
    await renewPushDevice(parsed.data.old, parsed.data.device);
    return answer(204);
  } catch {
    console.error("notices: device renewal failed");
    return answer(503);
  }
}
