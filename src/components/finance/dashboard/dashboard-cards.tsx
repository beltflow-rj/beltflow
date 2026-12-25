import { ChevronDown, ListChecks, TriangleAlert, UserPlus, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { StatCard, type StatTone } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { attendancePath } from "@/lib/classes/paths";
import { getAcademyAttendance, getStudentsOverview } from "@/lib/data/dashboard";
import { getFinanceSummary } from "@/lib/data/finance";
import { competenceMonth } from "@/lib/finance/domain";
import { financePath } from "@/lib/finance/paths";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";

import {
  attendanceCardView,
  dashboardCardsFor,
  financeCardView,
  formatPercent,
  studentsCardView,
} from "./model";

// Painel da academia no início (Sprint 05): dono, admin e financeiro. Cada card carrega e falha
// sozinho (Suspense + loadSection), como o card Graduação: um erro mostra "não foi possível
// carregar" naquele card, nunca um zero inventado. Cada número diz o período e leva à tela de
// onde vem. O papel é decidido no servidor (dashboardCardsFor), e o banco confere de novo.

type CardProps = { academyId: string; slug: string; role: AcademyRole };

/** Ícone e tom de cada card do painel (design v2: quadradinho colorido). */
const CARD_LOOK: Record<string, { icon: ReactNode; tone: StatTone }> = {
  Mensalidades: { icon: <Wallet />, tone: "orange" },
  Alunos: { icon: <Users />, tone: "navy" },
  "Frequência média": { icon: <ListChecks />, tone: "green" },
};

function DashboardCardShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const look = CARD_LOOK[title] ?? { icon: <Users />, tone: "navy" as const };
  return (
    <StatCard
      title={title}
      icon={look.icon}
      tone={look.tone}
      description={description}
      className="h-full"
    >
      {children}
    </StatCard>
  );
}

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild variant="outline" className="h-11 rounded-full px-4">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function CardUnavailable({ what, link }: { what: string; link: ReactNode }) {
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground flex items-start gap-2 text-sm">
        <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Não foi possível carregar {what} agora. Recarregue a página para tentar de novo.
        </span>
      </p>
      <div>{link}</div>
    </div>
  );
}

function CardLoading({ title, what }: { title: string; what: string }) {
  return (
    <DashboardCardShell title={title}>
      <p className="text-muted-foreground text-sm" role="status">
        Carregando {what}…
      </p>
    </DashboardCardShell>
  );
}

/**
 * Detalhes do card, fechados por padrão (design v2: o card mostra só o número e uma linha de
 * apoio). É um <details> nativo: abre e fecha pelo teclado e pelo leitor de tela, sem JavaScript.
 */
function CardDetails({ children, label = "Detalhes" }: { children: ReactNode; label?: string }) {
  return (
    <details className="group/details -mx-2 text-sm">
      <summary className="text-muted-foreground hover:text-foreground flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-full px-2 font-semibold transition-colors [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden
          className="size-4 transition-transform duration-200 ease-(--ease-brand) group-open/details:rotate-180 motion-reduce:transition-none"
        />
        {label}
      </summary>
      <div className="grid gap-3 px-2 pt-1 pb-1">{children}</div>
    </details>
  );
}

/** Fonte e período do número, pequeno, no pé do card (obrigatório em todo número do painel). */
function SourceNote({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-xs leading-5">{children}</p>;
}

/** Barra fina do recebido sobre o previsto (decorativa: o percentual está escrito ao lado). */
function ProgressBar({ percent }: { percent: number }) {
  const width = Math.min(100, Math.max(0, percent));
  return (
    <span aria-hidden className="bg-muted block h-2 overflow-hidden rounded-full">
      <span className="bg-success block h-full rounded-full" style={{ width: `${width}%` }} />
    </span>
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
  const received = view.lines.find((line) => line.key === "received");
  const others = view.lines.filter((line) => line.key !== "received");
  const { expectedCents, receivedCents } = result.value;
  const receivedPercent = expectedCents > 0 ? (receivedCents * 100) / expectedCents : null;
  return (
    <StatCard
      title="Mensalidades"
      icon={<Wallet />}
      tone="orange"
      className="h-full"
      valueLabel={view.empty ? undefined : received?.label}
      value={view.empty ? undefined : received?.value}
      support={
        view.empty ? (
          view.emptyText
        ) : receivedPercent !== null ? (
          <span className="grid gap-2">
            <span>{formatPercent(receivedPercent)} do previsto</span>
            <ProgressBar percent={receivedPercent} />
          </span>
        ) : undefined
      }
      actions={
        <>
          <SourceLink href={href}>
            Ver mensalidades<span className="sr-only"> de {view.period}</span>
          </SourceLink>
          {/* Atalho para quem cobra: a lista do mês já filtrada nas vencidas. */}
          {result.value.overdueCount > 0 ? (
            <SourceLink href={`${href}&status=overdue`}>
              Ver vencidas<span className="sr-only"> de {view.period}</span>
            </SourceLink>
          ) : null}
        </>
      }
    >
      {view.empty ? null : (
        <CardDetails>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {others.map((line) => (
              <div key={line.key} className="min-w-0">
                <dt className="text-muted-foreground text-[0.8125rem]">{line.label}</dt>
                <dd className="text-base font-bold break-words tabular-nums">{line.value}</dd>
                {line.hint ? <dd className="text-muted-foreground text-xs">{line.hint}</dd> : null}
              </div>
            ))}
          </dl>
          <div>
            <p>
              <span className="text-muted-foreground">Inadimplência: </span>
              <span className="text-base font-bold tabular-nums">{view.delinquency.value}</span>
            </p>
            <p className="text-muted-foreground text-xs">{view.delinquency.text}</p>
          </div>
        </CardDetails>
      )}
      <SourceNote>Mês de {view.period}. Fonte: mensalidades do Financeiro.</SourceNote>
    </StatCard>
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
    <StatCard
      title="Alunos"
      icon={<Users />}
      tone="navy"
      className="h-full"
      value={view.active}
      unit={view.activeText}
      support={view.experimentalText}
      actions={
        <>
          <SourceLink href={`${studentsHref}?status=active`}>Ver alunos</SourceLink>
          {can.editStudents(role) ? (
            <WritableOnly>
              <Button asChild className="h-11 rounded-full px-4">
                <Link href={`${studentsHref}/new`}>
                  <UserPlus aria-hidden />
                  Novo aluno
                </Link>
              </Button>
            </WritableOnly>
          ) : null}
        </>
      }
    >
      <CardDetails>
        <p>{view.newText}</p>
      </CardDetails>
      <SourceNote>Fonte: cadastro de alunos, sem os arquivados.</SourceNote>
    </StatCard>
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
          link={<SourceLink href={attendancePath(slug)}>Ir para a Frequência</SourceLink>}
        />
      </DashboardCardShell>
    );
  }
  const view = attendanceCardView(result.value);
  return (
    <StatCard
      title="Frequência média"
      icon={<ListChecks />}
      tone="green"
      className="h-full"
      value={view.value ?? undefined}
      support={view.value === null ? view.text : "Presenças nos últimos 30 dias"}
      actions={<SourceLink href={attendancePath(slug)}>Ir para a Frequência</SourceLink>}
    >
      {view.value === null ? null : (
        <CardDetails label="Como é calculada">
          <p>{view.text}</p>
        </CardDetails>
      )}
      <SourceNote>{view.period}. Fonte: chamadas registradas.</SourceNote>
    </StatCard>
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
      <h2 id="painel-da-academia" className="text-xl font-extrabold tracking-[-0.02em]">
        Painel da academia
      </h2>
      {/* No computador, três lado a lado, da mesma altura (os detalhes ficam fechados); no
          tablet, dois, e as mensalidades na linha de baixo, com a largura toda. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
        {cards.finance ? (
          <div className="grid min-w-0 sm:col-span-2 xl:col-span-1">
            <Suspense fallback={<CardLoading title="Mensalidades" what="as mensalidades" />}>
              <FinanceDashboardCard {...props} />
            </Suspense>
          </div>
        ) : null}
      </div>
    </section>
  );
}
