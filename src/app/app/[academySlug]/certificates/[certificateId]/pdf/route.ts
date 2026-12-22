import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";

import { certificatesPdfRoute } from "@/features/certificates/pdf-response";
import { requireAcademy } from "@/lib/data/academies";
import { getCertificate, getCertificateLogo } from "@/lib/data/certificates";
import { can } from "@/lib/permissions/roles";

/**
 * PDF de um certificado (ativo ou cancelado, com a marca "CANCELADO"), gerado na hora a partir do
 * snapshot. A academia vem do slug da URL (requireAcademy: sem vínculo ativo, 404) e o certificado
 * é lido nela; quem não vê certificados (o financeiro) ou pede um de outra academia recebe 404.
 */
export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; certificateId: string }> },
) {
  const { academySlug, certificateId } = await params;
  return certificatesPdfRoute(async () => {
    const ctx = await requireAcademy(academySlug);
    if (!can.seeCertificates(ctx.membership.role)) notFound();
    const certificate = await getCertificate(ctx, certificateId);
    if (!certificate) notFound();
    const logo = await getCertificateLogo(ctx, certificate.snapshot.logo_path);
    return {
      items: [{ snapshot: certificate.snapshot, logo, revoked: certificate.revokedAt !== null }],
      filename: `certificado-${certificate.number}`,
    };
  });
}
