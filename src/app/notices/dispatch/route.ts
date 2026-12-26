import { createHash, timingSafeEqual } from "node:crypto";

import { type NextRequest, NextResponse } from "next/server";

import { siteUrl } from "@/lib/env";
import { dispatchNotices } from "@/lib/notices/dispatch";
import { emailDailyLimit, resendProvider } from "@/lib/notices/email";
import { noticeGateway } from "@/lib/notices/gateway";
import { linkSecret, unsubscribeToken } from "@/lib/notices/unsubscribe";
import { loadVapid } from "@/lib/push/vapid";

// Sprint 20b — o disparo dos avisos. Quem chama é o pg_cron do Supabase, a cada 5 minutos
// (supabase/production/07_notices.sql), com o segredo no cabeçalho. Não recebe nenhum dado no pedido, e responde só com
// números. O log leva frases fixas: nunca pessoa, endereço nem texto.

export const runtime = "nodejs";
export const maxDuration = 60;

const answer = (body: object, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Os dois lados viram um resumo do mesmo tamanho: o tempo da comparação não diz nada do segredo. */
function sameSecret(sent: string, expected: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text, "utf8").digest();
  return timingSafeEqual(digest(sent), digest(expected));
}

export async function POST(request: NextRequest) {
  const secret = process.env.NOTICE_DISPATCH_SECRET?.trim() ?? "";
  const sent = request.headers.get("authorization") ?? "";
  if (secret.length < 32) {
    console.error("notices: no dispatch secret");
    return answer({ error: "unavailable" }, 503);
  }
  if (!sameSecret(sent, `Bearer ${secret}`)) return answer({ error: "unauthorized" }, 401);

  const vapid = loadVapid();
  const provider = resendProvider();
  const link = linkSecret();
  const email =
    provider && link
      ? {
          provider,
          dailyLimit: emailDailyLimit(),
          unsubscribeUrl: (d: { academy_id: string; user_id: string }) =>
            siteUrl(`/notices/unsubscribe?t=${unsubscribeToken(d.academy_id, d.user_id, link)}`),
        }
      : null;
  // Chave posta e recusada (o e-mail de exemplo do script, por exemplo): sem isto, ficaria desligado calado.
  if (!vapid && process.env.VAPID_PRIVATE_KEY?.trim())
    console.error("notices: VAPID keys set but not accepted");
  // Sem nenhuma das duas chaves, o recurso está desligado, e isso não é erro.
  if (!vapid && !email) return answer({ status: "off" }, 200);
  const gateway = noticeGateway();
  if (!gateway) {
    console.error("notices: no service key");
    return answer({ error: "unavailable" }, 503);
  }
  try {
    const summary = await dispatchNotices({ gateway, vapid, email, siteUrl });
    if (summary.failed > 0 || summary.unreported > 0)
      console.error(`notices: ${summary.failed} failed, ${summary.unreported} unreported`);
    return answer({ status: "ok", ...summary }, 200);
  } catch {
    console.error("notices: database unavailable");
    return answer({ error: "unavailable" }, 503);
  }
}
