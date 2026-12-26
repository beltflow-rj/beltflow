import {
  academySubscriptionPath,
  daysBetween,
  formatBillingDate,
  formatBRL,
  formatPeriod,
} from "@/lib/billing/domain";
import { escapeHtml } from "@/lib/html";
import { headerText, looksLikeAddress, type Mail } from "@/lib/notices/email";
import type { InvoiceEmail, InvoiceEmailGateway } from "@/lib/notices/gateway";
import type { SendResult } from "@/lib/push/send";

// Sprint 21c — os e-mails de cobrança da BeltFlow ao dono da academia: fatura nova, vence em 2 dias e atrasada. O banco escolhe
// quem recebe, na hora de mandar; aqui só se escreve e se manda. Leva a academia, o mês, o valor e o link da Assinatura; nunca
// dado de aluno. É cobrança do serviço, não propaganda: sem "parar de receber" (a equipe BeltFlow desliga por academia).

/** Cada um leva até 6 s, e a rota tem 60 s para isto e para os avisos: poucos por rodada, e nenhum começa depois de 8 s. */
const MAX_PER_ROUND = 5;
const LAST_START_MS = 8_000;

export function renderInvoiceEmail(email: InvoiceEmail, siteUrl: (path: string) => string): Mail {
  const month = formatPeriod(email.period);
  const amount = formatBRL(email.balance_cents);
  const due = formatBillingDate(email.due_on);
  // O dono escreve o nome da academia: com cara de endereço, viraria um link assinado pela BeltFlow.
  const academy = looksLikeAddress(email.academy_name) ? "" : headerText(email.academy_name);
  const invoice = academy ? `${academy}: a fatura de ${month}` : `A fatura de ${month}`;
  const days = daysBetween(email.today, email.due_on);
  const when = days <= 0 ? "vence hoje" : days === 1 ? "vence amanhã" : `vence em ${days} dias`;
  const [title, body] = {
    new_invoice: [`Fatura de ${month}: ${amount}`, `${invoice} já está no BeltFlow.`],
    due_soon: [`A fatura de ${month} ${when}`, `${invoice} ${when}.`],
    overdue: [`A fatura de ${month} está atrasada`, `${invoice} está atrasada.`],
  }[email.kind] as [string, string];
  const facts = [`Falta pagar: ${amount}`, `Vencimento: ${due}`];
  const paid =
    email.kind === "new_invoice"
      ? null
      : "Já pagou? Pode desconsiderar: a equipe BeltFlow registra o pagamento quando ele chega.";
  const why = `Você recebe este e-mail porque é o dono ${academy ? `da conta de ${academy}` : "da conta da academia"} no BeltFlow. É um aviso de cobrança da assinatura.`;
  const url = siteUrl(academySubscriptionPath(email.academy_slug));
  return {
    key: email.dedupe_key,
    from: "BeltFlow",
    to: email.email,
    subject: `BeltFlow: ${title}`,
    text: `${[body, facts.join("\n"), ...(paid ? [paid] : []), `Ver a fatura e como pagar: ${url}`, why].join("\n\n")}\n`,
    html: `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#ffffff;color:#1a2230;font:16px/1.5 Arial,sans-serif">
<div style="max-width:480px;margin:0 auto">
<p style="margin:0 0 8px;font-weight:bold">BeltFlow</p>
<p style="margin:0 0 16px;font-size:20px">${escapeHtml(body)}</p>
<p style="margin:0 0 24px">${facts.map((fact) => escapeHtml(fact).replace(/: (.*)$/, ": <strong>$1</strong>")).join("<br>")}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;border-radius:24px;background:#1b3a6b;color:#ffffff;text-decoration:none;font-weight:bold">Ver a fatura e como pagar</a></p>
${paid ? `<p style="margin:0 0 24px">${escapeHtml(paid)}</p>\n` : ""}<p style="margin:0;color:#4b5563;font-size:13px">${escapeHtml(why)}</p>
</div></body></html>`,
  };
}

/** Só números: vai para a resposta da rota e para o log. */
export type InvoiceEmailSummary = Record<
  "sent" | "unknown" | "retry" | "failed" | "unreported",
  number
>;

/** Um de cada vez: o banco confere de novo quem deve logo antes de cada envio. */
export async function dispatchInvoiceEmails(options: {
  gateway: InvoiceEmailGateway;
  send: (mail: Mail) => Promise<SendResult>;
  dailyLimit: number;
  siteUrl: (path: string) => string;
  now?: () => number;
}): Promise<InvoiceEmailSummary> {
  const now = options.now ?? Date.now;
  const started = now();
  const summary: InvoiceEmailSummary = { sent: 0, unknown: 0, retry: 0, failed: 0, unreported: 0 };
  if (options.dailyLimit <= 0) return summary;
  for (let i = 0; i < MAX_PER_ROUND && now() - started < LAST_START_MS; i += 1) {
    const email = await options.gateway.claimInvoiceEmail(options.dailyLimit);
    if (!email) break;
    const result = await options.send(renderInvoiceEmail(email, options.siteUrl));
    // "gone" é resposta de aparelho; no e-mail, não existe.
    const outcome = result.outcome === "gone" ? "failed" : result.outcome;
    // Sem conseguir contar ao banco, ele mesmo dá o envio como sem resposta em 10 minutos.
    const saved = await options.gateway
      .reportInvoiceEmail(email.id, outcome, result.retryAfter)
      .catch(() => false);
    summary[saved ? outcome : "unreported"] += 1;
    // Provedor recusando ou mudo: nenhum outro nesta rodada.
    if (outcome === "retry" || outcome === "unknown") break;
  }
  return summary;
}
