import { Award, Building2, CirclePause, Landmark, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthedShell } from "@/components/app/authed-shell";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { DegreeCertificatesToggle } from "@/components/certificates/degree-certificates-toggle";
import { StatusPill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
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
import { PLATFORM_ACADEMIES_PATH, platformSubscriptionPath } from "@/lib/billing/domain";
import { PLATFORM_CHAMPIONSHIPS_PATH } from "@/lib/championships/domain";
import { createClient } from "@/lib/supabase/server";

import { CreateAcademyForm } from "./create-academy-form";

export const metadata: Metadata = { title: "Plataforma" };

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Plataforma (Super Admin, design v2): os números das academias, a criação de uma academia nova, a
 * lista e o certificado nos graus. Mesmos dados e permissões de antes.
 */
export default async function PlatformPage() {
  await requireUser("/platform");
  if (!(await isPlatformAdmin())) notFound();

  // Somente metadados da academia (nome, slug, status e a opção de certificado nos graus). Dados
  // privados não são expostos ao Super Admin.
  const supabase = await createClient();
  const { data: academies } = await supabase
    .from("academies")
    .select("id, name, slug, status, created_at, degree_certificates")
    .order("created_at", { ascending: false });

  const list = academies ?? [];
  const active = list.filter((a) => a.status === "active").length;
  const suspended = list.length - active;
  const withDegreeCertificates = list.filter((a) => a.degree_certificates).length;
  const h2 = "text-xl font-extrabold tracking-[-0.02em]";

  return (
    <AuthedShell nextPath="/platform">
      <div className="grid gap-6 lg:gap-8">
        <PageHeader
          title="Plataforma"
          description="Área do Super Admin. Durante o piloto, academias são criadas aqui e o dono recebe um convite."
          action={
            <>
              {/* Assinaturas das academias (Sprint 09a): números, faturas e pagamentos. */}
              <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
                <Link href={PLATFORM_ACADEMIES_PATH}>
                  <Landmark aria-hidden />
                  Assinaturas
                </Link>
              </Button>
              {/* Catálogo de campeonatos (Sprint 08b): só a equipe BeltFlow. */}
              <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
                <Link href={PLATFORM_CHAMPIONSHIPS_PATH}>
                  <Trophy aria-hidden />
                  Catálogo de campeonatos
                </Link>
              </Button>
              <ActionLink href="#nova-academia">Nova academia</ActionLink>
            </>
          }
        />

        {list.length > 0 ? (
          <section aria-label="Números da plataforma" className="grid gap-4 sm:grid-cols-3">
            <StatCard
              title="Academias ativas"
              icon={<Building2 />}
              tone="navy"
              value={active}
              support={`de ${count(list.length, "academia cadastrada", "academias cadastradas")}`}
            />
            <StatCard title="Suspensas" icon={<CirclePause />} tone="amber" value={suspended} />
            <StatCard
              title="Certificado nos graus"
              icon={<Award />}
              tone="purple"
              value={withDegreeCertificates}
              support={
                withDegreeCertificates === 1
                  ? "academia com a opção ligada"
                  : "academias com a opção ligada"
              }
            />
          </section>
        ) : null}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card id="nova-academia" className="scroll-mt-24">
            <CardHeader>
              <CardTitle>
                <h2 className={h2}>Nova academia</h2>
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
                <h2 className={h2}>Academias</h2>
              </CardTitle>
              {list.length > 0 ? (
                <CardDescription>
                  {count(list.length, "academia", "academias")}, da mais nova para a mais antiga.
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {list.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nenhuma academia cadastrada.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Academia</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead>Site</TableHead>
                      <TableHead>Assinatura</TableHead>
                      <TableHead className="text-right">Criada em</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <InitialsAvatar name={a.name} />
                            <div className="grid min-w-0">
                              <span className="font-bold wrap-anywhere whitespace-normal">
                                {a.name}
                              </span>
                              <span className="text-muted-foreground font-mono text-xs wrap-anywhere">
                                {a.slug}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {a.status === "active" ? (
                            <StatusPill tone="active">Ativa</StatusPill>
                          ) : (
                            <StatusPill tone="danger">Suspensa</StatusPill>
                          )}
                        </TableCell>
                        <TableCell>
                          {/* Editor do conteúdo do site (D-S7-6): só a equipe BeltFlow. */}
                          <Link
                            href={`/platform/academies/${a.slug}/site`}
                            className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                          >
                            Editar site<span className="sr-only"> de {a.name}</span>
                          </Link>
                        </TableCell>
                        <TableCell>
                          {/* Plano, faturas e pagamentos da academia (Sprint 09a). */}
                          <Link
                            href={platformSubscriptionPath(a.slug)}
                            className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                          >
                            Ver assinatura<span className="sr-only"> de {a.name}</span>
                          </Link>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {dateFormatter.format(new Date(a.created_at))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>

        {list.length > 0 ? (
          <Card className="xl:max-w-3xl">
            <CardHeader>
              <CardTitle>
                <h2 className={h2}>Certificado nos graus</h2>
              </CardTitle>
              <CardDescription>
                Toda troca de faixa gera certificado. Ligue aqui para a academia que também quer
                certificado a cada grau.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-border/70 divide-y">
                {list.map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <InitialsAvatar name={a.name} className="size-9 text-xs" />
                      <span className="min-w-0 font-semibold wrap-anywhere">{a.name}</span>
                    </span>
                    <DegreeCertificatesToggle
                      academyId={a.id}
                      academyName={a.name}
                      enabled={a.degree_certificates}
                    />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AuthedShell>
  );
}
