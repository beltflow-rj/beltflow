import { ArrowUpRight, BellRing } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/app/section-card";

import type { AlertItem } from "@/lib/actions/domain";
import type { ContactOffer } from "@/lib/actions/messages";

import { AlertCard, type AlertCardActions } from "./alert-card";
import { countAlerts } from "./view";

/** Um aviso pronto para o cartão (a página monta com cardItem, em ./card-item.ts). */
export type AlertCardItem = {
  alert: AlertItem;
  offer: ContactOffer | null;
  /** A data do fato ("Última presença em 03/12/2026"), ou null. */
  factText: string | null;
  /** "Último contato: hoje, WhatsApp, Mestre Demo.", ou null. */
  lastContactText: string | null;
  actions: AlertCardActions;
};

/**
 * Avisos abertos na ficha do aluno ou do interessado (plano, seção 3.5), no topo da ficha. Sem
 * aviso aberto, o painel não aparece. Falha ao carregar: uma frase, e o resto da ficha segue. Na
 * ficha, o nome e o avatar já estão no topo: o cartão mostra só o tipo do aviso.
 */
export function AlertsPanel({
  items,
  actionsHref,
  failed = false,
}: {
  items: readonly AlertCardItem[];
  actionsHref: string;
  failed?: boolean;
}) {
  if (!failed && items.length === 0) return null;
  return (
    <SectionCard
      id="avisos"
      title="Avisos"
      icon={<BellRing />}
      tone="orange"
      description={failed ? undefined : `${countAlerts(items.length)} em aberto.`}
      action={
        <Link
          href={actionsHref}
          className="text-action-ink focus-visible:ring-ring/50 -mr-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-bold outline-none hover:underline focus-visible:ring-3"
        >
          Ver as Ações
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      }
    >
      {failed ? (
        <p role="status" className="text-muted-foreground text-sm">
          Não foi possível carregar os avisos agora. Recarregue a página para tentar de novo.
        </p>
      ) : (
        <ul className="grid gap-3">
          {items.map((item) => (
            <AlertCard key={item.alert.id} item={item} inSubjectPage />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
