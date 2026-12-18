import type { Metadata } from "next";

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
import {
  assignableRoles,
  canManageRole,
  canManageTeam,
  ROLE_LABELS,
  STATUS_LABELS,
} from "@/lib/permissions/roles";

import { InviteForm, MemberActions, RevokeInvitationButton } from "./team-forms";

export const metadata: Metadata = { title: "Equipe" };

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export default async function TeamPage({ params }: PageProps<"/app/[academySlug]/team">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const canManage = canManageTeam(membership.role);
  const [team, invitations] = await Promise.all([
    getTeam(academy.id),
    canManage ? getPendingInvitations(academy.id) : Promise.resolve([]),
  ]);
  const roles = assignableRoles(membership.role);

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
                      <Badge variant="secondary">{ROLE_LABELS[m.role]}</Badge>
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
