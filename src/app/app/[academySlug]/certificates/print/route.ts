import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";

import { certificatesPdfRoute } from "@/features/certificates/pdf-response";
import { isCalendarDate } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getCertificateLogo, listActiveCertificatesForDate } from "@/lib/data/certificates";
import { can } from "@/lib/permissions/roles";

/**
 * Os certificados ATIVOS das graduações de uma data (`?date=AAAA-MM-DD`), por número, num PDF só,
 * para imprimir. A academia vem do slug da URL; quem não vê certificados, data inválida ou um dia
 * sem certificado ativo recebem 404.
 */
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string }> },
) {
  const { academySlug } = await params;
  return certificatesPdfRoute(async () => {
    const ctx = await requireAcademy(academySlug);
    if (!can.seeCertificates(ctx.membership.role)) notFound();
    const date = request.nextUrl.searchParams.get("date") ?? "";
    if (!isCalendarDate(date)) notFound();
    const certificates = await listActiveCertificatesForDate(ctx, date);
    // Um download por logo diferente (em geral, todos do mesmo modelo).
    const logos = new Map<string, Promise<Uint8Array | null>>();
    const logoOf = (path: string | null) => {
      if (!path) return Promise.resolve(null);
      const cached = logos.get(path) ?? getCertificateLogo(ctx, path);
      logos.set(path, cached);
      return cached;
    };
    const items = await Promise.all(
      certificates.map(async (certificate) => ({
        snapshot: certificate.snapshot,
        logo: await logoOf(certificate.snapshot.logo_path),
        revoked: false,
      })),
    );
    return { items, filename: `certificados-${date}` };
  });
}
