import { BadgeCheck, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getPendingInvitations, getTeam, requireAcademy } from "@/lib/data/academies";
import { getTeamGraduationInfo, type MemberGraduationInfo } from "@/lib/data/graduation";
import {
  assignableRoles,
  can,
  canManageRole,
  canManageTeam,
  ROLE_LABELS,
  STATUS_LABELS,
} from "@/lib/permissions/roles";
import { emptySection, loadSection } from "@/lib/sections";

import { ApproverSwitch } from "./approver-switch";
import { InviteForm, MemberActions, RevokeInvitationButton } from "./team-forms";

export const metadata: Metadata = { title: "Equipe" };

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** Selo "Aprova graduações": ícone e texto, nunca só cor. */
function ApproverBadge() {
  return (
    <Badge variant="outline" className="h-auto py-1">
      <BadgeCheck aria-hidden />
      Aprova graduações
    </Badge>
  );
}

/** Sem ficha de professor ativa com faixa, a marca não basta (approver_profile_required). */
function NoBeltProfileWarning({ instructorsHref }: { instructorsHref: string }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Sem ficha de professor com faixa: ainda não consegue aprovar.{" "}
        <Link
          href={instructorsHref}
          className="text-primary font-semibold underline-offset-4 hover:underline"
        >
          Professores
        </Link>
      </span>
    </p>
  );
}

export default async function TeamPage({ params }: PageProps<"/app/[academySlug]/team">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const canManage = canManageTeam(membership.role);
  // A graduação (marca de aprovador e ficha com faixa) é só da equipe do tatame (dono, admin e
  // professor) e falha sozinha: a lista de membros continua aparecendo.
  const seesGraduation = can.seeGraduation(membership.role);
  const canGrant = can.grantGraduationApproval(membership.role);
  const [team, invitations, graduation] = await Promise.all([
    getTeam(academy.id),
    canManage ? getPendingInvitations(academy.id) : Promise.resolve([]),
    seesGraduation
      ? loadSection(getTeamGraduationInfo(academy.id))
      : emptySection(new Map<string, MemberGraduationInfo>()),
  ]);
  const roles = assignableRoles(membership.role);
  const instructorsHref = `/app/${academy.slug}/instructors`;
  const graduationInfo = graduation.ok ? graduation.value : null;
  // Só professor ATIVO pode ter a marca (approver_must_be_instructor). O dono aprova sem a marca,
  // mas também precisa de ficha de professor ativa com faixa (approver_profile_required).
  const owners = team.filter((m) => m.role === "owner" && m.status === "active");
  const instructors = team.filter((m) => m.role === "instructor" && m.status === "active");

  return (
    <div className="mt-2 grid gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Equipe</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Quem tem acesso ao painel da academia.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Membros</h2>
          </CardTitle>
          <CardDescription>Pessoas com acesso ao painel desta academia.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Papel</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Desde</TableHead>
                {canManage ? <TableHead className="text-right">Ações</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {team.map((m) => {
                const manageable = m.userId !== user.id && canManageRole(membership.role, m.role);
                return (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">
                      {m.fullName}
                      {m.userId === user.id ? (
                        <span className="text-muted-foreground"> (você)</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">{ROLE_LABELS[m.role]}</Badge>
                        {m.role === "instructor" &&
                        m.status === "active" &&
                        graduationInfo?.get(m.id)?.approves ? (
                          <ApproverBadge />
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>{STATUS_LABELS[m.status]}</TableCell>
                    <TableCell>{dateFormatter.format(new Date(m.createdAt))}</TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        {manageable ? (
                          <MemberActions
                            slug={academy.slug}
                            membershipId={m.id}
                            memberName={m.fullName}
                            currentRole={m.role}
                            roles={roles}
                          />
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {seesGraduation ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg">Aprovação de graduações</h2>
            </CardTitle>
            <CardDescription>
              O dono e os professores com a marca &quot;Aprova graduações&quot; confirmam faixas e
              aprovam graduações. Para aprovar, cada um precisa de ficha de professor ativa com
              faixa.
              {canGrant ? " Só você liga e desliga a marca." : " Só o dono liga e desliga a marca."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {graduationInfo === null ? (
              <p className="text-muted-foreground flex items-start gap-2 text-sm">
                <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Não foi possível carregar quem aprova graduações agora. Recarregue a página para
                  tentar de novo.
                </span>
              </p>
            ) : (
              <ul className="grid gap-3">
                {owners.map((m) => {
                  const hasBeltProfile = graduationInfo.get(m.id)?.hasBeltProfile ?? false;
                  return (
                    <li key={m.id} className="grid gap-2 rounded-lg border p-3">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 font-medium break-words">
                          {m.fullName}
                          {m.userId === user.id ? (
                            <span className="text-muted-foreground"> (você)</span>
                          ) : null}
                        </p>
                        <span className="text-muted-foreground text-sm">
                          {ROLE_LABELS.owner}: aprova sem a marca
                        </span>
                      </div>
                      {hasBeltProfile ? null : (
                        <NoBeltProfileWarning instructorsHref={instructorsHref} />
                      )}
                    </li>
                  );
                })}
                {instructors.length === 0 ? (
                  <li className="text-muted-foreground text-sm">
                    Nenhum professor ativo na equipe. Convide um professor para dividir as
                    aprovações.
                  </li>
                ) : null}
                {instructors.map((m) => {
                  const info = graduationInfo.get(m.id) ?? {
                    approves: false,
                    hasBeltProfile: false,
                  };
                  return (
                    <li key={m.id} className="grid gap-2 rounded-lg border p-3">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 font-medium break-words">
                          {m.fullName}
                          {m.userId === user.id ? (
                            <span className="text-muted-foreground"> (você)</span>
                          ) : null}
                        </p>
                        {!canGrant ? (
                          info.approves ? (
                            <ApproverBadge />
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              Não aprova graduações
                            </span>
                          )
                        ) : null}
                      </div>
                      {canGrant ? (
                        <ApproverSwitch
                          slug={academy.slug}
                          membershipId={m.id}
                          memberName={m.fullName}
                          approves={info.approves}
                        />
                      ) : null}
                      {!info.hasBeltProfile && (info.approves || canGrant) ? (
                        <NoBeltProfileWarning instructorsHref={instructorsHref} />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canManage ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className="text-lg">Convidar pessoa</h2>
              </CardTitle>
              <CardDescription>
                O convite gera um link de uso único, válido por 7 dias, vinculado ao e-mail
                informado. Envie o link pelo canal de sua preferência.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InviteForm slug={academy.slug} roles={roles} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className="text-lg">Convites pendentes</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {invitations.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nenhum convite pendente.</p>
              ) : (
                <ul className="grid gap-3">
                  {invitations.map((i) => (
                    <li
                      key={i.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{i.email}</p>
                        <p className="text-muted-foreground text-xs">
                          {ROLE_LABELS[i.role]}, expira em{" "}
                          {dateFormatter.format(new Date(i.expiresAt))}
                        </p>
                      </div>
                      {canManageRole(membership.role, i.role) ? (
                        <RevokeInvitationButton
                          slug={academy.slug}
                          invitationId={i.id}
                          email={i.email}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
