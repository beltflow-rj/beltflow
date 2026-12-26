"use client";

import { Ban, HandCoins } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { useReportRow } from "@/components/app/row-results";
import {
  Field,
  FormFields,
  FormMessage,
  SubmitButton,
  useFormError,
} from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { cancelInvoiceAction, recordPaymentAction } from "@/features/finance/actions";
import { PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import {
  type CancelResult,
  PAYMENT_FIELDS,
  type PaymentResult,
  REASON_FIELDS,
} from "@/lib/finance/form-data";
import { formatBRL, parseBRLToCents } from "@/lib/finance/money";
import type { ActionState } from "@/lib/forms";
import { FINANCE_LIMITS, PAYMENT_METHODS } from "@/lib/validations/finance";

import { useAttemptAction } from "../student/use-attempt-action";
import { useRefresh, useRefreshWhenClosed, useRequestId } from "../use-request-id";
import { FinanceSheet } from "./finance-sheet";
import { StopChargingLink } from "./invoice-rows";
import {
  billAgainText,
  CANCEL_NEEDS_REVERSAL_TEXT,
  centsToInput,
  type InvoiceRowActions,
  PAYMENT_AMOUNT_HINT,
  PAYMENT_DATE_HINT,
  PAYMENT_REFERENCE_HINT,
} from "./view";

export type InvoiceActionsInvoice = {
  id: string;
  studentName: string;
  studentArchived: boolean;
  /** "dezembro de 2026". */
  monthLabel: string;
  amountCents: number;
  paidCents: number;
  balanceCents: number;
};

type Props = {
  slug: string;
  invoice: InvoiceActionsInvoice;
  actions: InvoiceRowActions;
  /** Hoje no fuso da academia: data sugerida e limite do pagamento. */
  today: string;
};

/** Primeiro campo marcado com erro dentro do formulário (na ordem dos campos). */
function firstErrorField(
  form: HTMLFormElement | null,
  state: ActionState<unknown>,
  order: readonly string[],
): HTMLElement | null {
  const name = order.find((n) => state.fieldErrors?.[n]?.length);
  const el = name ? form?.elements.namedItem(name) : null;
  return el instanceof HTMLElement ? el : null;
}

/**
 * "Registrar pagamento" e "Cancelar mensalidade" de uma linha da lista, só para dono e financeiro
 * (a página nem renderiza este componente para o admin). Cada ação abre uma folha (FinanceSheet)
 * com o formulário; o servidor confere tudo de novo (papel, academia da URL, saldo, data) e a
 * RPC decide. No erro, a folha fica aberta com o que foi digitado e o foco vai ao campo marcado;
 * no sucesso, ela fecha, a mensagem aparece na linha e recebe o foco. Sem conexão, o erro fica no
 * formulário (useAttemptAction).
 */
export function InvoiceActions({ slug, invoice, actions, today }: Props) {
  const [sheet, setSheet] = useState<"pay" | "cancel" | null>(null);
  const payFormRef = useRef<HTMLFormElement>(null);
  const cancelFormRef = useRef<HTMLFormElement>(null);
  const payTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelTriggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const ids = useId();
  const userId = useOpenedBy();

  // Em "A receber", "Vence em breve" e "Vencidas", a linha sai da lista junto com a resposta: quem a mostra é a lista
  // (InvoiceRows), que diz de quem e quanto, porque a linha não está mais ali para dizer.
  const reportRow = useReportRow();
  const [payState, payAction, payPending, payInFlight] = useAttemptAction<PaymentResult>(
    async (prev, formData) => {
      const next = await recordPaymentAction(slug, invoice.id, userId, prev, formData);
      if (next.status === "success") {
        const cents = parseBRLToCents(String(formData.get("amount") ?? ""));
        const amount = cents === null ? "" : `: ${formatBRL(cents)}`;
        reportRow(invoice.id, {
          ...next,
          message: `${next.message} ${invoice.studentName}, ${invoice.monthLabel}${amount}.`,
        });
      }
      return next;
    },
    PAYMENT_FIELDS,
  );
  const [cancelState, cancelAction, cancelPending, cancelInFlight] = useAttemptAction<CancelResult>(
    async (prev, formData) => {
      const next = await cancelInvoiceAction(slug, invoice.id, userId, prev, formData);
      if (next.status === "success") reportRow(invoice.id, next);
      return next;
    },
    REASON_FIELDS,
  );

  const { requestId, renew } = useRequestId(payState);
  const refresh = useRefresh();
  // A folha trava no envio, mas o navegador a fecha com o Esc repetido.
  useRefreshWhenClosed(payState, sheet === "pay");
  useRefreshWhenClosed(cancelState, sheet === "cancel");
  const payError = useFormError(
    payState,
    useCallback(() => firstErrorField(payFormRef.current, payState, PAYMENT_FIELDS), [payState]),
  );
  const cancelError = useFormError(
    cancelState,
    useCallback(
      () => firstErrorField(cancelFormRef.current, cancelState, REASON_FIELDS),
      [cancelState],
    ),
  );

  // O resultado de sucesso fica na linha até a folha ser aberta de novo. A folha fecha sozinha
  // quando o estado que chegou é um sucesso que ainda não foi visto.
  const [seenPay, setSeenPay] = useState<ActionState<PaymentResult>>(payState);
  const [seenCancel, setSeenCancel] = useState<ActionState<CancelResult>>(cancelState);
  const paySucceeded = payState.status === "success" && payState !== seenPay;
  const cancelSucceeded = cancelState.status === "success" && cancelState !== seenCancel;
  const payOpen = sheet === "pay" && !paySucceeded;
  const cancelOpen = sheet === "cancel" && !cancelSucceeded;

  function openPay() {
    renew();
    payError.dismiss();
    setSeenPay(payState);
    setSeenCancel(cancelState);
    setSheet("pay");
  }

  function openCancel() {
    cancelError.dismiss();
    setSeenPay(payState);
    setSeenCancel(cancelState);
    setSheet("cancel");
  }

  /** A folha fechou (Fechar, Voltar, Esc ou sucesso): o foco volta para um lugar que existe. */
  function closed(kind: "pay" | "cancel") {
    setSheet(null);
    // Depois de um erro, o envio pode ter sido gravado ou a mensalidade pode ter mudado: a lista se
    // atualiza agora, e não com a folha aberta, que sairia da tela com a mensagem.
    if ((kind === "pay" ? payError : cancelError).error) refresh();
    const succeeded = kind === "pay" ? paySucceeded : cancelSucceeded;
    const trigger = kind === "pay" ? payTriggerRef.current : cancelTriggerRef.current;
    // Depois do sucesso o botão pode sumir (mensalidade paga ou cancelada): o foco vai à mensagem.
    requestAnimationFrame(() => {
      if (succeeded || !trigger?.isConnected) resultRef.current?.focus();
      else trigger.focus();
    });
  }

  // O navegador fecha a folha travada com o Esc repetido: aberta de novo no meio do envio, ela mostra o que está no ar.
  const sentPay = payInFlight ?? payError.error?.values;
  const sentCancel = cancelInFlight ?? cancelError.error?.values;
  const method =
    sentPay?.method && (PAYMENT_METHODS as readonly string[]).includes(sentPay.method)
      ? sentPay.method
      : "pix";
  // Cada valor numa peça só: "R$" e o número nunca quebram em linhas diferentes no celular.
  const money = (cents: number) => <span className="whitespace-nowrap">{formatBRL(cents)}</span>;
  const valuesLine = (
    <>
      Valor {money(invoice.amountCents)}, pago {money(invoice.paidCents)}, falta{" "}
      {money(invoice.balanceCents)}.
    </>
  );

  return (
    <div className="grid gap-2">
      {actions.pay || actions.cancel ? (
        <div className="flex flex-wrap gap-2">
          {actions.pay ? (
            <Button
              ref={payTriggerRef}
              type="button"
              className="h-11 flex-1 px-4 sm:flex-none"
              onClick={openPay}
            >
              <HandCoins aria-hidden />
              Registrar pagamento
              <span className="sr-only">
                : {invoice.studentName}, {invoice.monthLabel}
              </span>
            </Button>
          ) : null}
          {actions.cancel ? (
            <Button
              ref={cancelTriggerRef}
              type="button"
              variant="outline"
              className="h-11 flex-1 px-4 sm:flex-none"
              onClick={openCancel}
            >
              <Ban aria-hidden />
              Cancelar mensalidade
              <span className="sr-only">
                : {invoice.studentName}, {invoice.monthLabel}
              </span>
            </Button>
          ) : null}
        </div>
      ) : null}
      {actions.cancelNeedsReversal ? (
        <p className="text-muted-foreground text-xs">{CANCEL_NEEDS_REVERSAL_TEXT}</p>
      ) : null}

      <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {paySucceeded && sheet === null ? <FormMessage state={payState} /> : null}
        {cancelSucceeded && sheet === null ? (
          <>
            <FormMessage state={cancelState} />
            <StopChargingLink slug={slug} state={cancelState} />
          </>
        ) : null}
      </div>

      <FinanceSheet
        open={payOpen}
        onClose={() => closed("pay")}
        locked={payPending}
        title="Registrar pagamento"
        description={
          <>
            <p>
              {invoice.studentName}, mensalidade de {invoice.monthLabel}.
            </p>
            <p>{valuesLine}</p>
          </>
        }
      >
        <form ref={payFormRef} action={payAction} noValidate className="grid gap-4">
          <input type="hidden" name="requestId" value={requestId} />
          {payError.message}
          <FormFields locked={payPending} legend="Dados do pagamento">
            <Field
              id={`${ids}-amount`}
              name="amount"
              label="Valor recebido (R$)"
              inputMode="decimal"
              autoComplete="off"
              required
              defaultValue={sentPay?.amount ?? centsToInput(invoice.balanceCents)}
              hint={PAYMENT_AMOUNT_HINT}
              errors={payError.error?.fieldErrors?.amount}
              data-autofocus
            />
            <Field
              id={`${ids}-paidOn`}
              name="paidOn"
              type="date"
              label="Data do pagamento"
              max={today}
              required
              defaultValue={sentPay?.paidOn ?? today}
              hint={PAYMENT_DATE_HINT}
              errors={payError.error?.fieldErrors?.paidOn}
            />
            {/* <select> nativo só lê o padrão ao montar: a key remonta com o valor enviado. */}
            <SelectField
              key={`method:${method}`}
              id={`${ids}-method`}
              name="method"
              label="Forma de pagamento"
              defaultValue={method}
              required
              errors={payError.error?.fieldErrors?.method}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </SelectField>
            <Field
              id={`${ids}-reference`}
              name="reference"
              label="Referência (opcional)"
              maxLength={FINANCE_LIMITS.referenceMax}
              autoComplete="off"
              defaultValue={sentPay?.reference ?? ""}
              hint={PAYMENT_REFERENCE_HINT}
              errors={payError.error?.fieldErrors?.reference}
            />
          </FormFields>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              pendingLabel="Registrando…"
              sending={payPending}
              className="flex-1 sm:flex-none"
            >
              <HandCoins aria-hidden />
              Registrar pagamento
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-4"
              disabled={payPending}
              onClick={() => setSheet(null)}
            >
              Voltar
            </Button>
          </div>
        </form>
      </FinanceSheet>

      <FinanceSheet
        open={cancelOpen}
        onClose={() => closed("cancel")}
        locked={cancelPending}
        title="Cancelar mensalidade"
        description={
          <>
            <p>
              {invoice.studentName}, mensalidade de {invoice.monthLabel},{" "}
              {money(invoice.amountCents)}.
            </p>
            <p>
              Ela continua na lista como cancelada e sai do previsto do mês. Não dá para desfazer.{" "}
              {billAgainText(invoice.studentArchived)}
            </p>
          </>
        }
      >
        <form ref={cancelFormRef} action={cancelAction} noValidate className="grid gap-4">
          {cancelError.message}
          <FormFields locked={cancelPending} legend="Cancelamento">
            <TextareaField
              id={`${ids}-reason`}
              name="reason"
              label="Motivo"
              required
              minLength={FINANCE_LIMITS.cancelReasonMin}
              maxLength={FINANCE_LIMITS.cancelReasonMax}
              rows={3}
              defaultValue={sentCancel?.reason ?? ""}
              hint={`De ${FINANCE_LIMITS.cancelReasonMin} a ${FINANCE_LIMITS.cancelReasonMax} caracteres. Ex.: aluno trancou a matrícula, cobrança errada.`}
              errors={cancelError.error?.fieldErrors?.reason}
              data-autofocus
            />
          </FormFields>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              variant="destructive"
              pendingLabel="Cancelando…"
              sending={cancelPending}
              className="flex-1 sm:flex-none"
            >
              <Ban aria-hidden />
              Cancelar mensalidade
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-4"
              disabled={cancelPending}
              onClick={() => setSheet(null)}
            >
              Voltar
            </Button>
          </div>
        </form>
      </FinanceSheet>
    </div>
  );
}
