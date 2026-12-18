import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isPlatformAdmin } from "@/lib/auth/session";
import { getMyAcademies } from "@/lib/data/academies";
import { ROLE_LABELS } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Minhas academias" };

export default async function AcademiesPage() {
  const academies = await getMyAcademies();
  const admin = await isPlatformAdmin();

  // Com um único vínculo, vai direto para a academia (menos toques).
  if (academies.length === 1 && !admin) redirect(`/app/${academies[0]!.slug}`);

  return (
    <AuthedShell nextPath="/app">
      <h1 className="text-2xl font-bold">Minhas academias</h1>
      {academies.length === 0 ? (
        <Card className="mt-6 max-w-xl">
          <CardHeader>
            <CardTitle>
              <h2>Você ainda não faz parte de nenhuma academia</h2>
            </CardTitle>
            <CardDescription>
              O acesso acontece por convite. Peça ao responsável pela sua academia um link de
              convite enviado para o e-mail desta conta.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {academies.map((a) => (
            <li key={a.id}>
              <Link
                href={`/app/${a.slug}`}
                className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Card className="h-full transition-colors hover:border-primary">
                  <CardHeader>
                    <CardTitle>
                      <h2>{a.name}</h2>
                    </CardTitle>
                    <CardDescription className="flex items-center gap-2">
                      <Badge variant="secondary">{ROLE_LABELS[a.role]}</Badge>
                      <span className="font-mono text-xs">/{a.slug}</span>
                    </CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AuthedShell>
  );
}
