import { TriangleAlert, UserPlus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { attendancePath } from "@/lib/classes/paths";
import { getAcademyAttendance, getStudentsOverview } from "@/lib/data/dashboard";
import { getFinanceSummary } from "@/lib/data/finance";
import { competenceMonth } from "@/lib/finance/domain";
import { financePath } from "@/lib/finance/paths";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";

import { attendanceCardView, dashboardCardsFor, financeCardView, studentsCardView } from "./model";

// Painel da academia no início (Sprint 05): dono, admin e financeiro. Cada card carrega e falha
// sozinho (Suspense + loadSection), como o card Graduação: um erro mostra "não foi possível
// carregar" naquele card, nunca um zero inventado. Cada número diz o período e leva à tela de
// onde vem. O papel é decidido no servidor (dashboardCardsFor), e o banco confere de novo.

type CardProps = { academyId: string; slug: string; role: AcademyRole };

function DashboardCardShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h3 className="text-lg">{title}</h3>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      {children}
    </Card>
  );
}

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild variant="outline" className="h-11 px-4">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function CardUnavailable({ what, link }: { what: string; link: ReactNode }) {
  return (
    <CardContent className="grid gap-3">
      <p className="text-muted-foreground flex items-start gap-2 text-sm">
        <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Não foi possível carregar {what} agora. Recarregue a página para tentar de novo.
        </span>
      </p>
      <div>{link}</div>
    </CardContent>
  );
}

function CardLoading({ title, what }: { title: string; what: string }) {
  return (
    <DashboardCardShell title={title}>
      <CardContent>
        <p className="text-muted-foreground text-sm" role="status">
          Carregando {what}…
        </p>
      </CardContent>
    </DashboardCardShell>
  );
}

// ---------------------------------------------------------------- mensalidades

async function FinanceDashboardCard({ academyId, slug }: CardProps) {
  const result = await loadSection(getFinanceSummary(academyId));
  if (!result.ok) {
    return (
      <DashboardCardShell title="Mensalidades">
        <CardUnavailable
          what="as mensalidades"
          link={<SourceLink href={financePath(slug)}>Ir para o Financeiro</SourceLink>}
        />
      </DashboardCardShell>
    );
  }
  const view = financeCardView(result.value);
  const href = financePath(slug, competenceMonth(result.value.competence));
  return (
    <DashboardCardShell
      title="Mensalidades"
      description={<>Mês de {view.period}. Fonte: mensalidades do Financeiro.</>}
    >
      <CardContent className="grid gap-4">
        {view.empty ? (
          <p className="text-muted-foreground text-sm">{view.emptyText}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {view.lines.map((line) => (
                <div key={line.key} className="min-w-0">
                  <dt className="text-muted-foreground text-sm">{line.label}</dt>
                  <dd className="text-xl font-bold break-words tabular-nums">{line.value}</dd>
                  {line.hint ? (
                    <dd className="text-muted-foreground text-xs">{line.hint}</dd>
                  ) : null}
                </div>
              ))}
            </dl>
            <div className="border-t pt-3">
              <p className="text-sm">
                <span className="text-muted-foreground">Inadimplência: </span>
                <span className="text-xl font-bold tabular-nums">{view.delinquency.value}</span>
              </p>
              <p className="text-muted-foreground text-xs">{view.delinquency.text}</p>
            </div>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <SourceLink href={href}>
            Ver mensalidades<span className="sr-only"> de {view.period}</span>
          </SourceLink>
          {/* Atalho para quem cobra: a lista do mês já filtrada nas vencidas. */}
          {result.value.overdueCount > 0 ? (
            <SourceLink href={`${href}&status=overdue`}>
              Ver vencidas<span className="sr-only"> de {view.period}</span>
            </SourceLink>
          ) : null}
        </div>
      </CardContent>
    </DashboardCardShell>
  );
}

// ---------------------------------------------------------------- alunos

async function StudentsDashboardCard({ academyId, slug, role }: CardProps) {
  const studentsHref = `/app/${slug}/students`;
  const result = await loadSection(getStudentsOverview(academyId));
  if (!result.ok) {
    return (
      <DashboardCardShell title="Alunos">
        <CardUnavailable
          what="os alunos"
          link={<SourceLink href={studentsHref}>Ver alunos</SourceLink>}
        />
      </DashboardCardShell>
    );
  }
  const view = studentsCardView(result.value);
  return (
    <DashboardCardShell title="Alunos" description="Fonte: cadastro de alunos, sem os arquivados.">
      <CardContent className="grid gap-3">
        <p>
          <span className="text-3xl font-bold tabular-nums">{view.active}</span>{" "}
          <span className="text-muted-foreground text-sm">{view.activeText}</span>
        </p>
        <ul className="text-muted-foreground grid gap-1 text-sm">
          <li>{view.experimentalText}</li>
          <li>{view.newText}</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <SourceLink href={`${studentsHref}?status=active`}>Ver alunos</SourceLink>
          {can.editStudents(role) ? (
            <Button asChild className="h-11 px-4">
              <Link href={`${studentsHref}/new`}>
                <UserPlus aria-hidden />
                Cadastrar aluno
              </Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </DashboardCardShell>
  );
}

// ---------------------------------------------------------------- frequência

async function AttendanceDashboardCard({ academyId, slug }: CardProps) {
  const result = await loadSection(getAcademyAttendance(academyId));
  if (!result.ok) {
    return (
      <DashboardCardShell title="Frequência média">
        <CardUnavailable
          what="a frequência"
          link={<SourceLink href={attendancePath(slug)}>Ir para a Chamada</SourceLink>}
        />
      </DashboardCardShell>
    );
  }
  const view = attendanceCardView(result.value);
  return (
    <DashboardCardShell
      title="Frequência média"
      description={<>{view.period}. Fonte: chamadas registradas.</>}
    >
      <CardContent className="grid gap-3">
        {view.value === null ? null : (
          <p className="text-3xl font-bold tabular-nums">{view.value}</p>
        )}
        <p className="text-muted-foreground text-sm">{view.text}</p>
        <div>
          <SourceLink href={attendancePath(slug)}>Ir para a Chamada</SourceLink>
        </div>
      </CardContent>
    </DashboardCardShell>
  );
}

// ---------------------------------------------------------------- seção

/**
 * Painel da academia. Não renderiza nada para quem não tem painel (o professor): a página também
 * só o monta para can.seeFinance, mas a decisão fica aqui de novo, no servidor.
 */
export function AcademyDashboard(props: CardProps) {
  const cards = dashboardCardsFor(props.role);
  if (!cards.finance && !cards.students && !cards.attendance) return null;
  return (
    <section aria-labelledby="painel-da-academia" className="grid gap-4">
      <h2 id="painel-da-academia" className="text-xl">
        Painel da academia
      </h2>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.finance ? (
          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
            <Suspense fallback={<CardLoading title="Mensalidades" what="as mensalidades" />}>
              <FinanceDashboardCard {...props} />
            </Suspense>
          </div>
        ) : null}
        {cards.students ? (
          <Suspense fallback={<CardLoading title="Alunos" what="os alunos" />}>
            <StudentsDashboardCard {...props} />
          </Suspense>
        ) : null}
        {cards.attendance ? (
          <Suspense fallback={<CardLoading title="Frequência média" what="a frequência" />}>
            <AttendanceDashboardCard {...props} />
          </Suspense>
        ) : null}
      </div>
    </section>
  );
}
