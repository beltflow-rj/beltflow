import { ArrowLeft, Link2, MessageCircleOff, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { OptOutSwitch } from "@/components/actions/opt-out-switch";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { GuardianLinks } from "@/components/portal-access/guardian-links";
import { PortalAccessSection } from "@/components/portal-access/portal-access-section";
import {
  emailChangeNote,
  openInvitationId,
  portalInviteBlock,
} from "@/components/portal-access/view";
import {
  createPortalInvitationAction,
  revokePortalAccessAction,
  revokePortalInvitationAction,
  undoVerificationAction,
  verifyGuardianLinkAction,
} from "@/features/portal/actions";
import { setContactOptOutAction } from "@/features/actions/actions";
import { updateGuardianAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getContactOptOut } from "@/lib/data/contact-opt-out";
import { getGuardianPortalAccess } from "@/lib/data/portal-access";
import { getAcademySettings, getGuardian } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import {
  formatPhoneBR,
  guardianVersion,
  RELATIONSHIP_LABELS,
  studentReturnPath,
} from "@/lib/students/domain";
import { portalInvitesPath } from "@/lib/students/portal-people";
import { uuidSchema } from "@/lib/validations/schemas";

import { GuardianForm } from "./guardian-form";

export const metadata: Metadata = { title: "Editar responsável" };

export default async function EditGuardianPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/guardians/[guardianId]/edit">) {
  const { academySlug, guardianId } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de edição, a página não existe para o papel (404, sem revelar nada).
  if (!can.editGuardians(membership.role)) notFound();
  const id = uuidSchema.safeParse(guardianId);
  if (!id.success) notFound();

  const role = membership.role;
  const showPortal = can.seePortalAccess(role);
  const [guardian, settings, portal, optOut] = await Promise.all([
    getGuardian(academy.id, id.data),
    getAcademySettings(academy.id),
    // Acesso ao portal e vínculos (Sprint 07a): falham sozinhos; o formulário continua.
    showPortal ? loadSection(getGuardianPortalAccess(academy.id, id.data)) : null,
    // "Não quer mensagens" (Sprint 08a): dono e admin. Sem leitura, sem a caixa.
    can.setContactOptOut(role)
      ? getContactOptOut(academy.id, "guardian", id.data).catch(() => null)
      : Promise.resolve(null),
  ]);
  if (!guardian) notFound();
  const managePortal = can.managePortalAccess(role);
  const canVerify = can.verifyGuardianLink(role);

  // `?from=` só vale se for exatamente a ficha de um aluno ou Convidar para o portal, DESTA academia
  // (mesma regra que a ação confere antes de redirecionar); qualquer outro valor volta para a lista.
  const fromPath = studentReturnPath(academy.slug, sp.from);
  const returnTo = fromPath ?? `/app/${academy.slug}/students`;
  const fromPortal = fromPath?.startsWith(portalInvitesPath(academy.slug)) ?? false;
  const access = portal?.ok ? portal.value.access : null;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={returnTo}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {fromPortal ? "Convidar para o portal" : fromPath ? "Ficha do aluno" : "Alunos"}
      </Link>

      <PageHeader title="Editar responsável" description={<>{guardian.fullName}</>} />

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-8">
        <SectionCard
          id="dados"
          roomy
          icon={<UsersRound />}
          title="Dados do responsável"
          description="Os dados valem para todos os alunos ligados a este responsável."
        >
          <GuardianForm
            key={guardian.id}
            action={updateGuardianAction.bind(null, academy.slug, guardian.id, returnTo)}
            cancelHref={returnTo}
            version={guardianVersion(guardian)}
            defaults={{
              fullName: guardian.fullName,
              phone: formatPhoneBR(guardian.phone),
              email: guardian.email ?? "",
            }}
            emailHint={
              portal
                ? emailChangeNote({
                    access,
                    verified: portal.ok && portal.value.links.some((l) => l.verifiedAt !== null),
                  })
                : undefined
            }
          />
        </SectionCard>

        {(showPortal && portal) || optOut !== null ? (
          <div className="grid min-w-0 gap-6 lg:gap-8">
            {optOut !== null ? (
              <SectionCard
                id="mensagens"
                title="Mensagens da academia"
                icon={<MessageCircleOff />}
                tone="orange"
                description="Para aluno menor, os avisos oferecem a mensagem ao responsável legal."
              >
                <OptOutSwitch
                  optedOut={optOut}
                  who={guardian.fullName}
                  action={setContactOptOutAction.bind(null, academy.slug, "guardian", guardian.id)}
                />
              </SectionCard>
            ) : null}
            {showPortal && portal ? (
              <>
                <PortalAccessSection
                  academyName={academy.name}
                  kind="guardian"
                  access={access}
                  timeZone={settings.timezone}
                  block={portalInviteBlock({ kind: "guardian", email: guardian.email })}
                  editHref="#dados"
                  email={guardian.email}
                  footnote="No portal, o responsável vê só os alunos menores de 18 anos ligados a ele como responsável legal, com o vínculo conferido pela academia."
                  actions={
                    managePortal
                      ? {
                          invite: createPortalInvitationAction.bind(
                            null,
                            academy.slug,
                            "guardian",
                            guardian.id,
                          ),
                          revokeInvitation: revokePortalInvitationAction.bind(null, academy.slug),
                          revokeAccess: revokePortalAccessAction.bind(
                            null,
                            academy.slug,
                            "guardian",
                            guardian.id,
                          ),
                        }
                      : null
                  }
                />

                <SectionCard
                  id="vinculos"
                  title="Alunos e vínculos"
                  icon={<Link2 />}
                  tone="green"
                  description="A academia confere pessoalmente cada vínculo. Nenhum documento é guardado: só quem conferiu e quando."
                >
                  {portal.ok ? (
                    <GuardianLinks
                      slug={academy.slug}
                      guardianEmail={guardian.email}
                      guardianAccess={portal.value.access.state}
                      timeZone={settings.timezone}
                      links={portal.value.links.map((link) => ({
                        studentId: link.studentId,
                        studentName: link.studentName,
                        relationshipLabel: RELATIONSHIP_LABELS[link.relationship],
                        isLegal: link.isLegal,
                        minor: link.minor,
                        inactive: link.inactive,
                        verifiedAt: link.verifiedAt,
                        verifiedByName: link.verifiedByName,
                      }))}
                      verify={
                        canVerify
                          ? verifyGuardianLinkAction.bind(null, academy.slug, guardian.id)
                          : null
                      }
                      undo={
                        canVerify && access && access.state !== "active"
                          ? {
                              action: undoVerificationAction.bind(null, academy.slug),
                              guardianId: guardian.id,
                              verified: portal.value.verified,
                              invitationId: openInvitationId(access),
                            }
                          : null
                      }
                    />
                  ) : (
                    <p role="status" className="text-muted-foreground text-sm">
                      Não foi possível carregar os vínculos agora. Recarregue a página para tentar
                      de novo.
                    </p>
                  )}
                </SectionCard>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
