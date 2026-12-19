import { Award, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { auditHistoryPath } from "@/components/audit/view";
import { certificateSettingsPath } from "@/components/certificates/view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateSettingsAction } from "@/features/academy/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { formatPhoneBR } from "@/lib/students/domain";

import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage({ params }: PageProps<"/app/[academySlug]/settings">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só dono e admin configuram a academia; para os outros papéis a página não existe (404).
  if (!can.editSettings(membership.role)) notFound();

  const settings = await getAcademySettings(academy.id);

  return (
    <div className="mt-2 grid gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Configurações</h1>
          <p className="text-muted-foreground mt-1 text-sm">Dados da academia e fuso horário.</p>
        </div>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Dados da academia</h2>
          </CardTitle>
          <CardDescription>O nome aparece para toda a equipe no painel.</CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm
            action={updateSettingsAction.bind(null, academy.slug)}
            defaults={{
              name: academy.name,
              timezone: settings.timezone,
              phone: formatPhoneBR(settings.phone),
              city: settings.city ?? "",
              state: settings.state ?? "",
            }}
          />
        </CardContent>
      </Card>

      {can.seeCertificateSettings(membership.role) ? (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Certificado de graduação</h2>
            </CardTitle>
            <CardDescription>
              {can.editCertificateSettings(membership.role)
                ? "Modelo, cor, texto, assinaturas e logo dos certificados."
                : "Veja a prévia do modelo dos certificados. Só o dono muda."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="h-11 px-4">
              <Link href={certificateSettingsPath(academy.slug)}>
                <Award aria-hidden />
                {can.editCertificateSettings(membership.role)
                  ? "Editar certificado"
                  : "Ver modelo do certificado"}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {can.seeAudit(membership.role) ? (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Histórico de alterações</h2>
            </CardTitle>
            <CardDescription>
              Quem mudou o quê na academia, e quando. Só você, o dono, vê.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="h-11 px-4">
              <Link href={auditHistoryPath(academy.slug)}>
                <History aria-hidden />
                Ver histórico
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
