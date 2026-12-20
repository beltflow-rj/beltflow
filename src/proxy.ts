import type { NextRequest } from "next/server";

import { PATHNAME_HEADER } from "@/lib/request-path";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // O caminho pedido, para o layout da academia responder 404 de verdade (antes do streaming)
  // nas páginas que o papel não vê. Sempre sobrescrito aqui: o valor do cliente nunca passa.
  request.headers.set(PATHNAME_HEADER, request.nextUrl.pathname);
  return updateSession(request);
}

export const config = {
  matcher: [
    // Ignora arquivos estáticos e de imagem.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
