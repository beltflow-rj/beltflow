import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

import { addMonths, monthTitle } from "./view";

/**
 * Mês anterior e seguinte da página Resultados. O mês de hoje é o último (o futuro não tem
 * número): sem "Próximo" nele. `hrefFor` monta o endereço de cada mês.
 */
export function MonthNav({
  month,
  current,
  oldest,
  hrefFor,
}: {
  month: string;
  current: string;
  oldest: string;
  hrefFor: (month: string) => string;
}) {
  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);
  return (
    <nav aria-label="Escolher o mês" className="flex items-center justify-between gap-3">
      {month > oldest ? (
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={hrefFor(prev)}>
            <ChevronLeft aria-hidden />
            <span className="max-sm:sr-only">{monthTitle(prev)}</span>
            <span className="sm:hidden">Anterior</span>
          </Link>
        </Button>
      ) : (
        <span />
      )}
      <p className="text-base font-extrabold" aria-live="polite">
        {monthTitle(month)}
      </p>
      {month < current ? (
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={hrefFor(next)}>
            <span className="max-sm:sr-only">{monthTitle(next)}</span>
            <span className="sm:hidden">Próximo</span>
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  );
}
