import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";

import { SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import {
  PLAN_CODE_LABELS,
  PLAN_CODES,
  type PlanCode,
  type SubscriptionStatus,
} from "@/lib/billing/domain";

/**
 * Filtro da lista de assinaturas pelo plano: formulário GET comum, que funciona sem JavaScript e
 * deixa a URL compartilhável. A situação vem das pílulas da página e segue junto (campo escondido).
 * "Limpar filtros" só aparece com filtro ativo.
 */
export function AcademyFiltersForm({
  action,
  status,
  plan,
}: {
  action: string;
  status: SubscriptionStatus | null;
  plan: PlanCode | null;
}) {
  return (
    <form
      method="get"
      action={action}
      role="search"
      aria-label="Filtrar academias"
      className="bg-card shadow-card ring-foreground/[0.06] grid gap-3 rounded-2xl p-4 ring-1 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-end sm:gap-4 sm:p-5"
    >
      {/* A situação é escolhida pelas pílulas acima (UX-B4): aqui só vai junto no envio. */}
      {status ? <input type="hidden" name="situacao" value={status} /> : null}
      <SelectField
        name="plano"
        id="filtro-plano"
        label="Plano"
        defaultValue={plan ?? ""}
        className="min-w-0"
      >
        <option value="">Todos</option>
        {PLAN_CODES.map((p) => (
          <option key={p} value={p}>
            {PLAN_CODE_LABELS[p]}
          </option>
        ))}
      </SelectField>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-11 rounded-full px-5">
          <SlidersHorizontal aria-hidden />
          Filtrar
        </Button>
        {status || plan ? (
          <Button asChild variant="ghost" className="h-11 rounded-full px-4">
            <Link href={action}>Limpar filtros</Link>
          </Button>
        ) : null}
      </div>
    </form>
  );
}
