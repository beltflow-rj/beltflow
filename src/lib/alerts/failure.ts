import { createHash } from "node:crypto";

import { sendTeamEmail, type TeamEmail } from "@/lib/alerts/email";
import type { Failure } from "@/lib/alerts/hook";

// Sprint 21a — o aviso de erro por e-mail, com teto no app inteiro e sem banco. O dia tem duas metades, e cada metade, SLOTS
// vagas. A vaga sai do erro (o lugar e o tipo), e é a chave de repetição do Resend: em qualquer servidor, o mesmo erro cai na
// mesma vaga, e o segundo é recusado. Com o banco fora do ar todas as telas falham juntas; sem o teto acabariam os 100 e-mails
// gratuitos do dia, e com eles os de cadastro e de senha. O preço: dois erros diferentes podem cair na mesma vaga (1 em 10).
export const SLOTS = 10;
/** Depois de uma falha no envio, quanto o servidor espera para tentar outro. */
export const PAUSE_MS = 5 * 60_000;

const clock = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function failureEmail(failure: Failure, now: Date): TeamEmail {
  const t = Object.fromEntries(clock.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    subject: `Erro no BeltFlow: ${failure.where}`,
    lines: [
      `O sistema deu erro em ${t.day}/${t.month}, às ${t.hour}h${t.minute}.`,
      `Academia: ${failure.academy ?? "não identificada"}`,
      `Onde: ${failure.where}`,
      `O quê: ${failure.what}`,
      ...(failure.digest ? [`Código do erro: ${failure.digest}`] : []),
      "O mesmo erro só avisa de novo depois da meia-noite ou do meio-dia, e nem todo erro vira e-mail. A lista completa está no registro da Vercel: procure por [request-error], [db] e Seção indisponível.",
    ],
  };
}

export function failureKey({ where, what }: Failure, now: Date): string {
  const t = Object.fromEntries(clock.formatToParts(now).map((p) => [p.type, p.value]));
  const half = Number(t.hour) < 12 ? "am" : "pm";
  const slot = createHash("sha256").update(`${where}\n${what}`).digest().readUInt32BE(0) % SLOTS;
  return `failure/${t.year}-${t.month}-${t.day}-${half}/${slot}`;
}

type Deps = { now?: () => Date; send?: typeof sendTeamEmail };

/** Um por servidor: guarda as vagas já resolvidas, para não perguntar ao Resend a cada erro repetido. Nunca lança. */
export function createFailureAlerts({ now = () => new Date(), send = sendTeamEmail }: Deps = {}) {
  const done = new Set<string>();
  let pausedUntil = 0;
  return async function alertFailure(failure: Failure): Promise<void> {
    const at = now();
    const key = failureKey(failure, at);
    if (done.has(key) || at.getTime() < pausedUntil) return;
    if (done.size > 100) done.clear();
    done.add(key);
    const outcome = await send(key, failureEmail(failure, at));
    if (outcome === "accepted" || outcome === "taken" || outcome === "off") return;
    // Não saiu, ou outro servidor está mandando agora e pode falhar: um erro igual, mais tarde, tenta de novo.
    done.delete(key);
    if (outcome === "failed") pausedUntil = at.getTime() + PAUSE_MS;
  };
}

type RequestContext = { get?: () => { waitUntil?: (task: Promise<unknown>) => void } | undefined };

/**
 * O Next não espera o aviso de erro de tela, e a Vercel pode parar a função logo depois da resposta. O waitUntil do pedido (o
 * mesmo que o `after` do Next usa: next/dist/server/after/builtin-request-context.js) segura a função até o envio terminar.
 * Fora da Vercel não existe, e o servidor continua de pé sozinho.
 */
export function keepAlive(task: Promise<unknown>): void {
  const holder = globalThis as { [key: symbol]: RequestContext | undefined };
  try {
    holder[Symbol.for("@next/request-context")]?.get?.()?.waitUntil?.(task);
  } catch {
    // Sem o waitUntil, o envio segue do mesmo jeito, sem garantia.
  }
}
