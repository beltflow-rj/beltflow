import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { NoPortalAccessNotice, PendingLinkNotice } from "@/components/portal/portal-empty";
import { PortalShell } from "@/components/portal/portal-shell";
import { portalPath, portalRoleLabel, WELCOME_PARAM } from "@/components/portal/view";
import { Card } from "@/components/ui/card";
import { getPortalAccount, groupByAcademy } from "@/lib/auth/portal";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Portal" };

/**
 * Entrada do portal: as academias e os alunos que a conta vê (portal_contexts). Com um só aluno,
 * vai direto para o Início dele. Sem nenhum: responsável à espera, a explicação de que a academia
 * ainda precisa conferir o vínculo; sem nada (acesso revogado), um aviso neutro.
 */
export default async function PortalIndexPage({ searchParams }: PageProps<"/portal">) {
  const user = await requireUser("/portal");
  const welcome = (await searchParams)[WELCOME_PARAM] === "1";
  const { contexts, pendingAcademies } = await getPortalAccount();
  const only = contexts.length === 1 && pendingAcademies.length === 0 ? contexts[0] : undefined;
  // Logo depois do aceite (`?bem-vindo=1`), o aviso vai junto para o Início do aluno.
  if (only) redirect(`${portalPath(only.academySlug)}${welcome ? `?${WELCOME_PARAM}=1` : ""}`);

  const academies = groupByAcademy(contexts);
  const pendingSlugs = new Set(pendingAcademies.map((academy) => academy.slug));
  // Onde a conta já vê alguém, o que falta conferir é outro aluno, e a frase vai no cartão da academia.
  const onlyPending = pendingAcademies.filter(
    ({ slug }) => !academies.some((a) => a.slug === slug),
  );
  // Sem ninguém à vista e sem nada a conferir (a avó sem a marca de responsável legal), o aviso do aceite não promete
  // confirmação nenhuma: o cartão embaixo dele diz o que fazer.
  const pendingText =
    pendingAcademies.length > 0
      ? "Pronto, convite aceito. Falta só a academia confirmar o vínculo, como explicado abaixo."
      : "Convite aceito.";
  const accountName = user.fullName || user.email;
  return (
    <PortalShell
      accountName={accountName}
      accountRole={portalRoleLabel(contexts.map((c) => c.relation))}
      welcomeText={academies.length === 0 ? pendingText : undefined}
    >
      {academies.length === 0 && pendingAcademies.length === 0 ? (
        <NoPortalAccessNotice />
      ) : academies.length === 0 ? (
        <PendingLinkNotice
          academyName={pendingAcademies.length === 1 ? pendingAcademies[0]?.name : undefined}
        />
      ) : (
        <div className="mx-auto grid max-w-3xl gap-6">
          <PageHeader
            title="Escolha quem acompanhar"
            description="Os alunos que você acompanha, em cada academia."
          />
          {academies.map((academy) => (
            <Card key={academy.slug} className="gap-3 px-5 sm:px-6">
              <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em] break-words">
                {academy.name}
              </h2>
              <ul className="divide-border/80 grid divide-y">
                {academy.students.map((student) => (
                  <li key={student.studentId}>
                    <Link
                      href={portalPath(
                        academy.slug,
                        "",
                        academy.students.length > 1 ? student.studentId : null,
                      )}
                      className="hover:bg-muted focus-visible:ring-ring/50 -mx-2 flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 transition-colors duration-150 outline-none focus-visible:ring-3"
                    >
                      <InitialsAvatar name={student.studentName} tone="brand" />
                      <span className="grid min-w-0 flex-1">
                        <span className="font-bold break-words">{student.studentName}</span>
                        <span className="text-muted-foreground text-sm">
                          {student.relation === "self" ? "Você" : "Você é o responsável"}
                        </span>
                      </span>
                      <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden />
                      <LinkPending />
                    </Link>
                  </li>
                ))}
              </ul>
              {pendingSlugs.has(academy.slug) ? (
                <p className="border-border/80 text-muted-foreground border-t pt-3 text-sm text-pretty">
                  Há mais um aluno ligado ao seu cadastro, esperando a academia conferir. Se você
                  não espera ver mais ninguém, avise a academia.
                </p>
              ) : null}
            </Card>
          ))}
          {onlyPending.map((academy) => (
            <Card key={`pending-${academy.slug}`} className="gap-2 px-5 sm:px-6">
              <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em] break-words">
                {academy.name}
              </h2>
              <p className="text-muted-foreground text-sm text-pretty">
                A academia ainda precisa confirmar o seu vínculo de responsável. Depois da
                confirmação, o aluno aparece aqui.
              </p>
            </Card>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
