import "server-only";

import { notFound } from "next/navigation";

import {
  CertificateGlyphError,
  CertificateLayoutError,
  renderCertificatesPdf,
} from "@/lib/certificates/render";
import type { CertificateRenderItem } from "@/lib/certificates/types";
import { CERTIFICATE_GLYPH_ERROR, CERTIFICATE_LAYOUT_ERROR } from "@/lib/errors";

// Resposta das rotas de PDF dos certificados (certificado, impressão do dia e prévia do modelo).
// O PDF é gerado na hora, a partir do snapshot, e nunca vai para cache (dado de aluno). Quem não
// pode ver, ou pede algo de outra academia, recebe 404 (notFound), sem saber se existe.

/** Cabeçalhos de toda resposta das rotas de certificado. */
export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

/** Nome do arquivo só com letras, números, "-" e "_" (vai entre aspas no Content-Disposition). */
export function safePdfFilename(name: string): string {
  const base = name.replace(/[^0-9A-Za-z_-]+/g, "-").replace(/^-+|-+$/g, "") || "certificado";
  return `${base}.pdf`;
}

/** Página curta, em português, para o PDF que não pôde ser gerado (abre na aba do PDF). */
function pdfErrorPage(message: string): Response {
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Certificado indisponível</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; color: #0f172a">
<h1 style="font-size: 1.25rem">Certificado indisponível</h1>
<p>${message}</p>
<p>Feche esta aba para voltar.</p>
</body>
</html>`;
  return new Response(html, {
    status: 422,
    headers: { ...NO_STORE_HEADERS, "Content-Type": "text/html; charset=utf-8" },
  });
}

/**
 * Desenha os certificados num PDF só e responde inline. Lista vazia = 404. Letra que a fonte não
 * tem (CertificateGlyphError) ou texto que não coube (CertificateLayoutError) = página 422 com a
 * mensagem certa; qualquer
 * outro erro segue para o Next (500, sem detalhe para o navegador).
 */
export async function certificatesPdfResponse(
  items: CertificateRenderItem[],
  filename: string,
): Promise<Response> {
  if (items.length === 0) notFound();
  let bytes: Uint8Array;
  try {
    bytes = await renderCertificatesPdf(items);
  } catch (error) {
    if (error instanceof CertificateGlyphError) return pdfErrorPage(CERTIFICATE_GLYPH_ERROR);
    if (error instanceof CertificateLayoutError) return pdfErrorPage(CERTIFICATE_LAYOUT_ERROR);
    throw error;
  }
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safePdfFilename(filename)}"`,
      "Content-Length": String(bytes.byteLength),
    },
  });
}
