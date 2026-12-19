import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { DaySlotSummary } from "@/components/classes/day-slot-card";
import { AcademyDashboard } from "@/components/finance/dashboard/dashboard-cards";
import { hasDashboard } from "@/components/finance/dashboard/model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { todayIn } from "@/lib/classes/domain";
import { attendancePath } from "@/lib/classes/paths";
import { pickHomeSlots } from "@/lib/classes/slots";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { type DaySlot, listDaySlots } from "@/lib/data/attendance";
import { countStudents, getAcademySettings } from "@/lib/data/students";
import { type AcademyRole, can, canManageTeam, ROLE_LABELS } from "@/lib/permissions/roles";

import { formatWeekdayDate } from "./attendance/day-view";
import { GraduationHomeCard, GraduationHomeCardLoading } from "./graduation/home-card";

export const metadata: Metadata = { title: "Início" };

/** Quantas aulas de hoje o card "Chamadas de hoje" mostra (as demais ficam na tela Chamada). */
const HOME_SLOTS = 4;

/** Aulas de hoje no fuso da academia, com a ação de cada uma para o papel. */
async function todaySlots(
  academyId: string,
  role: AcademyRole,
): Promise<{ date: string; slots: DaySlot[]; shown: DaySlot[] }> {
  const { timezone } = await getAcademySettings(academyId);
  const now = new Date();
  const date = todayIn(timezone, now);
  const { slots } = await listDaySlots(academyId, timezone, date, { role, now });
  // No card, primeiro o que pede ação agora (chamada aberta, aula acontecendo ou por vir); as
  // aulas que já passaram ficam para o "Ver todas" quando não cabem.
  return { date, slots, shown: pickHomeSlots(slots, now, HOME_SLOTS) };
}

export default async function AcademyHomePage({ params }: PageProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  // Painel da academia (Sprint 05): dono, admin e financeiro. Decidido aqui, no servidor; com o
  // painel, o card "Alunos" dele substitui o "Alunos ativos" de baixo. O professor fica com o
  // início de antes.
  const dashboard = hasDashboard(membership.role);
  const [team, activeStudents, experimentalStudents, today] = await Promise.all([
    getTeam(academy.id),
    dashboard ? 0 : countStudents(academy.id, "active"),
    dashboard ? 0 : countStudents(academy.id, "experimental"),
    todaySlots(academy.id, membership.role),
  ]);
  const firstName = user.fullName.split(" ")[0] || "";
  const studentsHref = `/app/${academy.slug}/students`;

  return (
    <div className="mt-2 grid gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Olá{firstName ? `, ${firstName}` : ""}</h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
            Seu papel: <Badge variant="secondary">{ROLE_LABELS[membership.role]}</Badge>
          </p>
        </div>
      </div>

      {dashboard ? (
        <AcademyDashboard academyId={academy.id} slug={academy.slug} role={membership.role} />
      ) : null}

      {/* items-start: um card curto não estica até a altura do "Chamadas de hoje". No computador, os
          outros cards formam uma coluna ao lado das chamadas (sem um card sozinho embaixo delas);
          no tablet, ficam lado a lado abaixo; no celular, um embaixo do outro. */}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Coluna principal: as chamadas de hoje e, embaixo, a graduação. Alunos e equipe ficam na
            coluna ao lado, um embaixo do outro. */}
        <div className="grid min-w-0 content-start gap-4 sm:col-span-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>
                <h2 className="text-lg">Chamadas de hoje</h2>
              </CardTitle>
              <CardDescription>{formatWeekdayDate(today.date)}</CardDescription>
            </CardHeader>
            <CardContent>
              {today.slots.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nenhuma aula na grade para hoje.</p>
              ) : (
                <ul className="divide-y">
                  {today.shown.map((slot) => (
                    <DaySlotSummary key={slot.key} slug={academy.slug} slot={slot} />
                  ))}
                </ul>
              )}
            </CardContent>
            <CardContent>
              <Button asChild variant="outline" className="h-11 px-4">
                <Link href={attendancePath(academy.slug)}>
                  {today.slots.length === 0 ? (
                    "Ir para a Chamada"
                  ) : (
                    <>
                      Ver todas<span className="sr-only"> as aulas de hoje</span>
                      {today.slots.length > HOME_SLOTS ? ` (${today.slots.length})` : null}
                    </>
                  )}
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* Graduação: carrega e falha sozinha (Suspense + loadSection), sem segurar o início. */}
          {can.seeGraduation(membership.role) ? (
            <Suspense fallback={<GraduationHomeCardLoading />}>
              <GraduationHomeCard academyId={academy.id} slug={academy.slug} />
            </Suspense>
          ) : null}
        </div>

        <div className="grid min-w-0 content-start gap-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-1 lg:grid-cols-1">
          {dashboard ? null : (
            <Card>
              <CardHeader>
                <CardDescription>Alunos ativos</CardDescription>
                <CardTitle>
                  <p className="text-3xl font-bold">{activeStudents}</p>
                </CardTitle>
                {experimentalStudents > 0 ? (
                  <p className="text-muted-foreground text-sm">
                    {experimentalStudents} em período experimental
                  </p>
                ) : null}
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button asChild variant="outline" className="h-10">
                  <Link href={`${studentsHref}?status=active`}>Ver alunos</Link>
                </Button>
                {can.editStudents(membership.role) ? (
                  <Button asChild className="h-10">
                    <Link href={`${studentsHref}/new`}>
                      <UserPlus aria-hidden />
                      Cadastrar aluno
                    </Link>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardDescription>Equipe ativa</CardDescription>
              <CardTitle>
                <p className="text-3xl font-bold">
                  {team.filter((m) => m.status === "active").length}
                </p>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="h-10">
                <Link href={`/app/${academy.slug}/team`}>Ver equipe</Link>
              </Button>
            </CardContent>
          </Card>

          {canManageTeam(membership.role) && team.length === 1 ? (
            <Card className="border-primary/40">
              <CardHeader>
                <CardTitle>
                  <h2 className="text-lg">Próximo passo: convide sua equipe</h2>
                </CardTitle>
                <CardDescription>
                  Gere um link de convite para professores, administradores e financeiro.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild className="h-10">
                  <Link href={`/app/${academy.slug}/team`}>Convidar</Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
