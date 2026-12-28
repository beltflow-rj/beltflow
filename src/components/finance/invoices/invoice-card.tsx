import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { studentPath } from "@/lib/classes/paths";
import type { InvoiceListItem } from "@/lib/data/finance";
import { guardiansText } from "@/lib/finance/batch-payments";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import type { WhatsappOffer } from "@/lib/finance/reminders";
import { formatDateBR, formatRegistration } from "@/lib/students/domain";

import { WhatsappLink } from "../whatsapp-link";
import { InvoiceActions } from "./invoice-actions";
import { InvoiceStatusBadge } from "./invoice-status-badge";
import { invoiceRowActions, studentSituation } from "./view";

type Props = {
  slug: string;
  academyId: string;
  invoice: InvoiceListItem;
  /** "dezembro de 2026". */
  monthLabel: string;
  /** Dono e financeiro: renderiza as ações. O admin só lê (nenhum controle de escrita). */
  canManage: boolean;
  today: string;
  /** Só em "Vence em breve": a lista mistura meses, e a linha oferece a conversa. */
  reminder?: WhatsappOffer;
};

/**
 * Uma mensalidade da lista (design v2: linha leve com avatar e nome em destaque). Aluno (link para
 * a seção Mensalidades da ficha), plano, vencimento, valores, situação e, para quem gerencia, as
 * ações. No celular, os valores ficam em duas colunas; do computador em diante, numa linha.
 */
export function InvoiceCard({
  slug,
  academyId,
  invoice,
  monthLabel,
  canManage,
  today,
  reminder,
}: Props) {
  const situation = studentSituation(invoice.studentStatus, invoice.studentArchived);
  const actions = invoiceRowActions(invoice, canManage);
  const cancelled = invoice.status === "cancelled";
  return (
    <li className="grid min-w-0 gap-3 px-4 py-4 sm:px-6">
      <div className="grid min-w-0 gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_7.5rem] lg:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <InitialsAvatar name={invoice.studentName} />
          <div className="min-w-0 flex-1">
            <Link
              href={`${studentPath(slug, invoice.studentId)}#mensalidades`}
              // Alvo de 44 px sem empurrar a linha de baixo: o respiro vertical é compensado pela margem
              // negativa (vale para cada linha quando o nome quebra).
              className="text-foreground hover:text-brand -my-3 inline-block py-3 text-base leading-5 font-bold wrap-anywhere underline-offset-4 hover:underline"
            >
              {invoice.studentName}
            </Link>
            <p className="text-muted-foreground mt-0.5 text-sm wrap-anywhere">
              Matrícula {formatRegistration(invoice.registrationNumber)}, plano {invoice.planName}
              {situation ? `, ${situation}` : ""}
            </p>
            {reminder ? (
              <p className="text-muted-foreground mt-0.5 text-sm">Mensalidade de {monthLabel}</p>
            ) : null}
            {/* Sem isto, a busca pela mãe mostraria a criança sem dizer por quê. */}
            {invoice.foundByGuardians ? (
              <p className="text-muted-foreground mt-0.5 text-sm wrap-anywhere">
                {guardiansText(invoice.foundByGuardians)}
              </p>
            ) : null}
          </div>
          {/* No celular, a situação fica ao lado do nome; no computador, na última coluna. */}
          <InvoiceStatusBadge status={invoice.displayStatus} className="self-start lg:hidden" />
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 pl-[3.25rem] text-sm sm:grid-cols-4 lg:pl-0">
          <div>
            <dt className="text-muted-foreground">Vencimento</dt>
            <dd className="font-semibold tabular-nums">{formatDateBR(invoice.dueOn)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Valor</dt>
            <dd className="font-bold tabular-nums">
              {formatBRL(invoice.amountCents)}
              {invoice.discountCents > 0 ? (
                <span className="text-muted-foreground block text-xs font-normal">
                  {formatBRLInText(invoice.baseAmountCents)} com desconto de{" "}
                  {formatBRLInText(invoice.discountCents)}
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Pago</dt>
            <dd className="font-semibold tabular-nums">
              {formatBRL(invoice.paidCents)}
              {invoice.status === "paid" && invoice.lastPaidOn ? (
                <span className="text-muted-foreground block text-xs font-normal">
                  Paga em {formatDateBR(invoice.lastPaidOn)}
                </span>
              ) : null}
            </dd>
          </div>
          {cancelled ? null : (
            <div>
              <dt className="text-muted-foreground">Falta</dt>
              <dd className="font-semibold tabular-nums">{formatBRL(invoice.balanceCents)}</dd>
            </div>
          )}
        </dl>

        <div className="hidden lg:flex lg:justify-end">
          <InvoiceStatusBadge status={invoice.displayStatus} />
        </div>
      </div>

      {cancelled && invoice.cancelReason ? (
        <p className="text-muted-foreground pl-[3.25rem] text-sm wrap-anywhere">
          Motivo do cancelamento: {invoice.cancelReason}
        </p>
      ) : null}

      {reminder ? (
        <div className="sm:pl-[3.25rem]">
          <WhatsappLink
            offer={reminder}
            mark={{ academyId, id: invoice.id }}
            about={`avisar ${invoice.studentName} do vencimento de ${monthLabel}`}
          />
        </div>
      ) : null}

      {/* Sempre montado para quem gerencia: depois de pagar, o botão some, mas a mensagem de
          sucesso fica aqui (role="status"). Vazio, não ocupa espaço. */}
      {canManage ? (
        <div className="empty:hidden sm:pl-[3.25rem]">
          <InvoiceActions
            slug={slug}
            today={today}
            actions={actions}
            invoice={{
              id: invoice.id,
              studentName: invoice.studentName,
              studentArchived: invoice.studentArchived,
              monthLabel,
              amountCents: invoice.amountCents,
              paidCents: invoice.paidCents,
              balanceCents: invoice.balanceCents,
            }}
          />
        </div>
      ) : null}
    </li>
  );
}
