"use client";

import { Undo2 } from "lucide-react";
import Link from "next/link";

import { ReceiptButton } from "@/components/finance/receipt-button";
import { studentPath } from "@/lib/classes/paths";
import { type CashPayment, reversalText } from "@/lib/finance/cash";
import { formatCompetence, PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

export const REMOVED = "conta removida";

/** "Registrado por Bete", com o dia quando não foi o do pagamento: o total daquele dia mudou depois. */
function recordedText({ recordedByName, recordedOn, paidOn }: CashPayment): string {
  const by = `Registrado por ${recordedByName ?? REMOVED}`;
  return recordedOn === paidOn ? by : `${by} em ${formatDateBR(recordedOn)}`;
}

function CashRow({ slug, payment }: { slug: string; payment: CashPayment }) {
  const { reversal } = payment;
  const amount = formatBRL(payment.amountCents);
  return (
    <li className="grid min-w-0 break-inside-avoid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 py-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-start sm:gap-x-6 sm:px-6 print:px-0 print:py-2">
      <div className="min-w-0">
        <Link
          href={`${studentPath(slug, payment.studentId)}#mensalidades`}
          className="hover:text-brand -my-3 inline-block py-3 leading-5 font-bold wrap-anywhere underline-offset-4 hover:underline"
        >
          {payment.studentName}
        </Link>
        <p className="text-muted-foreground mt-0.5 text-sm">
          Mensalidade de {formatCompetence(payment.competence)}
        </p>
      </div>
      <div className="min-w-0 text-sm max-sm:col-span-2 max-sm:row-start-2">
        <p className={cn("tabular-nums", reversal && "text-muted-foreground line-through")}>
          <span className="font-semibold">{PAYMENT_METHOD_LABELS[payment.method]}</span>,{" "}
          <time dateTime={payment.paidOn}>{formatDateBR(payment.paidOn)}</time>
        </p>
        <p className="text-muted-foreground mt-0.5 wrap-anywhere">{recordedText(payment)}</p>
      </div>
      <p
        className={cn(
          "font-extrabold tabular-nums max-sm:col-start-2 max-sm:row-start-1 sm:min-w-24 sm:text-right",
          reversal && "text-muted-foreground line-through",
        )}
      >
        {amount}
      </p>
      {reversal ? (
        <div className="col-span-full grid gap-0.5 text-sm">
          <p className="flex items-start gap-1.5 font-semibold wrap-anywhere">
            <Undo2 className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
            Estornado por {reversal.byName ?? REMOVED} em {formatDateBR(reversal.on)}
          </p>
          <p>{reversalText(payment)}</p>
        </div>
      ) : (
        <div className="col-span-full min-w-0 print:hidden">
          <ReceiptButton
            slug={slug}
            paymentId={payment.id}
            label={`${amount} de ${payment.studentName}`}
          />
        </div>
      )}
    </li>
  );
}

/**
 * Os pagamentos, um por linha. No papel, sem os botões. No navegador: cada linha vai uma vez, como dado, e não também
 * como a tela pronta.
 */
export function CashList({
  slug,
  payments,
  labelledBy,
}: {
  slug: string;
  payments: readonly CashPayment[];
  labelledBy: string;
}) {
  return (
    <ul aria-labelledby={labelledBy} className="grid min-w-0 divide-y border-t">
      {payments.map((payment) => (
        <CashRow key={payment.id} slug={slug} payment={payment} />
      ))}
    </ul>
  );
}
