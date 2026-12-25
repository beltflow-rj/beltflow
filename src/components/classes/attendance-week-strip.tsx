import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { cn } from "@/lib/utils";

/** Um dia da faixa (weekStripDays, em attendance/day-view.ts). */
type StripDay = {
  date: string;
  label: string;
  day: string;
  longLabel: string | null;
  current: boolean;
};

/**
 * Faixa da semana da tela Frequência (design v2, referência da chamada): os últimos 7 dias, o dia
 * mostrado em azul-marinho cheio. "Hoje" e "Ontem" têm esse nome (o número fica só à vista); os
 * outros dias são lidos por extenso ("quarta-feira, 16 de dezembro"). Cada dia é um link de 56 px de
 * altura; sete cabem lado a lado, iguais, com 44 px de largura em 375 px. Em 320 px, "Ontem" fica
 * mais largo que os outros, e nenhum nome é cortado; com a letra ampliada, a faixa quebra de linha.
 */
export function AttendanceWeekStrip({
  days,
  hrefFor,
}: {
  days: readonly StripDay[];
  hrefFor: (date: string) => string;
}) {
  return (
    <ol className="flex flex-wrap gap-1">
      {days.map((day) => (
        // Larguras iguais, sem nenhuma ficar menor que o próprio texto.
        <li key={day.date} className="flex-1">
          <Link
            href={hrefFor(day.date)}
            aria-current={day.current ? "page" : undefined}
            className={cn(
              "focus-visible:ring-ring/50 ease-brand flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-2 transition-[background-color,color,transform] duration-150 outline-none focus-visible:ring-3 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
              day.current
                ? "bg-brand text-primary-foreground shadow-[0_10px_22px_-14px_rgb(15_37_72/0.9)]"
                : "text-foreground hover:bg-muted",
            )}
          >
            <span
              className={cn(
                "text-xs font-semibold whitespace-nowrap",
                day.current ? "text-primary-foreground/85" : "text-muted-foreground",
              )}
            >
              {day.longLabel ? <span aria-hidden>{day.label}</span> : day.label}
            </span>
            <span aria-hidden className="text-lg leading-6 font-extrabold tabular-nums">
              {day.day}
            </span>
            {day.longLabel ? <span className="sr-only">{day.longLabel}</span> : null}
            <LinkPending />
          </Link>
        </li>
      ))}
    </ol>
  );
}
