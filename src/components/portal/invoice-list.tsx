import { Info } from "lucide-react";

import { InvoiceStatusBadge } from "@/components/finance/invoices/invoice-status-badge";
import { Card } from "@/components/ui/card";
import type { PortalInvoice } from "@/lib/data/portal";
import { formatCompetence, PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

import { AcademyPhone } from "./academy-phone";
import { PortalEmptyState } from "./portal-empty";
import { invoiceDisplayStatus } from "./view";

/** Há o que pagar aqui, e o telefone da academia aparece junto. */
export const hasOpenInvoice = (invoices: readonly PortalInvoice[]): boolean =>
  invoices.some((i) => i.status === "open" || i.status === "partial");

/** Mensalidades, da mais recente para a mais antiga. Sem botão de pagar: o pagamento é na academia. */
export function PortalInvoices({
  invoices,
  phone = null,
}: {
  invoices: readonly PortalInvoice[];
  /** O telefone da academia, para quem tem o que pagar; null: nada aparece. */
  phone?: string | null;
}) {
  if (invoices.length === 0) {
    return (
      <PortalEmptyState
        title="Nenhuma mensalidade por aqui"
        description="Quando a academia gerar uma mensalidade, ela aparece aqui com o vencimento e o valor."
      />
    );
  }
  const sorted = [...invoices].sort(
    (a, b) => b.competence.localeCompare(a.competence) || b.dueOn.localeCompare(a.dueOn),
  );
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground flex items-start gap-2 text-sm text-pretty">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />O pagamento é feito direto com a
        academia. Depois que ela registrar, a mensalidade aparece aqui como paga.
      </p>
      {hasOpenInvoice(invoices) ? <AcademyPhone phone={phone} className="-mt-1" /> : null}
      <ul className="grid gap-4">
        {sorted.map((invoice) => {
          const cancelled = invoice.status === "cancelled";
          return (
            <li key={invoice.id}>
              <Card className="gap-4 px-5 sm:px-6">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <h2 className="text-lg leading-tight font-extrabold tracking-[-0.01em] first-letter:uppercase">
                    {formatCompetence(invoice.competence)}
                  </h2>
                  <InvoiceStatusBadge
                    status={invoiceDisplayStatus(invoice.status, invoice.overdue)}
                  />
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Vencimento</dt>
                    <dd className="font-semibold tabular-nums">{formatDateBR(invoice.dueOn)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Valor</dt>
                    <dd
                      className={`font-semibold tabular-nums ${cancelled ? "text-muted-foreground line-through" : ""}`}
                    >
                      {formatBRL(invoice.amountCents)}
                    </dd>
                  </div>
                </dl>
                {invoice.status === "partial" ? (
                  <p className="text-muted-foreground text-sm tabular-nums">
                    Já pago {formatBRLInText(invoice.paidCents)}; falta{" "}
                    {formatBRLInText(Math.max(invoice.amountCents - invoice.paidCents, 0))}.
                  </p>
                ) : null}
                {invoice.payments.length > 0 ? (
                  <div className="border-border/80 grid gap-2 border-t pt-3">
                    <h3 className="text-muted-foreground text-sm font-bold">
                      {invoice.payments.length === 1 ? "Pagamento" : "Pagamentos"}
                    </h3>
                    <ul className="grid gap-1.5 text-sm">
                      {invoice.payments.map((payment, index) => (
                        <li
                          key={`${payment.paidOn}-${index}`}
                          className="flex flex-wrap justify-between gap-x-4 tabular-nums"
                        >
                          <span>
                            {formatDateBR(payment.paidOn)}, {PAYMENT_METHOD_LABELS[payment.method]}
                          </span>
                          <span className="font-semibold">
                            {formatBRLInText(payment.amountCents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
