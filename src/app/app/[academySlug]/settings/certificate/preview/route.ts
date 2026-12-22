import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";

import { certificatesPdfRoute } from "@/features/certificates/pdf-response";
import { previewSnapshot } from "@/lib/certificates/preview";
import { requireAcademy } from "@/lib/data/academies";
import { getCertificateLogo, getCertificateSettingsVersion } from "@/lib/data/certificates";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";

/**
 * Prévia em PDF de uma versão salva do modelo (`?version=N`), com dados fictícios ("Aluno
 * Exemplo"). Só dono e admin (can.seeCertificateSettings); os outros papéis, uma versão que não
 * existe ou de outra academia recebem 404.
 */
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ academySlug: string }> },
) {
  const { academySlug } = await params;
  return certificatesPdfRoute(async () => {
    const ctx = await requireAcademy(academySlug);
    if (!can.seeCertificateSettings(ctx.membership.role)) notFound();
    const raw = request.nextUrl.searchParams.get("version") ?? "";
    const version = /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : Number.NaN;
    if (!Number.isSafeInteger(version)) notFound();
    const settings = await getCertificateSettingsVersion(ctx, version);
    if (!settings) notFound();
    const [{ city, timezone }, logo] = await Promise.all([
      getAcademySettings(ctx.academy.id),
      getCertificateLogo(ctx, settings.logoPath),
    ]);
    const snapshot = previewSnapshot(settings, {
      name: ctx.academy.name,
      city,
      timeZone: timezone,
    });
    return {
      items: [{ snapshot, logo, revoked: false }],
      filename: `previa-certificado-v${version}`,
    };
  });
}
