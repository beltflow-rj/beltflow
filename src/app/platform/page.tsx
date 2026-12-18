import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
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
import { isPlatformAdmin, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { CreateAcademyForm } from "./create-academy-form";

export const metadata: Metadata = { title: "Plataforma" };

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export default async function PlatformPage() {
  await requireUser("/platform");
  if (!(await isPlatformAdmin())) notFound();

  // Somente metadados da academia (nome, slug, status). Dados privados não são expostos ao Super Admin.
  const supabase = await createClient();
  const { data: academies } = await supabase
    .from("academies")
    .select("id, name, slug, status, created_at")
    .order("created_at", { ascending: false });

  return (
    <AuthedShell nextPath="/platform">
      <h1 className="text-2xl font-bold">Plataforma</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        Área do Super Admin. Durante o piloto, academias são criadas aqui e o dono recebe um
        convite.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_3fr]">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Nova academia</h2>
            </CardTitle>
            <CardDescription>
              Cria a academia e gera um convite de dono vinculado ao e-mail informado.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateAcademyForm />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Academias</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {!academies?.length ? (
              <p className="text-muted-foreground text-sm">Nenhuma academia cadastrada.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Identificador</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Criada em</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {academies.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-medium">{a.name}</TableCell>
                      <TableCell className="font-mono text-xs">{a.slug}</TableCell>
                      <TableCell>
                        <Badge variant={a.status === "active" ? "secondary" : "destructive"}>
                          {a.status === "active" ? "Ativa" : "Suspensa"}
                        </Badge>
                      </TableCell>
                      <TableCell>{dateFormatter.format(new Date(a.created_at))}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AuthedShell>
  );
}
