"use client";

import { ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { studentPath } from "@/lib/classes/paths";
import {
  type BatchResult,
  guardiansText,
  invoiceLine,
  leftReasonText,
  type PendingInvoice,
  recordedText,
  studentLabel,
} from "@/lib/finance/batch-payments";
import { formatCompetence } from "@/lib/finance/domain";

import { MoneyText } from "./money-text";

/** Quantos nomes registrados aparecem de saída; os demais abrem no toque. */
const NAMES_SHOWN = 10;

function Names({ children }: { children: ReactNode }) {
  return <ul className="grid gap-1 text-sm tabular-nums">{children}</ul>;
}

/** Os responsáveis, embaixo do nome: é por eles que se acha a linha no extrato. */
function Guardians({ invoice }: { invoice: PendingInvoice }) {
  const text = guardiansText(invoice.guardians);
  return text ? <span className="text-muted-foreground block">{text}</span> : null;
}

/** O que houve com cada mensalidade do envio: quem entrou, com a soma do que o banco gravou, e quem ficou de fora. */
export function BatchOutcome({
  slug,
  result,
  invoices,
}: {
  slug: string;
  result: BatchResult;
  /** As mensalidades do envio, por id, como a tela as mostrava: as pagas já saíram da lista. */
  invoices: ReadonlyMap<string, PendingInvoice>;
}) {
  const names = result.recorded.map(({ invoiceId, amountCents }) => (
    <li key={invoiceId} className="wrap-anywhere">
      <MoneyText>
        {invoiceLine({ ...invoices.get(invoiceId)!, balanceCents: amountCents })}
      </MoneyText>
      <Guardians invoice={invoices.get(invoiceId)!} />
    </li>
  ));
  const rest = names.length - NAMES_SHOWN;
  return (
    <div className="grid gap-4">
      <div className="flex items-start gap-2.5">
        {result.recorded.length > 0 ? (
          <CircleCheck className="text-success mt-1 size-4 shrink-0" aria-hidden />
        ) : null}
        <div className="grid min-w-0 flex-1 gap-2">
          <p className="font-bold text-pretty">
            <MoneyText>{recordedText(result.recorded)}</MoneyText>
          </p>
          {names.length > 0 ? <Names>{names.slice(0, NAMES_SHOWN)}</Names> : null}
          {rest > 0 ? (
            <details className="group/rest">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  aria-hidden
                  className="size-4 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/rest:rotate-180 motion-reduce:transition-none"
                />
                {rest === 1 ? "Mais 1 pagamento" : `Mais ${rest} pagamentos`}
              </summary>
              <Names>{names.slice(NAMES_SHOWN)}</Names>
            </details>
          ) : null}
        </div>
      </div>
      {result.left.length > 0 ? (
        <div className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-bold">Ficaram de fora ({result.left.length}):</p>
            <ul className="grid">
              {result.left.map((left) => {
                const invoice = invoices.get(left.invoiceId)!;
                return (
                  <li key={left.invoiceId} className="py-3 leading-5 wrap-anywhere">
                    <Link
                      href={`${studentPath(slug, invoice.studentId)}#mensalidades`}
                      // Em outra aba: a volta traria a tela sem as marcas.
                      target="_blank"
                      rel="noopener noreferrer"
                      // Alvo de 44 px sem afastar a primeira linha das outras: o respiro não conta na altura da linha.
                      className="py-3.5 font-semibold underline underline-offset-4"
                    >
                      {studentLabel(invoice)}
                      <span className="sr-only"> (abre em outra aba)</span>
                    </Link>
                    , {formatCompetence(invoice.competence)}:{" "}
                    <MoneyText>{leftReasonText(left)}</MoneyText>
                    <Guardians invoice={invoice} />
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
