import type { ReactNode } from "react";

import {
  formatBillingDate,
  formatBRL,
  formatPeriod,
  invoiceBalanceCents,
  PLATFORM_PAYMENT_METHOD_LABELS,
} from "@/lib/billing/domain";
import type { PlatformInvoice, PlatformPayment } from "@/lib/data/platform-billing";
import { cn } from "@/lib/utils";

import { InvoiceStatusPill } from "./pills";

/**
 * Uma fatura da BeltFlow (Sprint 09a): competência, situação, valor, pago, saldo, vencimento e os
 * pagamentos (o cancelado continua na lista, riscado, com o motivo). Componente de servidor: a
 * plataforma passa as folhas em `actions` e `paymentAction`; a tela do dono não passa nada (ela só
 * lê, sem botão "Pagar").
 */
export function InvoiceCard({
  invoice,
  today,
  actions,
  paymentAction,
  showReference = true,
}: {
  invoice: PlatformInvoice;
  today: string;
  actions?: ReactNode;
  paymentAction?: (payment: PlatformPayment) => ReactNode;
  /** A referência do pagamento (código da transação). */
  showReference?: boolean;
}) {
  const periodLabel = formatPeriod(invoice.period);
  const balance = invoiceBalanceCents(invoice.status, invoice.amountCents, invoice.paidCents);
  return (
    <li
      data-invoice-period={invoice.period.slice(0, 7)}
      className="ring-border/80 grid min-w-0 gap-3 rounded-2xl p-4 ring-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-extrabold first-letter:uppercase">{periodLabel}</h3>
        <InvoiceStatusPill status={invoice.status} dueOn={invoice.dueOn} today={today} />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div className="grid">
          <dt className="text-muted-foreground">Valor</dt>
          <dd className="font-bold tabular-nums">{formatBRL(invoice.amountCents)}</dd>
        </div>
        <div className="grid">
          <dt className="text-muted-foreground">Pago</dt>
          <dd className="font-bold tabular-nums">{formatBRL(invoice.paidCents)}</dd>
        </div>
        <div className="grid">
          <dt className="text-muted-foreground">Falta pagar</dt>
          <dd className="font-bold tabular-nums">{formatBRL(balance)}</dd>
        </div>
        <div className="grid">
          <dt className="text-muted-foreground">Vencimento</dt>
          <dd className="font-bold tabular-nums">{formatBillingDate(invoice.dueOn)}</dd>
        </div>
      </dl>
      {invoice.extras.length > 0 ? (
        <div className="bg-muted/60 grid gap-1 rounded-xl px-3 py-2.5 text-sm" data-invoice-lines>
          <h4 className="text-muted-foreground font-bold">O que está nesta fatura</h4>
          <ul className="grid gap-1">
            {[
              { id: "monthly", description: "Mensalidade", amountCents: invoice.monthlyCents },
              ...invoice.extras.map((x) => ({
                ...x,
                description: `${x.description} (uma vez só)`,
              })),
            ].map((line) => (
              <li key={line.id} className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 break-words">{line.description}</span>
                <span className="shrink-0 font-bold whitespace-nowrap tabular-nums">
                  {formatBRL(line.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {invoice.status === "cancelled" && invoice.cancelReason ? (
        <p className="text-muted-foreground text-sm">Cancelada: {invoice.cancelReason}</p>
      ) : null}
      {invoice.payments.length > 0 ? (
        <div className="grid gap-1.5">
          <h4 className="text-muted-foreground text-sm font-bold">Pagamentos</h4>
          <ul className="divide-border/70 grid divide-y">
            {invoice.payments.map((p) => {
              const voided = p.voidedAt !== null;
              return (
                <li
                  key={p.id}
                  data-payment-id={p.id}
                  data-voided={voided ? "true" : undefined}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0"
                >
                  <p className="min-w-0 text-sm">
                    <span className={cn("font-bold tabular-nums", voided && "line-through")}>
                      {formatBRL(p.amountCents)}
                    </span>{" "}
                    em {formatBillingDate(p.paidOn)}, {PLATFORM_PAYMENT_METHOD_LABELS[p.method]}
                    {showReference && p.reference ? (
                      <span className="text-muted-foreground break-all">, ref. {p.reference}</span>
                    ) : null}
                    {voided ? (
                      <span className="text-destructive block text-xs font-semibold">
                        Cancelado{p.voidReason ? `: ${p.voidReason}` : ""}
                      </span>
                    ) : null}
                  </p>
                  {paymentAction ? paymentAction(p) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </li>
  );
}
