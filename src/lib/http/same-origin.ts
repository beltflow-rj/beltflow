import type { NextRequest } from "next/server";

/**
 * O pedido veio de uma página deste site. Um Route Handler não tem a conferência de origem das
 * Server Actions: sem ela, outro site poderia fazer o navegador de quem o visita mandar o pedido
 * com os cookies dele (POST de formulário). Confere o Origin contra o host (como o Next faz nas
 * Server Actions, só com o primeiro valor do X-Forwarded-Host: atrás de mais de um proxy ele vem
 * como "a, b"); sem o Origin (navegador antigo), vale o Sec-Fetch-Site, quando vier.
 */
export function fromThisSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || request.headers.get("host");
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}
