import { ShieldAlert, UserSearch } from "lucide-react";
import Link from "next/link";

import { StatCard } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";

import { leadsPath, oldestNewSupport } from "./view";

export type LeadsHomeSummary = { newCount: number; oldestNewAt: string | null; spamCount: number };

/**
 * Cartão "Interessados" da Visão geral (dono e admin): quantos novos ainda sem contato e há quanto
 * tempo chegou o mais antigo, só com dados reais.
 */
export function LeadsHomeCard({
  slug,
  summary,
  now,
}: {
  slug: string;
  summary: LeadsHomeSummary;
  now: Date;
}) {
  const support = oldestNewSupport(summary, now);
  return (
    <StatCard
      title="Interessados"
      icon={<UserSearch />}
      tone="orange"
      value={summary.newCount}
      unit={summary.newCount === 1 ? "novo" : "novos"}
      support={support ?? "Nenhum interessado esperando o primeiro contato."}
      actions={
        <Button asChild variant="outline" className="h-11 px-4">
          <Link href={summary.newCount > 0 ? `${leadsPath(slug)}?stage=new` : leadsPath(slug)}>
            {summary.newCount > 0 ? "Ver os novos" : "Ver interessados"}
          </Link>
        </Button>
      }
    />
  );
}

/**
 * Aviso da quarentena na Visão geral (plano 4.3, item 4): o formulário do site recebeu envios
 * demais. Só o dono revisa; o admin fica sabendo.
 */
export function LeadsSpamNotice({
  slug,
  count,
  canReview,
}: {
  slug: string;
  count: number;
  canReview: boolean;
}) {
  if (count === 0) return null;
  return (
    <div
      role="status"
      className="bg-warning-soft/70 flex flex-wrap items-start justify-between gap-3 rounded-2xl p-4"
    >
      <p className="flex items-start gap-2 text-sm">
        <ShieldAlert className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
        <span>
          <strong className="font-bold">Formulário do site recebendo envios demais.</strong>{" "}
          {count === 1 ? "1 pedido está" : `${count} pedidos estão`} em quarentena, fora da lista de
          interessados.{" "}
          {canReview ? "Revise e libere os de verdade." : "O dono da academia revisa."}
        </span>
      </p>
      {canReview ? (
        <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
          <Link href={`${leadsPath(slug)}/quarantine`}>Revisar a quarentena</Link>
        </Button>
      ) : null}
    </div>
  );
}
