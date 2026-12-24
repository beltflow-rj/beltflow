import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";

import { certificatesPdfRoute, pdfErrorPage } from "@/features/certificates/pdf-response";
import { requirePortal } from "@/lib/auth/portal";
import { getPortalCertificateLogo, getPortalCertificateSnapshot } from "@/lib/data/portal";

/**
 * PDF de um certificado pelo portal do aluno e do responsável (Sprint 07a, P7). O mesmo desenho e
 * a mesma resposta da rota da equipe (certificatesPdfResponse, no-store): o mesmo snapshot e o
 * mesmo logo dão os mesmos bytes. A conta precisa ver alguém nesta academia (requirePortal: senão
 * 404); o certificado vem de portal_certificate_snapshot, que só devolve um certificado ATIVO de um
 * aluno que a conta vê na academia do slug. Cancelado, de outro aluno ou de outra academia: 404.
 * O 404 leva uma página curta (a mesma para todos os motivos): o PDF abre numa aba nova, e um 404 sem
 * corpo a deixaria em branco para quem perdeu o acesso com a tela aberta.
 */
export const runtime = "nodejs";

/** O erro que o notFound() do Next lança (o de requirePortal também). */
const isNotFound = (error: unknown) =>
  error instanceof Error &&
  (error as Error & { digest?: unknown }).digest === "NEXT_HTTP_ERROR_FALLBACK;404";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ academySlug: string; certificateId: string }> },
) {
  const { academySlug, certificateId } = await params;
  return certificatesPdfRoute(async () => {
    const portal = await requirePortal(academySlug);
    const certificate = await getPortalCertificateSnapshot(portal.academy.slug, certificateId);
    if (!certificate) notFound();
    const logo = await getPortalCertificateLogo(certificate.snapshot.logo_path);
    return {
      items: [{ snapshot: certificate.snapshot, logo, revoked: false }],
      filename: `certificado-${certificate.number}`,
    };
  }).catch((error: unknown) => {
    // redirect() (sessão que acabou) e qualquer outro erro seguem para o Next.
    if (!isNotFound(error)) throw error;
    return pdfErrorPage("A página não existe ou você não tem acesso a ela.", 404);
  });
}
