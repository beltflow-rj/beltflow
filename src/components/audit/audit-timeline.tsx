"use client";

import { CalendarDays, History } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { LoadMoreAuditResult } from "@/features/audit/actions";
import {
  type AuditEntry,
  type AuditFilters,
  auditChangeText,
  auditDayLabel,
  groupAuditByDay,
} from "@/lib/audit/domain";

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
          <summary className="text-primary inline-flex min-h-11 cursor-pointer items-center font-semibold sm:min-h-0">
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
      className="grid grid-cols-[3.25rem_1fr] gap-x-3 border-b py-3 last:border-b-0 sm:grid-cols-[4rem_1fr]"
    >
      <time
        dateTime={entry.createdAt}
        className="text-muted-foreground pt-0.5 text-sm tabular-nums"
      >
        {entry.time}
      </time>
      <div className="min-w-0">
        <p className="wrap-anywhere">
          <span className="font-semibold">{entry.actorName}</span> {entry.title}
          {entry.subject ? (
            <>
              {": "}
              <span className="font-medium">{entry.subject}</span>
            </>
          ) : null}
          .
        </p>
        <Changes entry={entry} />
      </div>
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
      <div className="bg-card flex items-start gap-3 rounded-xl border p-4 text-sm">
        <History className="text-muted-foreground mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Nenhuma alteração encontrada.</p>
          <p className="text-muted-foreground mt-1">
            {filtered
              ? "Nada com esses filtros. Tente outro período, outra pessoa ou outro tipo."
              : "Quando alguém da equipe mudar algo na academia, a alteração aparece aqui."}
          </p>
        </div>
      </div>
    );
  }

  function onLoadMore() {
    if (!cursor) return;
    setError(null);
    startTransition(async () => {
      const result = await loadMore(filters, cursor);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setEntries((current) => [...current, ...result.page.entries]);
      setCursor(result.page.nextCursor);
    });
  }

  return (
    <div className="grid gap-6">
      {groupAuditByDay(entries).map((group) => (
        <section key={group.day} aria-labelledby={`dia-${group.day}`} className="grid gap-1">
          <h2 id={`dia-${group.day}`} className="flex items-center gap-2 text-base font-semibold">
            <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden />
            <time dateTime={group.day}>{auditDayLabel(group.day, today)}</time>
          </h2>
          <ul className="bg-card rounded-xl border px-3 sm:px-4">
            {group.entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
        </section>
      ))}

      <div className="grid justify-items-start gap-2" aria-live="polite">
        {cursor ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4"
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
