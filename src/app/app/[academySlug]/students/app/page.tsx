import { ArrowLeft, Link2, Printer, QrCode as QrIcon, Send, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApproveLook } from "@/components/academy-app/approve-look";
import { AppIconPreview } from "@/components/academy-app/icon-preview";
import { MessageBox } from "@/components/academy-app/message-box";
import { QrCode } from "@/components/academy-app/qr-code";
import { ReadOnlyNotice } from "@/components/app/academy-read-only";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill } from "@/components/app/status-pill";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { approveAppLookAction } from "@/features/app-look/actions";
import { appPagePath, appSheetPath, BELTFLOW_LOOK, groupMessage } from "@/lib/app-look/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademyAppLooks } from "@/lib/data/app-look";
import { isAcademyReadOnly } from "@/lib/data/subscription";
import { siteUrl } from "@/lib/env";
import { can } from "@/lib/permissions/roles";
import { portalInvitesPath } from "@/lib/students/portal-people";

export const metadata: Metadata = { title: "Aplicativo da academia" };

/**
 * Alunos → Aplicativo da academia (Sprint 20a): dono e administrador levam o aplicativo aos alunos (o link, a mensagem do
 * grupo, o QR Code e a folha), e o dono aprova o ícone e o nome que a BeltFlow preparou. O layout já responde 404 aos
 * outros papéis antes do streaming.
 */
export default async function AcademyAppShare({
  params,
}: PageProps<"/app/[academySlug]/students/app">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.managePortalAccess(membership.role)) notFound();
  const { slug, name } = academy;

  const header = (
    <>
      <Link
        href={`/app/${slug}/students`}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Alunos
      </Link>
      <PageHeader
        title="Aplicativo da academia"
        description="Fica no celular do aluno com um toque, sem loja. Quem já tem conta no portal entra com a mesma senha."
      />
    </>
  );
  // Suspensa, a página pública sai do ar: não há o que divulgar.
  if (await isAcademyReadOnly(academy.id))
    return (
      <div className="grid min-w-0 gap-6 lg:gap-8">
        {header}
        <ReadOnlyNotice />
      </div>
    );

  const { open, published } = await getAcademyAppLooks(academy.id);
  const waiting = open?.status === "waiting" && open.look ? { ...open, look: open.look } : null;
  const look = published?.look ?? BELTFLOW_LOOK;
  const url = siteUrl(appPagePath(slug));
  const teamUrl = siteUrl(appPagePath(slug, true));

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      {header}
      {waiting ? (
        <SectionCard
          icon={<Smartphone />}
          tone="orange"
          title={can.approveAppLook(membership.role) ? "Confira e aprove" : "Esperando o dono"}
          description={`${waiting.appName}. Debaixo do ícone: ${waiting.shortName}.`}
          className="max-w-3xl"
        >
          <div className="grid gap-5">
            <AppIconPreview look={waiting.look} />
            {can.approveAppLook(membership.role) ? (
              <>
                <p className="text-sm text-pretty">
                  Depois de aprovado, trocar o ícone pode não mudar em quem já instalou. Algo
                  errado? Não aprove: chame a BeltFlow no menu, em Fale com a BeltFlow.
                </p>
                <ApproveLook
                  key={waiting.updatedAt}
                  action={approveAppLookAction.bind(null, slug)}
                  lookId={waiting.id}
                  seenAt={waiting.updatedAt}
                />
              </>
            ) : (
              <p className="text-sm">Só o dono aprova o ícone e o nome do aplicativo.</p>
            )}
          </div>
        </SectionCard>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          <SectionCard
            icon={<Send />}
            title="Mande no grupo"
            description="A página explica como instalar em cada celular."
          >
            <MessageBox message={groupMessage({ academyName: name, look, url })}>
              <CopyButton
                value={url}
                label="Copiar só o link"
                done="Link copiado."
                icon={<Link2 aria-hidden />}
              />
            </MessageBox>
            <p className="text-muted-foreground mt-4 text-sm text-pretty">
              Quem ainda não tem conta precisa do convite.{" "}
              <Link
                href={portalInvitesPath(slug)}
                className="text-action-ink font-bold underline-offset-4 hover:underline"
              >
                Convidar para o portal
              </Link>
            </p>
          </SectionCard>
          <SectionCard
            icon={<Smartphone />}
            title="Para a equipe"
            description="Professores e recepção usam o mesmo ícone, que abre no painel. No Android, instalem por este link."
          >
            <CopyButton
              value={teamUrl}
              label="Copiar o link da equipe"
              done="Link copiado."
              icon={<Link2 aria-hidden />}
            />
          </SectionCard>
        </div>
        <div className="grid min-w-0 gap-6">
          <SectionCard
            icon={<QrIcon />}
            title="No mural do tatame"
            description="O aluno aponta a câmera e instala."
          >
            <div className="grid justify-items-center gap-4">
              <QrCode
                value={url}
                label="QR Code da página do aplicativo"
                className="w-full max-w-60"
              />
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <a href={appSheetPath(slug)} target="_blank" rel="noopener">
                  <Printer aria-hidden />
                  Abrir a folha para imprimir
                  <span className="sr-only"> (abre em outra aba)</span>
                </a>
              </Button>
            </div>
          </SectionCard>
          <SectionCard
            icon={<Smartphone />}
            title="Como aparece hoje"
            action={
              <StatusPill tone={published ? "active" : "inactive"}>
                {published ? "Ícone da academia" : "Ícone da BeltFlow"}
              </StatusPill>
            }
          >
            <div className="grid gap-4">
              <AppIconPreview look={look} />
              {published || waiting ? null : (
                <p className="text-sm text-pretty">
                  Quer o ícone e o nome da academia? Chame a BeltFlow no menu, em Fale com a
                  BeltFlow.
                </p>
              )}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
