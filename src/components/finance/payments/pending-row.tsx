"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { memo } from "react";

import { studentPath } from "@/lib/classes/paths";
import { formatCompetence } from "@/lib/finance/domain";
import { guardiansText, type PendingInvoice } from "@/lib/finance/batch-payments";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, formatRegistration } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { MoneyText } from "./money-text";

/**
 * Uma mensalidade a receber. A linha inteira é o alvo da caixinha. `memo`, com tudo o que recebe estável: marcar
 * uma, numa lista de 200, redesenha só ela.
 */
export const PendingRow = memo(function PendingRow({
  slug,
  invoice,
  today,
  already = null,
  box,
  marked = false,
  blocked = false,
  onToggle,
}: {
  slug: string;
  invoice: PendingInvoice;
  today: string;
  /** "Já tem R$ 180,00 por Pix em 10/12/2026.", no dia escolhido. */
  already?: string | null;
  /** Falso na academia que só lê: a linha não tem caixinha. */
  box: boolean;
  marked?: boolean;
  /** Já há o máximo de marcadas, e esta não é uma delas. */
  blocked?: boolean;
  onToggle?: (id: string, marked: boolean) => void;
}) {
  const guardians = guardiansText(invoice.guardians);
  const Row = box ? "label" : "div";
  const month = formatCompetence(invoice.competence);
  return (
    <li className={cn("min-w-0 sm:flex sm:items-start", box && "has-checked:bg-brand-soft")}>
      <Row
        className={cn(
          "flex min-w-0 flex-1 items-start gap-3 px-4 py-3 sm:px-6",
          box && "cursor-pointer pb-0 has-disabled:cursor-not-allowed sm:pr-3 sm:pb-3",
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
              <span className="font-semibold first-letter:uppercase">{month}</span>{" "}
              <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums sm:text-sm">
                {invoice.dueOn < today ? "Venceu" : "Vence"} em {formatDateBR(invoice.dueOn)}
              </span>
            </span>{" "}
            <span className="text-base leading-snug font-bold whitespace-nowrap tabular-nums">
              {formatBRL(invoice.balanceCents)}
            </span>
          </span>
          {already ? (
            <span className="flex basis-full items-start gap-1.5 pt-0.5 text-sm font-semibold text-pretty">
              <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <MoneyText>{already}</MoneyText>
              </span>
            </span>
          ) : null}
        </span>
      </Row>
      {/* Fora do rótulo: tocar nele não marca. Em outra aba, para o financeiro não perder o lugar na lista. */}
      {box ? (
        <Link
          href={`${studentPath(slug, invoice.studentId)}#mensalidades`}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="text-muted-foreground hover:text-foreground ml-12 inline-flex min-h-11 scroll-mt-72 scroll-mb-52 items-center text-xs underline underline-offset-4 sm:mr-6 sm:ml-0 sm:shrink-0"
        >
          Pagou outro valor
          <span className="sr-only">
            : {invoice.studentName}, {month} (abre em outra aba)
          </span>
        </Link>
      ) : null}
    </li>
  );
});
