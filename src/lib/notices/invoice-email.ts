import {
  academySubscriptionPath,
  daysBetween,
  formatBillingDate,
  formatBRL,
  formatPeriod,
} from "@/lib/billing/domain";
import type { reportFailure } from "@/lib/alerts/hook";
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
  const [first] = email.invoices;
  if (!first) throw new Error("invoice e-mail without invoice");
  const many = email.invoices.length > 1;
  const month = formatPeriod(first.period);
  const total = formatBRL(email.invoices.reduce((sum, i) => sum + i.balance_cents, 0));
  // O dono escreve o nome da academia: com cara de endereço, viraria um link assinado pela BeltFlow.
  const academy = looksLikeAddress(email.academy_name) ? "" : headerText(email.academy_name);
  const start = (text: string) =>
    academy ? `${academy}: ${text}` : text.replace(/^./, (c) => c.toUpperCase());
  const days = daysBetween(email.today, first.due_on);
  const when = days <= 0 ? "vence hoje" : days === 1 ? "vence amanhã" : `vence em ${days} dias`;
  const [title, body] = {
    new_invoice: [`Fatura de ${month}: ${total}`, `a fatura de ${month} já está no BeltFlow.`],
    due_soon: [`A fatura de ${month} ${when}`, `a fatura de ${month} ${when}.`],
    overdue: many
      ? [
          `${email.invoices.length} faturas atrasadas: ${total}`,
          `${email.invoices.length} faturas estão atrasadas.`,
        ]
      : [`A fatura de ${month} está atrasada`, `a fatura de ${month} está atrasada.`],
  }[email.kind] as [string, string];
  const paid = email.invoices.some((i) => i.paid_cents > 0);
  // [o que é, quanto]: as linhas da fatura; com várias atrasadas, uma linha por mês.
  const lines: [string, string][] = many
    ? email.invoices.map((i) => [
        `${formatPeriod(i.period).replace(/^./, (c) => c.toUpperCase())}, venceu em ${formatBillingDate(i.due_on)}`,
        formatBRL(i.balance_cents),
      ])
    : [
        ["Mensalidade", formatBRL(first.monthly_cents)],
        ...first.extras.map((x): [string, string] => [
          `${x.description} (uma vez só)`,
          formatBRL(x.amount_cents),
        ]),
        ...(first.paid_cents > 0
          ? ([["Já pago", formatBRL(first.paid_cents)]] as [string, string][])
          : []),
      ];
  lines.push(["Falta pagar", total]);
  if (!many) lines.push(["Vencimento", formatBillingDate(first.due_on)]);
  const notes = [
    // Encerrar dentro do teste cancela a fatura sem pagamento (cancel_academy_subscription): a promessa vale no banco.
    ...(email.trial_ends_on && !paid
      ? [
          `O seu teste vai até ${formatBillingDate(email.trial_ends_on).slice(0, 5)}. Se não quiser continuar, avise até lá, e nada é cobrado.`,
        ]
      : []),
    ...(email.kind === "new_invoice"
      ? []
      : ["Já pagou? Pode desconsiderar: a equipe BeltFlow registra o pagamento quando ele chega."]),
  ];
  const why = `Você recebe este e-mail porque é o dono ${academy ? `da conta de ${academy}` : "da conta da academia"} no BeltFlow. É um aviso de cobrança da assinatura.`;
  const button = many ? "Ver as faturas e como pagar" : "Ver a fatura e como pagar";
  const url = siteUrl(academySubscriptionPath(email.academy_slug));
  const headline = start(body);
  return {
    key: email.dedupe_key,
    from: "BeltFlow",
    to: email.email,
    subject: `BeltFlow: ${title}`,
    text: `${[headline, lines.map(([what, value]) => `${what}: ${value}`).join("\n"), ...notes, `${button}: ${url}`, why].join("\n\n")}\n`,
    html: `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#ffffff;color:#1a2230;font:16px/1.5 Arial,sans-serif">
<div style="max-width:480px;margin:0 auto">
<p style="margin:0 0 8px;font-weight:bold">BeltFlow</p>
<p style="margin:0 0 16px;font-size:20px">${escapeHtml(headline)}</p>
<table role="presentation" style="width:100%;margin:0 0 24px;border-collapse:collapse">${lines
      .map(
        ([what, value]) =>
          `<tr><td style="padding:6px 12px 6px 0;border-bottom:1px solid #e5e7eb">${escapeHtml(what)}</td><td style="padding:6px 0;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;font-weight:bold">${escapeHtml(value)}</td></tr>`,
      )
      .join("")}</table>
${notes.map((note) => `<p style="margin:0 0 16px">${escapeHtml(note)}</p>\n`).join("")}<p style="margin:8px 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;border-radius:24px;background:#1b3a6b;color:#ffffff;text-decoration:none;font-weight:bold">${button}</a></p>
<p style="margin:0;color:#4b5563;font-size:13px">${escapeHtml(why)}</p>
</div></body></html>`,
  };
}

/** Só números: vai para a resposta da rota e para o log. */
export type InvoiceEmailSummary = Record<
  "sent" | "unknown" | "retry" | "failed" | "unsent" | "unreported",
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
  const summary: InvoiceEmailSummary = {
    sent: 0,
    unknown: 0,
    retry: 0,
    failed: 0,
    unsent: 0,
    unreported: 0,
  };
  if (options.dailyLimit <= 0) return summary;
  for (let i = 0; i < MAX_PER_ROUND && now() - started < LAST_START_MS; i += 1) {
    const email = await options.gateway.claimInvoiceEmail(options.dailyLimit);
    if (!email) break;
    const result = await options.send(renderInvoiceEmail(email, options.siteUrl));
    // "gone" é resposta de aparelho; no e-mail, não existe.
    const outcome =
      result.outcome === "gone"
        ? "failed"
        : // Chave ou domínio recusados: volta sem gastar tentativa nem o limite do dia.
          result.outcome === "blocked"
          ? "unsent"
          : result.outcome;
    // Sem conseguir contar ao banco, ele mesmo dá o envio como sem resposta em 10 minutos.
    const saved = await options.gateway
      .reportInvoiceEmail(email.id, outcome, result.retryAfter)
      .catch(() => false);
    summary[saved ? outcome : "unreported"] += 1;
    // Provedor recusando ou mudo: nenhum outro nesta rodada.
    if (outcome === "retry" || outcome === "unknown" || outcome === "unsent") break;
  }
  return summary;
}

/**
 * A rotina das faturas falhou ou parou: conta à equipe pelo mesmo aviso dos erros do servidor (src/lib/alerts), que não repete.
 * `alarm` é o que o banco disse: "late" ou "failed <código>".
 */
export function reportInvoiceAlarm(alarm: string | null, report: typeof reportFailure): void {
  if (!alarm) return;
  const code = /^failed ([0-9A-Z]{5})$/.exec(alarm)?.[1];
  report({
    where: "geração automática das faturas",
    what: code
      ? `a última rodada falhou (código ${code})`
      : alarm === "late"
        ? "não roda há mais de 26 horas"
        : "a última rodada falhou",
  });
}
