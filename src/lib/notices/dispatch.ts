import { noticePath, noticeText } from "@/lib/notices/domain";
import type { EmailProvider } from "@/lib/notices/email";
import type { NoticeDelivery, NoticeGateway, NoticeReport } from "@/lib/notices/gateway";
import { sendPush, type SendResult } from "@/lib/push/send";
import { pushTopic, type Vapid } from "@/lib/push/vapid";

// Uma rodada do envio: pega um lote pequeno, manda, conta ao banco o que houve e pega outro, até acabar ou até o tempo. O
// banco já decidiu quem recebe; aqui só se escreve o texto e se manda.

const BATCH = 20;
const PARALLEL = 8;
/**
 * A rota tem 60 s. Não começa outro lote depois de 30 s, nem outro envio depois de 45: cada um leva até 6. O que já estava
 * reservado e não começou volta ao banco como não enviado.
 */
export const DISPATCH_BUDGET_MS = 30_000;
const LAST_START_MS = 45_000;

export type DispatchOptions = {
  gateway: NoticeGateway;
  /** Sem chave VAPID, null: só e-mail. */
  vapid: Vapid | null;
  email: {
    provider: EmailProvider;
    dailyLimit: number;
    unsubscribeUrl: (d: NoticeDelivery) => string;
  } | null;
  siteUrl: (path: string) => string;
  fetch?: typeof fetch;
  budgetMs?: number;
  /** Quando a rota começou, se algo já rodou antes (os e-mails de cobrança): o tempo é um só. */
  startedAt?: number;
  now?: () => number;
};
/** Só números: vai para a resposta da rota e para o log. */
export type DispatchSummary = Record<
  "sent" | "unknown" | "retry" | "failed" | "unreported" | "unsent",
  number
> & {
  finished: boolean;
};

/** Vários aparelhos, um resultado. Aceito em um, não repete nem para os outros: melhor faltar num que chegar duas vezes. */
export function combineResults(
  results: SendResult[],
): Pick<NoticeReport, "outcome" | "retryAfter"> {
  const has = (outcome: SendResult["outcome"]) => results.some((r) => r.outcome === outcome);
  if (has("sent")) return { outcome: "sent", retryAfter: null };
  // Chave ou domínio do e-mail recusados: volta como se não tivesse sido pego.
  if (has("blocked")) return { outcome: "unsent", retryAfter: null };
  if (has("unknown")) return { outcome: "unknown", retryAfter: null };
  if (has("retry"))
    return {
      outcome: "retry",
      retryAfter: Math.max(0, ...results.map((r) => r.retryAfter ?? 0)) || null,
    };
  // Nenhum aparelho existe mais: a próxima rodada refaz a conta, e pode ir por e-mail.
  if (results.every((r) => r.outcome === "gone")) return { outcome: "retry", retryAfter: null };
  return { outcome: "failed", retryAfter: null };
}

async function deliver(d: NoticeDelivery, options: DispatchOptions): Promise<NoticeReport> {
  const { body, action } = noticeText({
    kind: d.kind,
    total: d.total,
    onDate: d.on_date,
    untilDate: d.until_date,
    today: d.today,
  });
  const path = noticePath(d.kind, d.academy_slug, d.student_id);
  if (d.channel === "email") {
    if (!options.email || !d.email)
      return { id: d.id, outcome: "failed", gone: [], retryAfter: null };
    const result = await options.email.provider.send({
      id: d.dedupe_key,
      to: d.email,
      academyName: d.academy_name,
      body,
      url: options.siteUrl(path),
      unsubscribeUrl: options.email.unsubscribeUrl(d),
    });
    return { id: d.id, gone: [], ...combineResults([result]) };
  }
  const { vapid } = options;
  if (!vapid) return { id: d.id, outcome: "failed", gone: [], retryAfter: null };
  const tag = [d.academy_slug, d.kind, ...(d.student_id ? [d.student_id] : [])].join(":");
  const message = {
    payload: JSON.stringify({ title: d.academy_name, body: `${body} ${action}`, url: path, tag }),
    ttl: d.ttl,
    topic: pushTopic(vapid, [d.user_id, tag, d.today].join(" ")),
  };
  const results = await Promise.all(
    d.devices.map((device) => sendPush(device, message, vapid, { fetch: options.fetch })),
  );
  const gone = d.devices
    .filter((_, i) => results[i]?.outcome === "gone")
    .map((device) => device.id);
  return { id: d.id, gone, ...combineResults(results) };
}

export async function dispatchNotices(options: DispatchOptions): Promise<DispatchSummary> {
  const now = options.now ?? Date.now;
  const started = options.startedAt ?? now();
  const since = new Date(started).toISOString();
  const summary: DispatchSummary = {
    sent: 0,
    unknown: 0,
    retry: 0,
    failed: 0,
    unreported: 0,
    unsent: 0,
    finished: false,
  };
  let emailLimit = options.email?.dailyLimit ?? 0;
  while (now() - started < (options.budgetMs ?? DISPATCH_BUDGET_MS)) {
    const { done, deliveries } = await options.gateway.claim({
      since,
      push: options.vapid !== null,
      emailLimit,
      limit: BATCH,
    });
    if (done) {
      summary.finished = true;
      break;
    }
    const send = async (d: NoticeDelivery, skip = false) => {
      const report: NoticeReport =
        skip || now() - started >= LAST_START_MS
          ? { id: d.id, outcome: "unsent", gone: [], retryAfter: null }
          : await deliver(d, options);
      // Sem conseguir contar ao banco, ele mesmo dá o envio como sem resposta em 10 minutos.
      const saved = await options.gateway.report(report).catch(() => false);
      summary[saved ? report.outcome : "unreported"] += 1;
      return report;
    };
    const pushes = deliveries.filter((d) => d.channel === "push");
    const next = async () => {
      for (let d = pushes.shift(); d; d = pushes.shift()) await send(d);
    };
    // Os e-mails, um de cada vez: o Resend aceita 10 pedidos por segundo.
    const mails = async () => {
      for (const d of deliveries) {
        if (d.channel !== "email") continue;
        const { outcome } = await send(d, emailLimit === 0);
        // Provedor recusando ou mudo: nenhum outro e-mail nesta rodada, nem os que já estavam reservados.
        if (outcome === "retry" || outcome === "unknown" || outcome === "unsent") emailLimit = 0;
      }
    };
    await Promise.all([mails(), ...Array.from({ length: PARALLEL }, next)]);
  }
  return summary;
}
