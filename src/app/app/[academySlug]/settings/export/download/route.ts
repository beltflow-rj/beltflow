import { type NextRequest, NextResponse } from "next/server";

import { untyped } from "@/lib/actions/db";
import { requireAcademy } from "@/lib/data/academies";
import { dbErrorKey } from "@/lib/errors";
import {
  buildAcademyExport,
  EXPORT_FETCH_HEADER,
  type ExportErrorKey,
  exportErrorMessage,
  exportPagePath,
  isExportErrorKey,
} from "@/lib/export/academy";
import { fromThisSite } from "@/lib/http/same-origin";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

/**
 * Sprint 10a — "Baixar os dados" (plano, seção 4; contrato 10a, seção 2). Só POST (o formulário da
 * página de exportação), só do próprio site (fromThisSite: um Route Handler não tem a conferência de
 * origem das Server Actions), só o dono (can.exportAcademyData; o banco confere de novo, consome o
 * limite de 3 por hora e registra em data_exports). A academia vem do slug da URL (requireAcademy),
 * nunca do corpo. O ZIP é montado na memória e entregue direto, sem ficar guardado, com `no-store`.
 * Qualquer erro volta para a página de exportação com `?erro=<chave>` (lista fechada em
 * EXPORT_ERROR_MESSAGES); o erro bruto nunca sai daqui. Funciona na academia suspensa (D-S10-3).
 *
 * Rodada de correções (UX-M4): a página baixa por `fetch`, com o cabeçalho EXPORT_FETCH_HEADER, para
 * mostrar "Gerando o arquivo…" e depois a última exportação sem recarregar. Nesse caso o erro volta
 * como JSON (`{ error, message }`, a mensagem já em português) em vez do redirecionamento; sem
 * JavaScript, o formulário POST comum continua funcionando como antes. O tempo esgotado da consulta
 * (57014, BD-B2) vira `export_too_large`.
 */
export const runtime = "nodejs";

type Params = { params: Promise<{ academySlug: string }> };

const ERROR_STATUS: Record<ExportErrorKey, number> = {
  forbidden: 403,
  rate_limited: 429,
  not_authenticated: 401,
  export_failed: 500,
  export_too_large: 503,
};

function backToPage(request: NextRequest, slug: string, error: ExportErrorKey) {
  if (request.headers.get(EXPORT_FETCH_HEADER) === "fetch") {
    return NextResponse.json(
      { error, message: exportErrorMessage(error) },
      { status: ERROR_STATUS[error], headers: { "Cache-Control": "no-store" } },
    );
  }
  const url = new URL(exportPagePath(slug), request.nextUrl.origin);
  url.searchParams.set("erro", error);
  return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, { params }: Params) {
  const { academySlug } = await params;
  const ctx = await requireAcademy(academySlug);
  const slug = ctx.academy.slug;
  if (!fromThisSite(request)) return backToPage(request, slug, "forbidden");
  if (!can.exportAcademyData(ctx.membership.role)) return backToPage(request, slug, "forbidden");

  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("export_academy_data", {
    p_academy_id: ctx.academy.id,
  });
  if (error) {
    // Tempo esgotado da consulta (statement_timeout): a academia grande demais para uma vez só.
    if ((error as { code?: string }).code === "57014")
      return backToPage(request, slug, "export_too_large");
    const key = dbErrorKey(error);
    return backToPage(request, slug, isExportErrorKey(key) ? key : "export_failed");
  }

  let built: ReturnType<typeof buildAcademyExport>;
  try {
    built = buildAcademyExport(data, {
      academyName: ctx.academy.name,
      slug,
      exportedAt: new Date(),
    });
  } catch {
    // Sem detalhe no log: a mensagem do ExportError cita só o assunto, nunca um dado.
    console.error("[data-export] Formato inesperado da exportação.");
    return backToPage(request, slug, "export_failed");
  }

  return new NextResponse(new Blob([built.zip as BlobPart], { type: "application/zip" }), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${built.fileName}"`,
      "Content-Length": String(built.zip.byteLength),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Um GET (o login que volta para cá, um link copiado) só leva à página de exportação. */
export async function GET(request: NextRequest, { params }: Params) {
  const { academySlug } = await params;
  const ctx = await requireAcademy(academySlug);
  return NextResponse.redirect(new URL(exportPagePath(ctx.academy.slug), request.nextUrl.origin), {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}
