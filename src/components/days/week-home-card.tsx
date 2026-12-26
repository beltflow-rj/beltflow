import { ArrowRight, CalendarRange, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LinkPending } from "@/components/app/link-pending";
import { SectionCard } from "@/components/app/section-card";
import { Button } from "@/components/ui/button";
import { getCashTotals } from "@/lib/data/cash";
import { getWeekNumbers, listAbsentAll } from "@/lib/data/week";
import { rangeText, weekPath } from "@/lib/days/domain";
import { formatBRL } from "@/lib/finance/money";
import { loadSection } from "@/lib/sections";

import { absentAllText, rateText, weekRanges } from "./week-view";

type Props = {
  academyId: string;
  slug: string;
  today: string;
  /** Só as aulas dele, para o professor. */
  instructorId: string | null;
  /** Quem vê o Financeiro (can.seeFinance): os outros nem recebem a leitura. */
  money: boolean;
};

function Shell({ slug, today, children }: Pick<Props, "slug" | "today"> & { children: ReactNode }) {
  const { from, to } = weekRanges(today).current;
  return (
    <SectionCard
      icon={<CalendarRange />}
      title="Sua semana"
      description={`Os últimos 7 dias, ${rangeText(from, to)}.`}
      contentClassName="grid gap-4"
    >
      {children}
      <Button asChild variant="outline" className="h-11 w-fit rounded-full px-4">
        <Link href={weekPath(slug)}>
          Ver a semana
          <ArrowRight aria-hidden />
          <LinkPending />
        </Link>
      </Button>
    </SectionCard>
  );
}

function WeekNumber({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-xl font-extrabold tracking-[-0.02em] tabular-nums">{children}</dd>
    </div>
  );
}

/** "Sua semana" na Visão geral (Sprint 19b): os números de agora e o caminho para a tela. Carrega e falha sozinho. */
export async function WeekHomeCard({ academyId, slug, today, instructorId, money }: Props) {
  const { current } = weekRanges(today);
  const result = await loadSection(
    Promise.all([
      getWeekNumbers(academyId, current, { instructorId }),
      listAbsentAll(academyId, current, { instructorId }),
      money ? getCashTotals(academyId, current) : null,
    ]),
  );
  if (!result.ok)
    return (
      <Shell slug={slug} today={today}>
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          Não foi possível carregar a semana agora. Recarregue a página para tentar de novo.
        </p>
      </Shell>
    );
  const [{ lessons, rate }, absent, received] = result.value;
  return (
    <Shell slug={slug} today={today}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
        <WeekNumber label="Aulas dadas">{lessons}</WeekNumber>
        <WeekNumber label="Presença">{rateText(rate)}</WeekNumber>
        {received === null ? null : (
          <WeekNumber label="Entrou">{formatBRL(received.cents)}</WeekNumber>
        )}
      </dl>
      <p className="text-sm text-pretty">{absentAllText(absent)}</p>
    </Shell>
  );
}

/** Enquanto o cartão carrega (Suspense): o mesmo título, sem números inventados. */
export function WeekHomeCardLoading({ slug, today }: Pick<Props, "slug" | "today">) {
  return (
    <Shell slug={slug} today={today}>
      <p className="text-muted-foreground text-sm" role="status">
        Carregando a semana…
      </p>
    </Shell>
  );
}
