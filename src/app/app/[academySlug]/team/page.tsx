import { BadgeCheck, HandCoins, MailPlus, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { RowResults } from "@/components/app/row-results";
import { StatIcon } from "@/components/app/stat-card";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { getTeamGraduationInfo, type MemberGraduationInfo } from "@/lib/data/graduation";
import { getTeamInvitations } from "@/lib/data/invitations";
import { TEAM_INVITATION_DAYS } from "@/lib/invitations";
import { UNNAMED } from "@/lib/people";
import {
  assignableRoles,
  can,
  canManageRole,
  canManageTeam,
  type MembershipStatus,
  ROLE_LABELS,
  STATUS_LABELS,
} from "@/lib/permissions/roles";
import { emptySection, loadSection } from "@/lib/sections";

import { ApproverSwitch, RecorderSwitch } from "./approver-switch";
import { InviteForm, MemberActions, RevokeInvitationButton } from "./team-forms";

export const metadata: Metadata = { title: "Equipe" };

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** Selo "Aprova graduações": ícone e texto, nunca só cor. */
function ApproverBadge() {
  return (
    <Badge variant="outline" className="h-auto rounded-full py-1">
      <BadgeCheck aria-hidden />
      Aprova graduações
    </Badge>
  );
}

/** Selo "Registra pagamentos" (Sprint 19c). */
function RecorderBadge() {
  return (
    <Badge variant="outline" className="h-auto rounded-full py-1">
      <HandCoins aria-hidden />
      Registra pagamentos
    </Badge>
  );
}

/** Tom da pílula de situação de cada vínculo (ícone e texto, nunca só cor). */
const STATUS_TONES: Record<MembershipStatus, StatusTone> = {
  active: "active",
  suspended: "paused",
  removed: "inactive",
};

/** Título de seção dos cartões desta tela. */
const H2 = "text-xl font-extrabold tracking-[-0.02em]";

/**
 * Sem ficha de professor ativa, com faixa e ligada ao acesso, a marca não basta
 * (approver_profile_required). O mais comum é a ficha existir e faltar só a ligação.
 */
function NoBeltProfileWarning({
  instructorsHref,
  canEdit,
}: {
  instructorsHref: string;
  /** Quem cuida das fichas de professor (dono e admin). */
  canEdit: boolean;
}) {
  const instructors = (
    <Link
      href={instructorsHref}
      className="text-brand font-semibold underline-offset-4 hover:underline"
    >
      Professores
    </Link>
  );
  return (
    <p className="flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Ainda não consegue aprovar: falta uma ficha de professor ativa, com faixa e ligada a este
        acesso.{" "}
        {canEdit ? (
          <>
            Em {instructors}, abra a ficha (ou cadastre uma), preencha a faixa e escolha o nome da
            pessoa em Acesso ao painel.
          </>
        ) : (
          <>Peça ao dono ou a um administrador para revisar a ficha em {instructors}.</>
        )}
      </span>
    </p>
  );
}

/**
 * Sem ficha de professor ativa ligada ao acesso, o app não sabe quais turmas são da pessoa, e Ações não
 * mostra a ela as ausências dos alunos. Só para quem pode arrumar a ficha.
 */
function NoLinkedProfileWarning({ instructorsHref }: { instructorsHref: string }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Não vê em Ações as ausências dos alunos dele. Em{" "}
        <Link
          href={instructorsHref}
          className="text-brand font-semibold underline-offset-4 hover:underline"
        >
          Professores
        </Link>
        , abra a ficha dele e escolha o nome em Acesso ao painel.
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
  const canEditInstructors = can.manageInstructors(membership.role);
  const [team, invitations, graduation] = await Promise.all([
    getTeam(academy.id),
    canManage ? getTeamInvitations(academy.id) : Promise.resolve([]),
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

  const activeCount = team.filter((m) => m.status === "active").length;

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Equipe"
        description="Quem tem acesso ao painel da academia."
        action={canManage ? <ActionLink href="#convidar">Convidar pessoa</ActionLink> : null}
      />

      <Card>
        <CardHeader>
          <CardTitle>
            <h2 className={H2}>Membros</h2>
          </CardTitle>
          <CardDescription>
            {team.length === 1
              ? "1 pessoa com acesso ao painel desta academia."
              : `${team.length} pessoas com acesso ao painel desta academia, ${activeCount} ${activeCount === 1 ? "ativa" : "ativas"}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {team.some((m) => m.fullName === UNNAMED) ? (
            <p className="text-muted-foreground text-sm text-pretty">
              Quem aparece como “{UNNAMED}” ainda não preencheu o próprio nome. Peça para a pessoa
              entrar no app, abrir Minha conta e preencher.
            </p>
          ) : null}
          <RowResults present={team.map((m) => m.id)}>
            <ul className="divide-border/70 divide-y">
              {team.map((m) => {
                const manageable =
                  canManage && m.userId !== user.id && canManageRole(membership.role, m.role);
                const approves =
                  m.role === "instructor" &&
                  m.status === "active" &&
                  graduationInfo?.get(m.id)?.approves === true;
                return (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
                      <InitialsAvatar name={m.fullName} />
                      <div className="grid min-w-0 gap-1">
                        <p className="text-base font-bold break-words">
                          {m.fullName}
                          {m.userId === user.id ? (
                            <span className="text-muted-foreground font-medium"> (você)</span>
                          ) : null}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary" className="rounded-full">
                            {ROLE_LABELS[m.role]}
                          </Badge>
                          {approves ? <ApproverBadge /> : null}
                          {m.recordsPayments ? <RecorderBadge /> : null}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-[3.25rem] sm:pl-0">
                      <StatusPill tone={STATUS_TONES[m.status]}>
                        {STATUS_LABELS[m.status]}
                      </StatusPill>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        Desde {dateFormatter.format(new Date(m.createdAt))}
                      </span>
                    </div>
                    {manageable ? (
                      <div className="w-full pl-[3.25rem] lg:w-auto lg:max-w-md lg:pl-0">
                        <MemberActions
                          slug={academy.slug}
                          membershipId={m.id}
                          memberName={m.fullName}
                          currentRole={m.role}
                          approves={approves}
                          recordsPayments={m.recordsPayments}
                          roles={roles}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </RowResults>
        </CardContent>
      </Card>

      {seesGraduation ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className={H2}>Aprovação de graduações</h2>
            </CardTitle>
            <CardDescription>
              O dono e os professores com a marca &quot;Aprova graduações&quot; confirmam faixas e
              aprovam graduações. Para aprovar, cada um precisa de ficha de professor ativa, com
              faixa e ligada ao acesso.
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
                    <li key={m.id} className="bg-muted/40 grid gap-2 rounded-2xl p-4">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <InitialsAvatar name={m.fullName} className="size-9 text-xs" />
                          <p className="min-w-0 font-bold break-words">
                            {m.fullName}
                            {m.userId === user.id ? (
                              <span className="text-muted-foreground font-medium"> (você)</span>
                            ) : null}
                          </p>
                        </div>
                        <span className="text-muted-foreground text-sm">
                          {ROLE_LABELS.owner}: aprova sem a marca
                        </span>
                      </div>
                      {hasBeltProfile ? null : (
                        <NoBeltProfileWarning
                          instructorsHref={instructorsHref}
                          canEdit={canEditInstructors}
                        />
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
                    hasProfile: false,
                    hasBeltProfile: false,
                  };
                  return (
                    <li key={m.id} className="bg-muted/40 grid gap-2 rounded-2xl p-4">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <InitialsAvatar name={m.fullName} className="size-9 text-xs" />
                          <p className="min-w-0 font-bold break-words">
                            {m.fullName}
                            {m.userId === user.id ? (
                              <span className="text-muted-foreground font-medium"> (você)</span>
                            ) : null}
                          </p>
                        </div>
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
                        <NoBeltProfileWarning
                          instructorsHref={instructorsHref}
                          canEdit={canEditInstructors}
                        />
                      ) : null}
                      {!info.hasProfile && canEditInstructors ? (
                        <NoLinkedProfileWarning instructorsHref={instructorsHref} />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {can.grantPaymentRecording(membership.role) ? (
        <Card id="registra-pagamentos" className="scroll-mt-6">
          <CardHeader>
            <CardTitle>
              <h2 className={H2}>Quem registra pagamentos</h2>
            </CardTitle>
            <CardDescription>
              Você e o financeiro registram sempre. O professor, só com a marca &quot;Registra
              pagamentos&quot;: ele busca um aluno, vê o que falta pagar das mensalidades dele, dá
              baixa e tira o recibo. Vê também a lista de quem atrasou na academia inteira, e recebe
              o aviso no celular. Não vê os totais da academia, o Caixa, os planos nem os descontos,
              e não estorna. Só você liga e desliga a marca.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {instructors.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhum professor ativo na equipe.</p>
            ) : (
              <ul className="grid gap-3">
                {instructors.map((m) => (
                  <li key={m.id} className="bg-muted/40 grid gap-2 rounded-2xl p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <InitialsAvatar name={m.fullName} className="size-9 text-xs" />
                      <p className="min-w-0 font-bold break-words">{m.fullName}</p>
                    </div>
                    <RecorderSwitch
                      slug={academy.slug}
                      membershipId={m.id}
                      memberName={m.fullName}
                      records={m.recordsPayments}
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canManage ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card id="convidar" className="scroll-mt-6">
            <CardHeader>
              <CardTitle>
                <h2 className={H2}>Convidar pessoa</h2>
              </CardTitle>
              <CardDescription>
                O convite gera um link que vale por {TEAM_INVITATION_DAYS} dias, uma vez, só para o
                e-mail informado. O convite não vai por e-mail sozinho: copie o link e envie você
                mesmo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InviteForm slug={academy.slug} roles={roles} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2 className={H2}>Convites pendentes</h2>
              </CardTitle>
              {invitations.length > 0 ? (
                <CardDescription>
                  {invitations.length === 1
                    ? "1 convite esperando o aceite."
                    : `${invitations.length} convites esperando o aceite.`}{" "}
                  O link só aparece quando o convite é criado: se ele se perdeu, revogue o convite e
                  crie outro.
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>
              <RowResults present={invitations.map((i) => i.id)}>
                {invitations.length === 0 ? (
                  <p className="text-muted-foreground text-base">Nenhum convite pendente.</p>
                ) : (
                  <ul className="grid gap-3">
                    {invitations.map((i) => (
                      <li
                        key={i.id}
                        className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                      >
                        <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
                          <StatIcon tone="orange">
                            <MailPlus />
                          </StatIcon>
                          <div className="grid min-w-0">
                            <p className="text-sm font-bold wrap-anywhere">{i.email}</p>
                            <p className="text-muted-foreground text-sm">
                              {ROLE_LABELS[i.role]}, expira em{" "}
                              {dateFormatter.format(new Date(i.expiresAt))}
                            </p>
                            {i.invitedByName ? (
                              <p className="text-muted-foreground text-sm break-words">
                                Convite feito por {i.invitedByName}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        {canManageRole(membership.role, i.role) ? (
                          <RevokeInvitationButton
                            slug={academy.slug}
                            invitationId={i.id}
                            email={i.email}
                          />
                        ) : (
                          <p className="text-muted-foreground text-sm">
                            {i.role === "admin"
                              ? "Só o dono revoga este convite."
                              : "Só a equipe BeltFlow troca este convite."}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </RowResults>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
