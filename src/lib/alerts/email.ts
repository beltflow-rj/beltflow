import { escapeHtml } from "@/lib/html";

// Sprint 21a — os e-mails à equipe BeltFlow: erro do servidor e mensagem nova no "Fale com a BeltFlow".
// Não passa pelo banco: o aviso de erro precisa sair justamente quando ele está fora do ar. Quem segura a repetição é a
// chave de repetição do Resend (24 horas): a mesma chave com o mesmo texto não sai de novo, e com outro texto é recusada (409).
// O que entra e o que nunca entra está em formatRequestError (src/lib/http/request-error-log.ts).

export type TeamEmail = { subject: string; lines: string[]; url?: string };
export type TeamEmailOutcome = "off" | "accepted" | "taken" | "busy" | "failed";
type Env = Record<string, string | undefined>;
type Options = { env?: Env; fetch?: typeof fetch; timeoutMs?: number };

const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+$/;

/** Manda um e-mail à equipe. Nunca lança. "taken": a chave já saiu com outro texto. "busy": está saindo agora, com o mesmo ou com outro. */
export async function sendTeamEmail(
  key: string,
  email: TeamEmail,
  { env = process.env, fetch: send = fetch, timeoutMs = 3000 }: Options = {},
): Promise<TeamEmailOutcome> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.NOTICE_EMAIL_FROM?.trim();
  const to = env.ALERT_EMAIL_TO?.trim();
  if (!apiKey || !from || !to || !ADDRESS.test(from) || !ADDRESS.test(to)) return "off";
  const { subject, lines, url } = email;
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        from: `BeltFlow <${from}>`,
        to: [to],
        subject,
        text: `${[...lines, ...(url ? [url] : [])].join("\n")}\n`,
        html: `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#ffffff;color:#1a2230;font:16px/1.5 Arial,sans-serif">${lines
          .map((line) => `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`)
          .join(
            "",
          )}${url ? `<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>` : ""}</body></html>`,
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 409) {
      const body: unknown = await response.json().catch(() => null);
      const name = body !== null && typeof body === "object" && "name" in body ? body.name : null;
      return name === "concurrent_idempotent_requests" ? "busy" : "taken";
    }
    await response.body?.cancel().catch(() => undefined);
    if (response.ok) return "accepted";
    console.error(`team email: refused, status ${response.status}`);
  } catch {
    console.error("team email: no answer");
  }
  return "failed";
}
