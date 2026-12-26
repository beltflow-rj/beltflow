import type { NextRequest } from "next/server";

import { noticeGateway } from "@/lib/notices/gateway";
import { linkSecret, readUnsubscribeToken } from "@/lib/notices/unsubscribe";

// "Parar de receber" os e-mails, sem login (RFC 8058). O GET só mostra o botão: antivírus e prévias de e-mail abrem os links
// sozinhos, e desligariam por engano. O POST desliga, e é também o que o botão do próprio programa de e-mail manda. Repetir não
// é erro. Não lê nem grava cookie, e não redireciona.

export const runtime = "nodejs";

const page = (title: string, content: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${title}</title><style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#fff;color:#1a2230;font:1rem/1.5 system-ui,sans-serif}
main{max-width:22rem;padding:2rem 1.5rem;text-align:center}h1{margin:0 0 .5rem;font-size:1.75rem;line-height:1.15}p{margin:0 0 1.5rem}
button{min-height:3rem;padding:0 1.5rem;border:0;border-radius:999px;background:#1b3a6b;color:#fff;font:inherit;font-weight:700;cursor:pointer}a{color:inherit;font-weight:700}
@media(prefers-color-scheme:dark){body{background:#17181b;color:#f3f4f6}button{background:#8fb3ee;color:#101828}}
</style></head><body><main><h1>${title}</h1>${content}</main></body></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        // O endereço leva o token: não segue para lugar nenhum.
        "Referrer-Policy": "no-referrer",
      },
    },
  );

const invalid = () =>
  page("Link inválido", "<p>Abra de novo o link do e-mail, sem mudar nada nele.</p>", 400);
const failed = () =>
  page("Não deu certo", "<p>Nada mudou. Tente de novo em alguns minutos.</p>", 503);

function read(request: NextRequest) {
  const secret = linkSecret();
  return secret ? readUnsubscribeToken(request.nextUrl.searchParams.get("t"), secret) : null;
}

export function GET(request: NextRequest) {
  if (!read(request)) return invalid();
  // Sem `action`: o formulário volta para este mesmo endereço, com o token.
  return page(
    "Parar de receber e-mails?",
    '<p>Os lembretes de mensalidade e de dia sem aula deixam de chegar por e-mail.</p><form method="post"><button>Parar de receber</button></form>',
  );
}

export async function POST(request: NextRequest) {
  const who = read(request);
  if (!who) return invalid();
  const gateway = noticeGateway();
  if (!gateway || !(await gateway.stopEmails(who.academyId, who.userId))) {
    console.error("notices: unsubscribe unavailable");
    return failed();
  }
  return page(
    "Pronto",
    '<p>Você não vai mais receber estes e-mails.</p><p>Mudou de ideia? Religue em <a href="/account#avisos">Minha conta, Avisos</a>.</p>',
  );
}
