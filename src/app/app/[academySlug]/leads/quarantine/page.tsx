import { ArrowLeft, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { leadDisplayName } from "@/components/leads/lead-card";
import { DiscardSpamControl, ReleaseSpamButton } from "@/components/leads/spam-controls";
import { leadPath, leadsPath, participantLine, timeAgo } from "@/components/leads/view";
import { StudentsEmptyState } from "@/components/students/empty-state";
import { discardSpamLeadsAction, releaseSpamLeadAction } from "@/features/leads/actions";
import { requireAcademy } from "@/lib/data/academies";
import { listSpamLeads } from "@/lib/data/leads";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Quarentena do formulário" };

/**
 * Quarentena do formulário do site (só o dono): pedidos que chegaram acima do teto do dia da
 * academia (plano 4.3, item 4). Fora da lista principal; o dono libera os de verdade e descarta o
 * resto. Sem revisão, o banco apaga em 7 dias.
 */
export default async function LeadsQuarantinePage({
  params,
}: PageProps<"/app/[academySlug]/leads/quarantine">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.deleteLead(membership.role)) notFound();

  const spam = await listSpamLeads(academy.id);
  const slug = academy.slug;
  const now = new Date();

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={leadsPath(slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Interessados
      </Link>

      <PageHeader
        title="Quarentena do formulário"
        description="Pedidos que chegaram quando o formulário do site recebia envios demais no mesmo dia. Podem ser robôs: confira antes de liberar."
      />

      {spam.length === 0 ? (
        <StudentsEmptyState
          title="Nada em quarentena."
          description="Quando o formulário receber envios demais num dia, os pedidos a mais ficam aqui para você revisar."
        />
      ) : (
        <SectionCard
          icon={<ShieldAlert />}
          tone="amber"
          title={spam.length === 1 ? "1 pedido" : `${spam.length} pedidos`}
          description="Liberar devolve o pedido para a lista como novo. Sem revisão, eles somem em 7 dias."
          action={
            <DiscardSpamControl
              action={discardSpamLeadsAction.bind(null, slug)}
              count={spam.length}
            />
          }
        >
          <ul className="divide-border/70 grid divide-y">
            {spam.map((lead) => {
              const name = leadDisplayName(lead);
              return (
                <li
                  key={lead.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <Link
                    href={leadPath(slug, lead.id)}
                    className="focus-visible:ring-ring/50 flex min-h-11 min-w-0 items-center gap-3 rounded-xl outline-none focus-visible:ring-3"
                  >
                    <InitialsAvatar name={name} className="size-10" />
                    <span className="grid min-w-0">
                      <span className="truncate font-bold hover:underline">{name}</span>
                      <span className="text-muted-foreground text-sm">
                        {[participantLine(lead), `chegou ${timeAgo(lead.createdAt, now)}`]
                          .filter(Boolean)
                          .join(". ")}
                      </span>
                    </span>
                  </Link>
                  <ReleaseSpamButton
                    action={releaseSpamLeadAction.bind(null, slug, lead.id)}
                    who={name}
                  />
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
