import { ArrowLeft, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CertificateSettingsEditor, PreviewLink } from "@/components/certificates/settings-editor";
import { TemplateThumbnail } from "@/components/certificates/template-thumbnail";
import { TEMPLATE_OPTIONS } from "@/components/certificates/view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAcademy } from "@/lib/data/academies";
import { getCertificateLogo, getCurrentCertificateSettings } from "@/lib/data/certificates";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { detectImageType, todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Certificado" };

type Props = { params: Promise<{ academySlug: string }> };

/** O logo salvo, para a prévia no editor (até 1 MB; só PNG ou JPEG). */
function toDataUrl(bytes: Uint8Array | null): string | null {
  if (!bytes) return null;
  const type = detectImageType(bytes.subarray(0, 12));
  if (type !== "image/png" && type !== "image/jpeg") return null;
  return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

export default async function CertificateSettingsPage({ params }: Props) {
  const { academySlug } = await params;
  const ctx = await requireAcademy(academySlug);
  const { academy, membership } = ctx;
  // Dono edita; admin só vê a prévia; para os outros papéis a página não existe (404).
  if (!can.seeCertificateSettings(membership.role)) notFound();
  const canEdit = can.editCertificateSettings(membership.role);

  const settings = await getCurrentCertificateSettings(ctx);
  if (!settings) notFound();
  const template = TEMPLATE_OPTIONS.find((t) => t.key === settings.templateKey);
  // A linha "Fica assim:" do editor: a academia de verdade, o aluno fictício.
  const academySettings = canEdit ? await getAcademySettings(academy.id) : null;

  return (
    <div className="mt-2 grid gap-6">
      <div className="min-w-0">
        <Link
          href={`/app/${academy.slug}/settings`}
          className="text-primary -ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Configurações
        </Link>
        <h1 className="text-3xl break-words">Certificado</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          O modelo dos certificados de graduação da academia. Quem já recebeu certificado continua
          com o modelo da emissão.
        </p>
      </div>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Modelo do certificado</h2>
          </CardTitle>
          <CardDescription>Versão {settings.version} em uso.</CardDescription>
        </CardHeader>
        <CardContent>
          {canEdit ? (
            <CertificateSettingsEditor
              slug={academy.slug}
              defaults={{
                version: settings.version,
                templateKey: settings.templateKey,
                accentColor: settings.accentColor,
                title: settings.title,
                body: settings.body,
                lineageLine: settings.lineageLine,
                extraSignatures: settings.extraSignatures,
                logoDataUrl: toDataUrl(await getCertificateLogo(ctx, settings.logoPath)),
              }}
              previewAcademy={{
                name: academy.name,
                city: academySettings?.city ?? null,
                today: todayIn(academySettings?.timezone ?? "America/Sao_Paulo"),
              }}
            />
          ) : (
            <div className="grid gap-4">
              <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
                <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
                <p>Só o dono muda o modelo. Você pode ver a prévia em PDF.</p>
              </div>
              <div className="grid max-w-xs gap-2">
                <TemplateThumbnail template={settings.templateKey} color={settings.accentColor} />
                <p className="text-sm font-semibold">Modelo {template?.label ?? ""}</p>
                <p className="text-muted-foreground text-sm wrap-anywhere">
                  Título: {settings.title}
                </p>
              </div>
              <div>
                <PreviewLink slug={academy.slug} version={settings.version} />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
