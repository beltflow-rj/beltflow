import Link from "next/link";

import { studentPath } from "@/lib/classes/paths";
import type { InvoiceListItem } from "@/lib/data/finance";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR, formatRegistration } from "@/lib/students/domain";

import { InvoiceActions } from "./invoice-actions";
import { InvoiceStatusBadge } from "./invoice-status-badge";
import { invoiceRowActions } from "./view";

type Props = {
  slug: string;
  invoice: InvoiceListItem;
  /** "dezembro de 2026". */
  monthLabel: string;
  /** Dono e financeiro: renderiza as ações. O admin só lê (nenhum controle de escrita). */
  canManage: boolean;
  today: string;
};

/** Uma mensalidade da lista: aluno (link para a seção Mensalidades da ficha), plano, vencimento, valores e situação. */
export function InvoiceCard({ slug, invoice, monthLabel, canManage, today }: Props) {
  const actions = invoiceRowActions(invoice, canManage);
  const cancelled = invoice.status === "cancelled";
  return (
    <li className="bg-card grid min-w-0 gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-48">
          <Link
            href={`${studentPath(slug, invoice.studentId)}#mensalidades`}
            className="text-primary inline-flex min-h-11 items-center font-semibold wrap-anywhere underline-offset-4 hover:underline"
          >
            {invoice.studentName}
          </Link>
          <p className="text-muted-foreground text-sm wrap-anywhere">
            Matrícula {formatRegistration(invoice.registrationNumber)}, plano {invoice.planName}
            {invoice.studentArchived ? ", aluno arquivado" : ""}
          </p>
        </div>
        <InvoiceStatusBadge status={invoice.displayStatus} className="mt-2.5" />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Vencimento</dt>
          <dd className="font-semibold tabular-nums">{formatDateBR(invoice.dueOn)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Valor</dt>
          <dd className="font-semibold tabular-nums">
            {formatBRL(invoice.amountCents)}
            {invoice.discountCents > 0 ? (
              <span className="text-muted-foreground block text-xs font-normal">
                {formatBRL(invoice.baseAmountCents)} com desconto de{" "}
                {formatBRL(invoice.discountCents)}
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Pago</dt>
          <dd className="font-semibold tabular-nums">{formatBRL(invoice.paidCents)}</dd>
        </div>
        {cancelled ? null : (
          <div>
            <dt className="text-muted-foreground">Falta</dt>
            <dd className="font-semibold tabular-nums">{formatBRL(invoice.balanceCents)}</dd>
          </div>
        )}
      </dl>

      {cancelled && invoice.cancelReason ? (
        <p className="text-muted-foreground text-sm wrap-anywhere">
          Motivo do cancelamento: {invoice.cancelReason}
        </p>
      ) : null}

      {canManage ? (
        <InvoiceActions
          slug={slug}
          today={today}
          actions={actions}
          invoice={{
            id: invoice.id,
            studentName: invoice.studentName,
            monthLabel,
            amountCents: invoice.amountCents,
            paidCents: invoice.paidCents,
            balanceCents: invoice.balanceCents,
          }}
        />
      ) : null}
    </li>
  );
}
