import { ArrowRight, GraduationCap, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthedShell } from "@/components/app/authed-shell";
import { Beltinho } from "@/components/app/beltinho";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { hasPortalAccess } from "@/lib/auth/portal";
import { checkPlatformAdmin } from "@/lib/auth/session";
import { getMyAcademies } from "@/lib/data/academies";
import { ROLE_LABELS } from "@/lib/permissions/roles";
import { salesPageHref } from "@/lib/sales/gate";

export const metadata: Metadata = { title: "Minhas academias" };

/**
 * Minhas academias (design v2): um cartão por academia, com as iniciais, o nome e o papel, que leva
 * ao painel dela. Sem academia, o Beltinho em dúvida explica que o acesso é por convite.
 */
export default async function AcademiesPage() {
  const [academies, admin, portal] = await Promise.all([
    getMyAcademies(),
    checkPlatformAdmin(),
    hasPortalAccess(),
  ]);

  // Destino depois do login (Sprint 07a, plano 3.1, item 5): quem só tem o portal (aluno ou
  // responsável, sem vínculo de equipe) vai para /portal; quem tem os dois escolhe aqui.
  if (academies.length === 0 && !admin && portal) redirect("/portal");
  // Com um único vínculo (e sem portal), vai direto para a academia (menos toques).
  if (academies.length === 1 && !admin && !portal) redirect(`/app/${academies[0]!.slug}`);

  // Quem criou a conta por conta própria pode ser dono de academia: com a venda no ar, tem com quem falar.
  const salesHref = admin ? null : salesPageHref();

  return (
    <AuthedShell nextPath="/app">
      <div className="grid gap-6 lg:gap-8">
        <PageHeader
          title="Minhas academias"
          description={
            academies.length > 0 ? "Escolha a academia para abrir o painel dela." : undefined
          }
        />
        {academies.length === 0 ? (
          <Card className="max-w-3xl px-6 py-8 sm:px-10">
            <div className="grid items-center gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-8">
              <Beltinho
                pose="duvida"
                decorative
                small
                className="justify-self-center [--beltinho-size:8rem] sm:[--beltinho-size:10rem]"
              />
              <div className="grid gap-3 text-center sm:text-left">
                <h2 className="text-xl font-extrabold tracking-[-0.02em] text-balance">
                  Você ainda não faz parte de nenhuma academia
                </h2>
                <p className="text-muted-foreground text-base text-pretty">
                  O acesso acontece por convite. Peça ao responsável pela sua academia um link de
                  convite feito para o e-mail desta conta.
                </p>
                {admin || portal ? (
                  <div className="mt-1 flex flex-wrap justify-center gap-3 sm:justify-start">
                    {admin ? (
                      <Button asChild className="h-11 rounded-full px-5">
                        <Link href="/platform">
                          <ShieldCheck aria-hidden />
                          Abrir a Plataforma
                        </Link>
                      </Button>
                    ) : null}
                    {portal ? (
                      <Button asChild variant="outline" className="h-11 rounded-full px-5">
                        <Link href="/portal">
                          <GraduationCap aria-hidden />
                          Abrir o portal do aluno
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {salesHref ? (
                  <a
                    href={salesHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center justify-center rounded-md font-bold underline underline-offset-4 outline-none focus-visible:ring-3 sm:justify-start"
                  >
                    Quero conhecer o BeltFlow para a minha academia
                    <span className="sr-only"> (abre o WhatsApp)</span>
                  </a>
                ) : null}
              </div>
            </div>
          </Card>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {academies.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/app/${a.slug}`}
                  className="group/academy focus-visible:ring-ring/50 block h-full rounded-(--radius-card) outline-none focus-visible:ring-3"
                >
                  <Card className="group-hover/academy:shadow-raised h-full flex-row items-center gap-4 px-5 transition-[box-shadow,transform] duration-150 ease-(--ease-brand) motion-safe:group-active/academy:scale-[0.99] sm:px-6">
                    <InitialsAvatar name={a.name} tone="brand" className="size-12 text-base" />
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <h2 className="text-base font-bold break-words">{a.name}</h2>
                      <p className="text-muted-foreground text-sm">{ROLE_LABELS[a.role]}</p>
                    </div>
                    <span
                      aria-hidden
                      className="bg-brand-soft text-brand grid size-10 shrink-0 place-items-center rounded-full transition-transform duration-150 ease-(--ease-brand) group-hover/academy:translate-x-0.5"
                    >
                      <ArrowRight className="size-[1.125rem]" />
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
            {portal ? (
              <li>
                <Link
                  href="/portal"
                  className="group/academy focus-visible:ring-ring/50 block h-full rounded-(--radius-card) outline-none focus-visible:ring-3"
                >
                  <Card className="group-hover/academy:shadow-raised h-full flex-row items-center gap-4 px-5 transition-[box-shadow,transform] duration-150 ease-(--ease-brand) motion-safe:group-active/academy:scale-[0.99] sm:px-6">
                    <span
                      aria-hidden
                      className="bg-brand-soft text-brand grid size-12 shrink-0 place-items-center rounded-full"
                    >
                      <GraduationCap className="size-6" />
                    </span>
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <h2 className="text-base font-bold break-words">Portal do aluno</h2>
                      <p className="text-muted-foreground text-sm">
                        Seus treinos ou os dos seus filhos
                      </p>
                    </div>
                    <span
                      aria-hidden
                      className="bg-brand-soft text-brand grid size-10 shrink-0 place-items-center rounded-full transition-transform duration-150 ease-(--ease-brand) group-hover/academy:translate-x-0.5"
                    >
                      <ArrowRight className="size-[1.125rem]" />
                    </span>
                  </Card>
                </Link>
              </li>
            ) : null}
          </ul>
        )}
      </div>
    </AuthedShell>
  );
}
