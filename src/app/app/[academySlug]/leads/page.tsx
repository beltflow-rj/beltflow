import { CalendarCheck, ChevronLeft, ChevronRight, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ActionLink, PageHeader } from "@/components/app/page-header";
import { LinkPending } from "@/components/app/link-pending";
import { SectionCard } from "@/components/app/section-card";
import { LeadCard } from "@/components/leads/lead-card";
import {
  countLeads,
  LEAD_STAGE_FILTER_LABELS,
  LEAD_STAGES,
  leadPath,
  leadsPath,
  OPEN_STAGES,
  parseStageFilter,
} from "@/components/leads/view";
import { StudentsEmptyState } from "@/components/students/empty-state";
import { Button } from "@/components/ui/button";
import { addLeadEventAction } from "@/features/leads/actions";
import { requireAcademy } from "@/lib/data/academies";
import { countLeadsByStage, listLeads, listSpamLeads, listTrialsOn } from "@/lib/data/leads";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Interessados" };

/** Teto do ?page= da URL (como a lista de alunos). */
const MAX_PAGE = 100_000;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Pílula de filtro por etapa, com o contador ao lado. */
function StagePill({
  href,
  active,
  count,
  children,
}: {
  href: string;
  active: boolean;
  count: number;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full pr-2 pl-4 text-sm font-semibold transition-colors duration-150 outline-none focus-visible:ring-3",
        active
          ? "bg-brand text-primary-foreground shadow-[0_6px_16px_-8px_rgb(27_58_107/0.6)]"
          : "bg-card ring-border hover:bg-muted text-foreground ring-1",
      )}
    >
      {children}
      <span
        className={cn(
          "grid min-w-7 place-items-center rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums",
          active ? "bg-white/20" : "bg-muted",
        )}
      >
        {count}
      </span>
      <LinkPending />
    </Link>
  );
}

/**
 * Interessados (CRM, Sprint 07b): dono e admin (D-S7-11). No topo, as aulas experimentais de
 * hoje; depois as pílulas por etapa com o contador e a lista em cartões, cada um com "Ligar",
 * "Abrir WhatsApp" e "Registrar contato" (dois toques). A quarentena do formulário fica à parte,
 * só para o dono. Sem filtro, a lista mostra os que estão em andamento.
 */
export default async function LeadsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/leads">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  // Quem não vê o CRM não sabe que a página existe (404, sem revelar nada).
  if (!can.seeLeads(role)) notFound();

  const stage = parseStageFilter(sp.stage);
  const page = Math.min(MAX_PAGE, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));
  const { timezone } = await getAcademySettings(academy.id);
  const now = new Date();
  const today = todayIn(timezone, now);
  const seeSpam = can.deleteLead(role);

  const [result, counts, trials, spam] = await Promise.all([
    listLeads(academy.id, { stage, page }),
    countLeadsByStage(academy.id),
    listTrialsOn(academy.id, today),
    seeSpam ? listSpamLeads(academy.id) : Promise.resolve([]),
  ]);

  const base = leadsPath(academy.slug);
  const href = (next: { stage?: string; page?: string }) => {
    const usp = new URLSearchParams();
    if (next.stage) usp.set("stage", next.stage);
    if (next.page) usp.set("page", next.page);
    const s = usp.toString();
    return s ? `${base}?${s}` : base;
  };
  if (page > result.pages && result.pages >= 1) {
    redirect(href({ stage, page: result.pages > 1 ? String(result.pages) : undefined }));
  }

  const manage = can.manageLeads(role);
  const contactAction = (leadId: string) =>
    manage ? addLeadEventAction.bind(null, academy.slug, leadId) : undefined;
  const openCount = OPEN_STAGES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  const trialIds = new Set(trials.map((t) => t.id));

  return (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Interessados"
        description={
          openCount === 0 ? "Ninguém em andamento agora." : `${countLeads(openCount)} em andamento.`
        }
        action={manage ? <ActionLink href={`${base}/new`}>Novo interessado</ActionLink> : null}
      />

      {seeSpam && spam.length > 0 ? (
        <div
          role="status"
          className="bg-warning-soft/70 flex flex-wrap items-start justify-between gap-3 rounded-2xl px-4 py-1 sm:p-4"
        >
          {/* Celular: uma linha só, com o link. */}
          <p className="flex min-h-11 items-center gap-2 text-sm sm:hidden">
            <ShieldAlert className="text-warning size-5 shrink-0" aria-hidden />
            <span>
              <strong className="font-bold">
                {spam.length === 1 ? "1 pedido" : `${spam.length} pedidos`} em quarentena.
              </strong>{" "}
              <Link
                href={`${base}/quarantine`}
                className="text-action-ink inline-flex min-h-11 items-center font-bold underline underline-offset-4"
              >
                Revisar<span className="sr-only"> a quarentena</span>
              </Link>
            </span>
          </p>
          <p className="flex items-start gap-2 text-sm max-sm:hidden">
            <ShieldAlert className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
            <span>
              <strong className="font-bold">O formulário do site recebeu envios demais.</strong>{" "}
              {spam.length === 1
                ? "1 pedido ficou em quarentena"
                : `${spam.length} pedidos ficaram em quarentena`}
              , fora desta lista. Revise: libere os de verdade e descarte o resto. Sem revisão, eles
              somem em 7 dias.
            </span>
          </p>
          <Button
            asChild
            variant="outline"
            className="bg-card h-11 rounded-full px-4 max-sm:hidden"
          >
            <Link href={`${base}/quarantine`}>Revisar a quarentena</Link>
          </Button>
        </div>
      ) : null}

      {trials.length > 0 ? (
        <SectionCard
          icon={<CalendarCheck />}
          tone="green"
          title="Aulas experimentais de hoje"
          description={
            trials.length === 1
              ? "1 pessoa vem treinar hoje."
              : `${trials.length} pessoas vêm treinar hoje.`
          }
        >
          <ul className="grid gap-3 lg:grid-cols-2">
            {trials.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                href={leadPath(academy.slug, lead.id)}
                today={today}
                now={now}
                contactAction={contactAction(lead.id)}
              />
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <nav aria-label="Filtrar por etapa" className="relative -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <StagePill href={href({})} active={!stage} count={openCount}>
          Em andamento
        </StagePill>
        {LEAD_STAGES.map((s) => (
          <StagePill key={s} href={href({ stage: s })} active={stage === s} count={counts[s] ?? 0}>
            {LEAD_STAGE_FILTER_LABELS[s]}
          </StagePill>
        ))}
      </nav>

      {result.items.length === 0 ? (
        <StudentsEmptyState
          title={
            stage
              ? `Nenhum interessado em “${LEAD_STAGE_FILTER_LABELS[stage]}”.`
              : "Nenhum interessado em andamento."
          }
          description={
            stage
              ? "Escolha outra etapa ou veja os que estão em andamento."
              : manage
                ? "Quem pedir aula experimental pelo site aparece aqui. Quem chegar pela recepção, cadastre em “Novo interessado”."
                : "Quem pedir aula experimental pelo site aparece aqui."
          }
          action={
            stage ? (
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <Link href={base}>Ver os em andamento</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {result.items
            // Quem tem aula hoje já está no topo: sem repetir o cartão na primeira página.
            .filter((lead) => stage || page > 1 || !trialIds.has(lead.id))
            .map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                href={leadPath(academy.slug, lead.id)}
                today={today}
                now={now}
                contactAction={contactAction(lead.id)}
              />
            ))}
        </ul>
      )}

      {result.pages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={href({ stage, page: String(page - 1) })}>
                <ChevronLeft aria-hidden />
                Anterior
                <LinkPending />
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground text-sm tabular-nums">
            Página {page} de {result.pages}
          </span>
          {page < result.pages ? (
            <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
              <Link href={href({ stage, page: String(page + 1) })}>
                Próxima
                <ChevronRight aria-hidden />
                <LinkPending />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
