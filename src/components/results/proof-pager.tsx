import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/actions/metrics";

/**
 * As páginas da lista de prova, no desenho das listas de alunos e de interessados: Anterior,
 * "Página 2 de 65" e Próxima. Com uma página só, nada aparece. No celular, a frase fica em cima dos
 * botões: o cartão é estreito e os três não cabem na mesma linha.
 */
export function ProofPager({
  page,
  pages,
  hrefFor,
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Paginação" className="flex flex-wrap items-center justify-between gap-3">
      {page > 1 ? (
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={hrefFor(page - 1)}>
            <ChevronLeft aria-hidden />
            Anterior
            <LinkPending />
          </Link>
        </Button>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground text-sm tabular-nums max-sm:order-first max-sm:w-full max-sm:text-center">
        Página {formatCount(page)} de {formatCount(pages)}
      </span>
      {page < pages ? (
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={hrefFor(page + 1)}>
            Próxima
            <ChevronRight aria-hidden />
            <LinkPending />
          </Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  );
}
