import type { NextRequest } from "next/server";

import {
  buildCsp,
  createNonce,
  CSP_HEADER,
  cspHeaderName,
  isFileRoute,
  NONCE_HEADER,
} from "@/lib/http/csp";
import { PATHNAME_HEADER } from "@/lib/request-path";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // O caminho pedido, para o layout da academia responder 404 de verdade (antes do streaming)
  // nas páginas que o papel não vê, e para a página de origem do "Fale com a BeltFlow". Sempre
  // sobrescrito aqui: o valor do cliente nunca passa.
  request.headers.set(PATHNAME_HEADER, request.nextUrl.pathname);

  // Sprint 10a: CSP com nonce por requisição (src/lib/http/csp.ts). A política vai no cabeçalho da
  // requisição (o Next tira dele o nonce e o põe nos scripts) e no da resposta. Os valores que o
  // cliente mandar nesses cabeçalhos são sempre sobrescritos.
  const nonce = createNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  request.headers.set(NONCE_HEADER, nonce);
  request.headers.set(CSP_HEADER, csp);
  request.headers.delete("content-security-policy-report-only");

  const response = await updateSession(request);
  if (!isFileRoute(request.nextUrl.pathname))
    response.headers.set(cspHeaderName(process.env.CSP_MODE, process.env.VERCEL_ENV), csp);
  return response;
}

export const config = {
  matcher: [
    // Ignora arquivos estáticos e de imagem, e o script do aplicativo instalado (public/sw.js), que não lê sessão.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
