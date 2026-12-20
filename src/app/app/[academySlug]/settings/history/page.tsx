import { ArrowLeft, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { AuditFiltersForm } from "@/components/audit/audit-filters";
import { AuditTimeline } from "@/components/audit/audit-timeline";
import { auditHistoryPath, auditSummary } from "@/components/audit/view";
import { loadMoreAuditAction } from "@/features/audit/actions";
import { parseAuditFilters } from "@/lib/audit/domain";
import { requireAcademy } from "@/lib/data/academies";
import { listAuditActors, listAuditFeed } from "@/lib/data/audit";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Histórico de alterações" };

type Props = {
  params: Promise<{ academySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AuditHistoryPage({ params, searchParams }: Props) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const ctx = await requireAcademy(academySlug);
  const { academy, membership } = ctx;
  // Só o dono (D-S6-4). Para os outros papéis a página não existe (404); a RPC confere de novo.
  if (!can.seeAudit(membership.role)) notFound();

  const settings = await getAcademySettings(academy.id);
  const today = todayIn(settings.timezone);
  const parsed = parseAuditFilters(
    { from: sp.from, to: sp.to, person: sp.person, kind: sp.kind },
    today,
  );
  const filters = { from: parsed.from, to: parsed.to, actorId: parsed.actorId, kind: parsed.kind };
  // O histórico é o conteúdo da página: se falhar, a página mostra o erro (error.tsx).
  const [page, actors] = await Promise.all([listAuditFeed(ctx, filters), listAuditActors(ctx)]);
  const base = auditHistoryPath(academy.slug);
  const filtered = !parsed.isDefaultPeriod || parsed.actorId !== null || parsed.kind !== null;
  const summary = auditSummary(filters, actors);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={`/app/${academy.slug}/settings`}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Configurações
      </Link>

      <PageHeader
        title="Histórico de alterações"
        description="Quem mudou o quê na academia, e quando. Observações, motivos, telefones e outros dados pessoais aparecem só como alterados, sem o conteúdo."
      />

      <nav aria-label="Filtrar o histórico" className="grid min-w-0 gap-3">
        <AuditFiltersForm
          action={base}
          filters={filters}
          actors={actors}
          today={today}
          summary={summary}
          defaultPeriod={parsed.isDefaultPeriod}
        />
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-sm">
          <span>{summary}</span>
          {filtered ? (
            <Link
              href={base}
              className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            >
              Limpar filtros
            </Link>
          ) : null}
        </p>
        {parsed.rejected ? (
          <div
            role="status"
            className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
          >
            <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              Filtro inválido. Escolha datas até hoje, com o início antes do fim e no máximo um ano
              entre elas. Mostrando o que foi possível.
            </p>
          </div>
        ) : null}
      </nav>

      <AuditTimeline
        key={`${filters.from}|${filters.to}|${filters.actorId ?? ""}|${filters.kind ?? ""}`}
        initialEntries={page.entries}
        initialCursor={page.nextCursor}
        filters={filters}
        today={today}
        filtered={filtered}
        loadMore={loadMoreAuditAction.bind(null, academy.slug)}
      />
    </div>
  );
}
