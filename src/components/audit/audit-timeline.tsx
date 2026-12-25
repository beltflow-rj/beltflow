"use client";

import { CalendarDays } from "lucide-react";
import { useState, useTransition } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { Beltinho } from "@/components/app/beltinho";
import { StatIcon } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { LoadMoreAuditResult } from "@/features/audit/actions";
import {
  type AuditEntry,
  type AuditFilters,
  auditChangeText,
  auditDayLabel,
  groupAuditByDay,
} from "@/lib/audit/domain";
import { failedReadMessage, readAction } from "@/lib/forms";

type Props = {
  initialEntries: AuditEntry[];
  initialCursor: string | null;
  filters: AuditFilters;
  /** Hoje (AAAA-MM-DD) no fuso da academia: "Hoje" e "Ontem" nos títulos dos dias. */
  today: string;
  /** Há filtro além do período padrão (muda a frase do estado vazio). */
  filtered: boolean;
  loadMore: (filters: AuditFilters, cursor: string) => Promise<LoadMoreAuditResult>;
};

/** Quantas mudanças aparecem abertas; o resto fica em "mais N". */
const VISIBLE_CHANGES = 3;

function Changes({ entry }: { entry: AuditEntry }) {
  if (entry.changes.length === 0) return null;
  const visible = entry.changes.slice(0, VISIBLE_CHANGES);
  const hidden = entry.changes.slice(VISIBLE_CHANGES);
  return (
    <div className="text-muted-foreground mt-1 text-sm">
      <ul className="grid gap-0.5">
        {visible.map((change, index) => (
          <li key={index} className="wrap-anywhere">
            {auditChangeText(change, entry.action)}
          </li>
        ))}
      </ul>
      {hidden.length > 0 ? (
        <details className="mt-0.5">
          <summary className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer items-center rounded-full font-bold outline-none focus-visible:ring-3">
            Mais {hidden.length} {hidden.length === 1 ? "campo" : "campos"}
          </summary>
          <ul className="grid gap-0.5">
            {hidden.map((change, index) => (
              <li key={index} className="wrap-anywhere">
                {auditChangeText(change, entry.action)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function Entry({ entry }: { entry: AuditEntry }) {
  return (
    <li
      data-entry-id={entry.id}
      className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 px-4 py-4 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-6"
    >
      <InitialsAvatar name={entry.actorName} className="size-10 sm:size-11" />
      <div className="min-w-0 pt-0.5">
        <p className="text-[0.9375rem] wrap-anywhere">
          <span className="font-bold">{entry.actorName}</span> {entry.title}
          {entry.subject ? (
            <>
              {": "}
              <span className="font-semibold">{entry.subject}</span>
            </>
          ) : null}
          .
        </p>
        <time
          dateTime={entry.createdAt}
          className="text-muted-foreground mt-0.5 block text-sm tabular-nums sm:hidden"
        >
          {entry.time}
        </time>
        <Changes entry={entry} />
      </div>
      <time
        dateTime={entry.createdAt}
        aria-hidden
        className="text-muted-foreground hidden pt-0.5 text-sm tabular-nums sm:block"
      >
        {entry.time}
      </time>
    </li>
  );
}

/**
 * Linha do tempo do histórico, agrupada por dia (no fuso da academia), com "Carregar mais". O
 * texto vem pronto do banco (audit_feed): aqui só se mostra. Campo sensível chega sem conteúdo e
 * aparece como "alterado" ou "preenchido".
 */
export function AuditTimeline({
  initialEntries,
  initialCursor,
  filters,
  today,
  filtered,
  loadMore,
}: Props) {
  const [entries, setEntries] = useState(initialEntries);
  const [cursor, setCursor] = useState(initialCursor);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (entries.length === 0) {
    return (
      <Card className="items-center gap-0 px-6 py-8 text-center sm:py-10">
        <Beltinho pose="duvida" size={136} decorative />
        <h2 className="mt-2 text-xl font-extrabold tracking-[-0.02em]">
          Nenhuma alteração encontrada.
        </h2>
        <p className="text-muted-foreground mt-2 max-w-[48ch] text-pretty">
          {filtered
            ? "Nada com esses filtros. Tente outro período, outra pessoa ou outro tipo."
            : "Quando alguém da equipe mudar algo na academia, a alteração aparece aqui."}
        </p>
      </Card>
    );
  }

  function onLoadMore() {
    if (!cursor) return;
    setError(null);
    startTransition(async () => {
      // Sem resposta (sem rede, aba de antes de uma publicação), o que já está na tela fica: sem
      // este catch, a transição relançaria o erro e a página viraria a tela de erro.
      const result = await readAction(() => loadMore(filters, cursor)).catch(
        (failure: unknown): LoadMoreAuditResult => ({
          ok: false,
          message: failedReadMessage(failure),
        }),
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setEntries((current) => [...current, ...result.page.entries]);
      setCursor(result.page.nextCursor);
    });
  }

  return (
    <div className="grid gap-5 lg:gap-6">
      {groupAuditByDay(entries).map((group) => (
        <section key={group.day} aria-labelledby={`dia-${group.day}`}>
          <Card className="gap-0 py-0">
            <div className="border-border/70 flex items-center gap-3 border-b px-4 py-3.5 sm:px-6">
              <StatIcon tone="navy">
                <CalendarDays />
              </StatIcon>
              <h2 id={`dia-${group.day}`} className="text-lg font-extrabold tracking-[-0.02em]">
                <time dateTime={group.day}>{auditDayLabel(group.day, today)}</time>
              </h2>
            </div>
            <ul className="divide-border/70 divide-y">
              {group.entries.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ul>
          </Card>
        </section>
      ))}

      <div className="grid justify-items-start gap-2" aria-live="polite">
        {cursor ? (
          <Button
            type="button"
            variant="outline"
            className="bg-card h-11 rounded-full px-5"
            disabled={pending}
            onClick={onLoadMore}
          >
            {pending ? "Carregando…" : "Carregar mais"}
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">Não há mais alterações neste período.</p>
        )}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
