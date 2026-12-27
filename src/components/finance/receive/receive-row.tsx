"use client";

import { CalendarClock, HandCoins, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { ReceiptButton } from "@/components/finance/receipt-button";
import { competenceTitle } from "@/components/finance/student/view";
import { focusReply, FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { myPaymentReceiptAction } from "@/features/finance/receive";
import { formatCompetence } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { type OpenInvoice, RECEIVE_MESSAGES } from "@/lib/finance/receive";
import type { ActionState } from "@/lib/forms";
import { formatDateBR } from "@/lib/students/domain";

/** O último pagamento registrado desta mensalidade, nesta tela. */
export type Done = {
  paymentId: string;
  amountCents: number;
  /** O que falta agora, no banco. null: não deu para ler, e a tela não inventa. */
  leftCents: number | null;
  state: ActionState;
};

/** O botão "Receber": recebe o foco de volta quando o formulário fecha. */
export const receiveButtonId = (invoiceId: string) => `receive-${invoiceId}`;

/** Uma mensalidade em aberto: o mês, quanto falta, o vencimento e o botão. `children`: o formulário, aberto. */
export function ReceiveRow({
  slug,
  invoice,
  done,
  disabled,
  onReceive,
  children,
}: {
  slug: string;
  invoice: OpenInvoice;
  done: Done | undefined;
  disabled: boolean;
  /** null: o formulário já está aberto. */
  onReceive: (() => void) | null;
  children: ReactNode;
}) {
  const { competence, balanceCents, dueOn, overdue, partial, studentName } = invoice;
  const paid = balanceCents === 0;
  const unknown = done?.leftCents === null;
  const Icon = overdue ? TriangleAlert : CalendarClock;
  return (
    <li className="grid min-w-0 gap-3 px-4 py-4 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h3 className="leading-snug font-bold">{competenceTitle(competence)}</h3>
          <p className="text-2xl leading-8 font-extrabold tracking-[-0.02em] tabular-nums">
            {unknown ? "Registrado" : paid ? "Paga" : formatBRL(balanceCents)}
          </p>
          {paid || unknown ? null : (
            <p className="flex items-center gap-1.5 text-sm">
              <Icon
                className={
                  overdue
                    ? "text-destructive size-4 shrink-0"
                    : "text-muted-foreground size-4 shrink-0"
                }
                aria-hidden
              />
              <span>
                {overdue ? "Venceu em" : "Vence em"} {formatDateBR(dueOn)}
                {partial ? ". Uma parte já foi paga" : ""}
              </span>
            </p>
          )}
        </div>
        {onReceive && !paid && !unknown ? (
          <Button
            id={receiveButtonId(invoice.id)}
            type="button"
            className="h-12 rounded-full px-5"
            disabled={disabled}
            aria-label={`Receber ${formatCompetence(competence)} de ${studentName}`}
            onClick={onReceive}
          >
            <HandCoins aria-hidden />
            Receber
          </Button>
        ) : null}
      </div>
      {done ? <DoneNote key={done.paymentId} slug={slug} invoice={invoice} done={done} /> : null}
      {children}
    </li>
  );
}

/** O pagamento entrou: o que foi, o recibo e o que fazer se foi engano. */
function DoneNote({ slug, invoice, done }: { slug: string; invoice: OpenInvoice; done: Done }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusReply(ref.current);
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={ref} tabIndex={-1} className="grid min-w-0 gap-3 outline-none">
      <FormMessage state={done.state} focus={false} />
      {done.leftCents === null ? (
        <p className="text-sm font-semibold">
          Não deu para ler quanto falta deste mês. Recarregue a página para ver.
        </p>
      ) : done.leftCents > 0 ? (
        <p className="text-sm font-semibold">
          Ainda faltam {formatBRLInText(done.leftCents)} deste mês. O recibo não diz isso: avise
          quem pagou.
        </p>
      ) : null}
      <ReceiptButton
        slug={slug}
        paymentId={done.paymentId}
        label={`${formatBRL(done.amountCents)} de ${invoice.studentName}`}
        action={(academy, paymentId) =>
          myPaymentReceiptAction(academy, paymentId, invoice.studentId)
        }
      />
      <p className="text-muted-foreground text-sm">{RECEIVE_MESSAGES.mistake}</p>
    </div>
  );
}
