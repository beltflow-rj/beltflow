import { CalendarClock, CircleSlash, TriangleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { InvoiceStatusBadge } from "@/components/finance/invoices/invoice-status-badge";
import { ReceiptButton } from "@/components/finance/receipt-button";
import { CorrectLastDay } from "@/components/finance/student/correct-last-day";
import { RecordPayment, ReversePayment } from "@/components/finance/student/payment-controls";
import { PlanNotice } from "@/components/finance/student/plan-notice";
import { SubscriptionControls } from "@/components/finance/student/subscription-controls";
import {
  canSubscribeStudent,
  competenceTitle,
  CURRENT_PLAN_ID,
  discountText,
  dueDayText,
  endingPlanText,
  lastCancelReason,
  lastDayLimits,
  lastEndedPlan,
  linkToRedo,
  openPlanWarning,
  periodText,
  planLabel,
  type PlanOption,
  stopShortcut,
  voidNotice,
} from "@/components/finance/student/view";
import { VoidPastSubscription } from "@/components/finance/student/void-subscription";
import {
  type StudentFinance,
  type StudentInvoice,
  type StudentPayment,
  type StudentSubscription,
  STUDENT_INVOICES_LIMIT,
} from "@/lib/data/finance";
import { formatCompetence, isPending, PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { financePath, financePlansPath } from "@/lib/finance/paths";
import { formatDateBR, formatDateTimeBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Seção "Mensalidades" da ficha (Sprint 05), para dono, admin e financeiro: o professor não vê
// dinheiro, e a página nem busca estes dados para ele. Dono e financeiro gravam (D-S5-5); o admin
// só consulta. Os dados vêm prontos de getStudentFinance; os botões chamam as Server Actions de
// src/features/finance/actions.ts, que conferem papel e academia de novo no servidor.

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-0.5 font-medium break-words">{children}</dd>
    </div>
  );
}

/** "Fulano, 05/12/2026 14:30" no fuso da academia; sem nome visível, "conta removida". */
function who(name: string | null, at: string, timeZone: string): string {
  return `${name ?? "conta removida"}, ${formatDateTimeBR(at, timeZone)}`;
}

function CurrentPlan({ plan, today }: { plan: StudentSubscription; today: string }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <Item label="Plano">
        {plan.planName}
        {plan.planArchived ? (
          <span className="text-muted-foreground font-normal"> (plano arquivado)</span>
        ) : null}
      </Item>
      <Item label="Valor previsto">
        <span className="tabular-nums">{formatBRL(plan.expectedAmountCents)}</span>
        {plan.discountCents > 0 ? (
          <span className="text-muted-foreground block text-sm font-normal tabular-nums">
            Plano {formatBRLInText(plan.planAmountCents)}, menos{" "}
            {formatBRLInText(plan.discountCents)}
          </span>
        ) : null}
      </Item>
      <Item label="Desconto">{discountText(plan.discountKind, plan.discountValue)}</Item>
      <Item label="Vencimento">{dueDayText(plan.effectiveDueDay, plan.dueDay)}</Item>
      <Item label={plan.startsOn > today ? "Começa em" : "Desde"}>
        <time dateTime={plan.startsOn} className="tabular-nums">
          {formatDateBR(plan.startsOn)}
        </time>
      </Item>
      {plan.notes ? (
        <Item label="Observações">
          <span className="font-normal wrap-anywhere whitespace-pre-line">{plan.notes}</span>
        </Item>
      ) : null}
    </dl>
  );
}

function PaymentItem({
  payment,
  timeZone,
  control,
}: {
  payment: StudentPayment;
  timeZone: string;
  control: ReactNode;
}) {
  const reversed = payment.reversed;
  return (
    <li className="grid gap-1.5 border-l-2 pl-3">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {reversed ? (
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Undo2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
            Estornado
          </span>
        ) : null}
        {/* No estornado, só valor, data e forma ficam riscados; o resto continua legível. */}
        <span className={cn("tabular-nums", reversed && "text-muted-foreground line-through")}>
          <span className="font-semibold">{formatBRLInText(payment.amountCents)}</span> em{" "}
          <time dateTime={payment.paidOn}>{formatDateBR(payment.paidOn)}</time>,{" "}
          {PAYMENT_METHOD_LABELS[payment.method]}
        </span>
      </p>
      {payment.reference ? (
        <p className="text-sm wrap-anywhere">Referência: {payment.reference}</p>
      ) : null}
      <p className="text-muted-foreground text-xs wrap-anywhere">
        Registrado por {who(payment.recordedByName, payment.recordedAt, timeZone)}
      </p>
      {reversed && payment.reversedAt ? (
        <p className="text-sm wrap-anywhere">
          Estornado por {who(payment.reversedByName, payment.reversedAt, timeZone)}.
          {payment.reversalReason ? ` Motivo: ${payment.reversalReason}` : ""}
        </p>
      ) : null}
      {control}
    </li>
  );
}

function InvoiceItem({
  invoice,
  slug,
  today,
  timeZone,
  canManage,
}: {
  invoice: StudentInvoice;
  slug: string;
  today: string;
  timeZone: string;
  canManage: boolean;
}) {
  const month = formatCompetence(invoice.competence);
  const cancelled = invoice.status === "cancelled";
  return (
    <li className="grid gap-3 rounded-lg border p-3">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold">{competenceTitle(invoice.competence)}</h4>
          <InvoiceStatusBadge status={invoice.displayStatus} />
        </div>
        <p className="text-muted-foreground text-sm">
          {invoice.planName}, vence em{" "}
          <time dateTime={invoice.dueOn} className="tabular-nums">
            {formatDateBR(invoice.dueOn)}
          </time>
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Valor</dt>
          <dd className={cn("font-semibold tabular-nums", cancelled && "line-through")}>
            {formatBRL(invoice.amountCents)}
          </dd>
        </div>
        {!cancelled ? (
          <div>
            <dt className="text-muted-foreground">Pago</dt>
            <dd className="font-semibold tabular-nums">{formatBRL(invoice.paidCents)}</dd>
          </div>
        ) : null}
        {invoice.balanceCents > 0 ? (
          <div>
            <dt className="text-muted-foreground">Falta</dt>
            <dd className="font-semibold tabular-nums">{formatBRL(invoice.balanceCents)}</dd>
          </div>
        ) : null}
      </dl>
      {invoice.discountCents > 0 ? (
        <p className="text-muted-foreground -mt-1 text-xs tabular-nums">
          Plano {formatBRLInText(invoice.baseAmountCents)}, desconto de{" "}
          {formatBRLInText(invoice.discountCents)}.
        </p>
      ) : null}

      {cancelled ? (
        <p className="text-sm wrap-anywhere">
          Cancelada
          {invoice.cancelledAt ? ` em ${formatDateTimeBR(invoice.cancelledAt, timeZone)}` : ""}.
          {invoice.cancelReason ? ` Motivo: ${invoice.cancelReason}` : ""}
        </p>
      ) : null}

      {invoice.payments.length > 0 ? (
        <div className="grid gap-2">
          <h5 className="text-sm font-semibold">Pagamentos</h5>
          <ul className="grid gap-3">
            {invoice.payments.map((p) => (
              <PaymentItem
                key={p.id}
                payment={p}
                timeZone={timeZone}
                control={
                  <div className="flex min-w-0 flex-wrap items-start gap-2 empty:hidden">
                    {p.reversed ? null : (
                      <ReceiptButton
                        slug={slug}
                        paymentId={p.id}
                        label={`${formatBRL(p.amountCents)} em ${formatDateBR(p.paidOn)} (${month})`}
                      />
                    )}
                    {canManage ? (
                      <ReversePayment
                        slug={slug}
                        paymentId={p.id}
                        label={`${formatBRL(p.amountCents)} em ${formatDateBR(p.paidOn)} (${month})`}
                        reversed={p.reversed}
                      />
                    ) : null}
                  </div>
                }
              />
            ))}
          </ul>
        </div>
      ) : null}

      {canManage ? (
        <RecordPayment
          slug={slug}
          invoiceId={invoice.id}
          label={month}
          balanceCents={invoice.balanceCents}
          payable={isPending(invoice.status) && invoice.balanceCents > 0}
          today={today}
        />
      ) : null}
    </li>
  );
}

function HistoryItem({
  plan,
  today,
  timeZone,
  control,
}: {
  plan: StudentSubscription;
  today: string;
  timeZone: string;
  control: ReactNode;
}) {
  const voided = plan.voidedAt !== null;
  return (
    <li className="grid gap-0.5 border-l-2 pl-3 text-sm">
      {voided ? (
        <p className="flex items-center gap-1.5 font-semibold">
          <Undo2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
          Anulada
        </p>
      ) : null}
      {/* Na anulada, só o plano e o período ficam riscados; o resto continua legível. */}
      <p
        className={cn(
          "font-semibold wrap-anywhere",
          voided && "text-muted-foreground line-through",
        )}
      >
        {plan.planName}
        {plan.planArchived ? (
          <span className="text-muted-foreground font-normal"> (plano arquivado)</span>
        ) : null}
      </p>
      <p className={cn("tabular-nums", voided && "text-muted-foreground line-through")}>
        {periodText(plan.startsOn, plan.endsOn, voided)}
        {/* Troca marcada para depois de hoje: o plano antigo ainda vale até o último dia. */}
        {!voided && plan.endsOn && plan.endsOn >= today ? " (ainda em vigor)" : ""}
      </p>
      <p className="text-muted-foreground">
        {discountText(plan.discountKind, plan.discountValue)}.{" "}
        {dueDayText(plan.effectiveDueDay, plan.dueDay)}.
      </p>
      {plan.notes ? (
        <p className="text-muted-foreground wrap-anywhere whitespace-pre-line">{plan.notes}</p>
      ) : null}
      {plan.voidedAt ? (
        <p className="wrap-anywhere">
          Anulada por {who(plan.voidedByName, plan.voidedAt, timeZone)}.
          {plan.voidReason ? ` Motivo: ${plan.voidReason}` : ""}
        </p>
      ) : null}
      {control}
    </li>
  );
}

export function FinanceSection({
  slug,
  studentId,
  finance,
  plans,
  timeZone,
  canManage,
  stopping = false,
}: {
  slug: string;
  studentId: string;
  finance: StudentFinance;
  /** Planos ativos para o seletor (só para quem grava; vazio para o admin). */
  plans: PlanOption[];
  timeZone: string;
  /** Dono e financeiro (can.manageFinance). O admin só consulta. */
  canManage: boolean;
  /** Veio de cancelar a mensalidade de quem parou (STOP_PARAM). */
  stopping?: boolean;
}) {
  const { current, history, invoices, today } = finance;
  const canSubscribe = canSubscribeStudent(finance.studentStatus, finance.studentArchived);
  const lastEnded = lastEndedPlan(history);
  // Só sem plano atual: com um, antecipar o fim do anterior deixaria um mês sem plano no meio.
  const lastDay = current === null && lastEnded ? lastDayLimits(lastEnded) : null;
  const warning = openPlanWarning(finance, canManage);
  const ending = current
    ? null
    : endingPlanText(finance, {
        warned: warning !== null,
        canCorrect: canManage && lastDay !== null,
      });

  return (
    <div className="grid gap-5">
      {warning ? (
        <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0 wrap-anywhere">
            {warning.fact}
            <WritableOnly>
              {" "}
              {warning.owed ? (
                <>
                  <PlanNotice slug={slug} text={warning.owed} />{" "}
                </>
              ) : null}
              <PlanNotice slug={slug} text={warning.next} />
            </WritableOnly>
          </p>
        </div>
      ) : null}

      {/* Celular: uma linha por total. A partir de sm: dois blocos lado a lado. */}
      <dl className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 sm:flex-col sm:items-start sm:justify-start sm:gap-0.5">
          <dt className="text-sm">A receber</dt>
          <dd className="text-xl font-bold tabular-nums">{formatBRL(finance.pendingCents)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 sm:flex-col sm:items-start sm:justify-start sm:gap-0.5">
          <dt className="flex items-center gap-1.5 text-sm">
            {finance.overdueCents > 0 ? (
              <TriangleAlert className="text-destructive size-4 shrink-0" aria-hidden />
            ) : null}
            Vencido
          </dt>
          <dd className="text-xl font-bold tabular-nums">{formatBRL(finance.overdueCents)}</dd>
        </div>
      </dl>
      <p className="text-muted-foreground -mt-3 text-xs">
        Somas de todas as mensalidades em aberto e parciais do aluno. Vencido: vencimento antes de
        hoje.
      </p>

      <div className="grid gap-3">
        <h3 id={CURRENT_PLAN_ID} tabIndex={-1} className="w-fit text-base">
          Plano atual
        </h3>
        {current ? (
          <CurrentPlan plan={current} today={today} />
        ) : ending ? (
          <p className="flex items-start gap-2 text-sm wrap-anywhere">
            <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
            {ending}
          </p>
        ) : (
          <p className="text-muted-foreground flex items-start gap-2 text-sm">
            <CircleSlash className="mt-0.5 size-4 shrink-0" aria-hidden />
            Sem plano: o aluno não recebe mensalidade.
          </p>
        )}
        {current ? (
          <p className="text-muted-foreground text-xs">
            Valor previsto com o preço atual do plano. Mensalidades já geradas não mudam.
          </p>
        ) : null}
        {canManage ? (
          <SubscriptionControls
            slug={slug}
            studentId={studentId}
            current={
              current
                ? {
                    id: current.id,
                    planName: current.planName,
                    startsOn: current.startsOn,
                    charges: current.expectedAmountCents > 0 && !finance.studentArchived,
                    discountKind: current.discountKind,
                    discountValue: current.discountValue,
                    dueDay: current.dueDay,
                    billedCompetences: current.billedCompetences,
                    voidNotice: voidNotice(current, finance),
                  }
                : null
            }
            redo={linkToRedo(finance, plans, timeZone)}
            lastEnded={lastEnded && { endsOn: lastEnded.endsOn, canCorrect: lastDay !== null }}
            plans={plans}
            today={today}
            defaultDueDay={finance.defaultDueDay}
            canSubscribe={canSubscribe}
            plansHref={financePlansPath(slug)}
            arrival={stopping ? stopShortcut(finance) : null}
            cancelReason={lastCancelReason(finance, current?.id)}
          />
        ) : (
          <p className="text-muted-foreground text-sm">
            Para mudar o plano ou registrar pagamentos, fale com o dono ou o financeiro.
          </p>
        )}
      </div>

      <div className="grid gap-3">
        <h3 className="text-base">Últimas mensalidades</h3>
        {invoices.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma mensalidade gerada ainda.</p>
        ) : (
          <ul className="grid gap-3">
            {invoices.map((invoice) => (
              <InvoiceItem
                key={invoice.id}
                invoice={invoice}
                slug={slug}
                today={today}
                timeZone={timeZone}
                canManage={canManage}
              />
            ))}
          </ul>
        )}
        {invoices.length >= STUDENT_INVOICES_LIMIT ? (
          <p className="text-muted-foreground text-xs">
            Mostrando as {STUDENT_INVOICES_LIMIT} mais recentes. As outras estão na tela{" "}
            <Link
              href={financePath(slug)}
              className="text-primary font-semibold underline-offset-4 hover:underline"
            >
              Financeiro
            </Link>
            , mês a mês.
          </p>
        ) : null}
      </div>

      {history.length > 0 ? (
        <details className="rounded-lg border">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 py-2 font-semibold">
            Planos anteriores ({history.length})
          </summary>
          <ol className="grid gap-3 border-t p-4">
            {history.map((plan) => {
              const label = planLabel(plan);
              return (
                <HistoryItem
                  key={plan.id}
                  plan={plan}
                  today={today}
                  timeZone={timeZone}
                  control={
                    canManage ? (
                      <>
                        <CorrectLastDay
                          slug={slug}
                          subscriptionId={plan.id}
                          label={label}
                          endsOn={plan.endsOn}
                          limits={plan.id === lastEnded?.id ? lastDay : null}
                        />
                        <VoidPastSubscription
                          slug={slug}
                          subscriptionId={plan.id}
                          label={label}
                          notice={voidNotice(plan, finance)}
                          billedCompetences={plan.billedCompetences}
                          voided={plan.voidedAt !== null}
                          cancelReason={lastCancelReason(finance, plan.id)}
                        />
                      </>
                    ) : null
                  }
                />
              );
            })}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
