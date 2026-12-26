import { escapeHtml } from "@/lib/html";
import { connectionFailure, retryAfterSeconds, type SendResult } from "@/lib/push/send";

// O e-mail de reserva. O provedor fica atrás desta interface: em uso, o Resend; nos testes, um de mentira.

export type NoticeEmail = {
  /** A mesma em toda tentativa: por 24 horas, o Resend não manda de novo o que tem a mesma chave. */
  id: string;
  to: string;
  academyName: string;
  body: string;
  /** Endereço completo. */
  url: string;
  unsubscribeUrl: string;
};
export type EmailProvider = { send(email: NoticeEmail): Promise<SendResult> };

/** O nome no remetente e no assunto: sem quebra de linha nem os sinais que mudariam o cabeçalho. */
export const headerText = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}"<>\\,;:@()[\]]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * O dono escreve o nome da academia. Com cara de endereço, os programas de e-mail o transformariam num link, assinado pelo
 * domínio da BeltFlow: nenhum pedaço dele vai no e-mail.
 */
export const looksLikeAddress = (text: string) =>
  /@|:\/\/|\bwww\b|[\p{L}\p{N}-]\.\p{L}{2,}/iu.test(text.normalize("NFKC"));

export function renderEmail(email: NoticeEmail) {
  const hidden = looksLikeAddress(email.academyName);
  const from = hidden ? "Sua academia" : headerText(email.academyName) || "Sua academia";
  const why = `Você recebe este e-mail porque tem acesso ao portal ${hidden ? "da sua academia" : `de ${email.academyName}`}.`;
  const name = escapeHtml(hidden ? from : email.academyName);
  return {
    from,
    subject: `${from}: ${email.body}`,
    text: `${email.body}\n\nVer no portal: ${email.url}\n\n${why}\nParar de receber: ${email.unsubscribeUrl}\n`,
    html: `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#ffffff;color:#1a2230;font:16px/1.5 Arial,sans-serif">
<div style="max-width:480px;margin:0 auto">
<p style="margin:0 0 8px;font-weight:bold">${name}</p>
<p style="margin:0 0 24px;font-size:20px">${escapeHtml(email.body)}</p>
<p style="margin:0 0 32px"><a href="${escapeHtml(email.url)}" style="display:inline-block;padding:12px 24px;border-radius:24px;background:#1b3a6b;color:#ffffff;text-decoration:none;font-weight:bold">Ver no portal</a></p>
<p style="margin:0;color:#4b5563;font-size:13px">${escapeHtml(why)}<br><a href="${escapeHtml(email.unsubscribeUrl)}" style="color:#4b5563">Parar de receber</a></p>
</div></body></html>`,
  };
}

type Env = Record<string, string | undefined>;
type Options = { fetch?: typeof fetch; timeoutMs?: number };
/** Um e-mail pronto. `key`: a chave que impede repetir. `from`: o nome no remetente, já limpo. */
export type Mail = {
  key: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
};

/** O Resend por HTTP. Sem a chave ou o remetente, null: os e-mails ficam desligados. */
export function resendSender(
  env: Env = process.env,
  { fetch: send = fetch, timeoutMs = 6000 }: Options = {},
): ((mail: Mail) => Promise<SendResult>) | null {
  const key = env.RESEND_API_KEY?.trim();
  const from = env.NOTICE_EMAIL_FROM?.trim();
  if (!key || !from || !/^[^\s@<>"]+@[^\s@<>"]+$/.test(from)) return null;
  return async ({ key: dedupeKey, from: name, to, ...content }) => {
    let response: Response;
    try {
      response = await send("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": dedupeKey,
        },
        body: JSON.stringify({ from: `${name} <${from}>`, to: [to], ...content }),
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      return connectionFailure(error);
    }
    await response.body?.cancel().catch(() => undefined);
    const { status } = response;
    if (response.ok) return { outcome: "sent", status, retryAfter: null };
    if (status === 429 || status >= 500)
      return { outcome: "retry", status, retryAfter: retryAfterSeconds(response.headers) };
    // A chave ou o domínio foram recusados: nenhum e-mail sairia. Só o log diz: o aviso à equipe usa a mesma chave.
    if (status === 401 || status === 403) {
      console.error(`e-mail: Resend refused the key or the domain, status ${status}`);
      return { outcome: "blocked", status, retryAfter: null };
    }
    // A chave já foi usada, com outro texto: a primeira tentativa pode ter saído.
    if (status === 409) return { outcome: "unknown", status, retryAfter: null };
    return { outcome: "failed", status, retryAfter: null };
  };
}

/** O e-mail de reserva dos avisos, com o "parar de receber". */
export function resendProvider(
  env: Env = process.env,
  options: Options = {},
): EmailProvider | null {
  const send = resendSender(env, options);
  if (!send) return null;
  return {
    send: (email) =>
      send({
        key: email.id,
        to: email.to,
        ...renderEmail(email),
        headers: {
          "List-Unsubscribe": `<${email.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
  };
}

/** Quantos por dia, os avisos e os de cobrança somados: 40, para sobrar dos 100 gratuitos do Resend para o cadastro e a senha. */
export function emailDailyLimit(env: Record<string, string | undefined> = process.env): number {
  const raw = env.NOTICE_EMAIL_DAILY_LIMIT?.trim() ?? "";
  return /^\d{1,5}$/.test(raw) ? Number(raw) : 40;
}
