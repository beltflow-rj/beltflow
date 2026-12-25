"use client";

import { memo } from "react";

import { formatCompetence } from "@/lib/finance/domain";
import { guardiansText, type PendingInvoice } from "@/lib/finance/batch-payments";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, formatRegistration } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

/**
 * Uma mensalidade a receber. A linha inteira é o alvo da caixinha. `memo`, com tudo o que recebe estável: marcar
 * uma, numa lista de 200, redesenha só ela.
 */
export const PendingRow = memo(function PendingRow({
  invoice,
  today,
  box,
  marked = false,
  blocked = false,
  onToggle,
}: {
  invoice: PendingInvoice;
  today: string;
  /** Falso na academia que só lê: a linha não tem caixinha. */
  box: boolean;
  marked?: boolean;
  /** Já há o máximo de marcadas, e esta não é uma delas. */
  blocked?: boolean;
  onToggle?: (id: string, marked: boolean) => void;
}) {
  const guardians = guardiansText(invoice.guardians);
  const Row = box ? "label" : "div";
  return (
    <li>
      <Row
        className={cn(
          "flex min-w-0 items-start gap-3 px-4 py-3 sm:px-6",
          box && "has-checked:bg-brand-soft cursor-pointer has-disabled:cursor-not-allowed",
          blocked && "opacity-60",
        )}
      >
        {box ? (
          <input
            type="checkbox"
            checked={marked}
            disabled={blocked}
            onChange={(event) => onToggle?.(invoice.id, event.target.checked)}
            // Quem anda pelo teclado nunca perde o foco atrás da busca (em cima) nem da barra (embaixo).
            className="accent-primary mt-0.5 size-5 shrink-0 scroll-mt-28 scroll-mb-52 lg:scroll-mt-32"
          />
        ) : null}
        <span className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-6 gap-y-0.5">
          <span className="grid min-w-0 flex-1 basis-52 gap-0.5">
            <span className="leading-snug font-bold wrap-anywhere">{invoice.studentName}</span>{" "}
            <span className="text-muted-foreground text-sm wrap-anywhere">
              Matrícula {formatRegistration(invoice.registrationNumber)}
              {guardians ? <span className="block">{guardians}</span> : null}
            </span>
          </span>{" "}
          <span className="flex min-w-0 flex-1 basis-52 items-start justify-between gap-3 text-sm sm:max-w-80">
            <span className="grid min-w-0 gap-0.5">
              <span className="font-semibold first-letter:uppercase">
                {formatCompetence(invoice.competence)}
              </span>{" "}
              <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums sm:text-sm">
                {invoice.dueOn < today ? "Venceu" : "Vence"} em {formatDateBR(invoice.dueOn)}
              </span>
            </span>{" "}
            <span className="text-base leading-snug font-bold whitespace-nowrap tabular-nums">
              {formatBRL(invoice.balanceCents)}
            </span>
          </span>
        </span>
      </Row>
    </li>
  );
});
