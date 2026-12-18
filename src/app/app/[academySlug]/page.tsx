import type { Metadata } from "next";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getTeam, requireAcademy } from "@/lib/data/academies";
import { canManageTeam, ROLE_LABELS } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Início" };

export default async function AcademyHomePage({ params }: PageProps<"/app/[academySlug]">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  const team = await getTeam(academy.id);
  const firstName = user.fullName.split(" ")[0] || "";

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold">Olá{firstName ? `, ${firstName}` : ""}</h1>
        <p className="text-muted-foreground mt-1 flex items-center gap-2 text-sm">
          Seu papel: <Badge variant="secondary">{ROLE_LABELS[membership.role]}</Badge>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                <h2>Próximo passo: convide sua equipe</h2>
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
