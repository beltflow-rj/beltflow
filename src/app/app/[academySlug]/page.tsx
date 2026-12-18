import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { countStudents } from "@/lib/data/students";
import { can, canManageTeam, ROLE_LABELS } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Início" };

export default async function AcademyHomePage({ params }: PageProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const [team, activeStudents, experimentalStudents] = await Promise.all([
    getTeam(academy.id),
    countStudents(academy.id, "active"),
    countStudents(academy.id, "experimental"),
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
  );
}
