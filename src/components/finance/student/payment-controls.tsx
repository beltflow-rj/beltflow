"use client";

import { HandCoins, Undo2 } from "lucide-react";
import { type ReactNode, type Ref, useId, useRef } from "react";

import {
  PAYMENT_AMOUNT_HINT,
  PAYMENT_DATE_HINT,
  PAYMENT_REFERENCE_HINT,
} from "@/components/finance/invoices/view";
import { Field, FormFields, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { recordPaymentAction, reversePaymentAction } from "@/features/finance/actions";
import { PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { PAYMENT_FIELDS, REASON_FIELDS } from "@/lib/finance/form-data";
import type { ActionState } from "@/lib/forms";
import { FINANCE_LIMITS as L, PAYMENT_METHODS } from "@/lib/validations/finance";

import { useRefresh, useRefreshWhenClosed, useRequestId } from "../use-request-id";
import { InlineResult, useInlineForm } from "./inline-form";
import { useAttemptAction } from "./use-attempt-action";
import { centsToInput } from "./view";

/**
 * "Registrar pagamento" de uma mensalidade em aberto ou parcial (dono e financeiro). Integral ou
 * parcial (D-S5-2): o valor sugerido é o que falta. Fica montado mesmo depois que a mensalidade
 * fica paga, para a confirmação continuar na tela.
 */
export function RecordPayment({
  slug,
  invoiceId,
  label,
  balanceCents,
  payable,
  today,
}: {
  slug: string;
  invoiceId: string;
  /** Mês da mensalidade ("dezembro de 2026"), para o nome acessível do botão. */
  label: string;
  balanceCents: number;
  /** Em aberto ou parcial (pode receber pagamento agora). */
  payable: boolean;
  today: string;
}) {
  const [state, formAction, pending, sent] = useAttemptAction(
    recordPaymentAction.bind(null, slug, invoiceId),
    PAYMENT_FIELDS,
  );
  const amountId = `field-pay-amount-${invoiceId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, amountId, triggerRef, resultRef);
  // Aqui, e não dentro do formulário: ele remonta a cada resposta (key), e o erro novo já nasceria
  // visto, sem levar o foco.
  const formRef = useRef<HTMLFormElement>(null);
  const { error, message, dismiss } = useFormError(
    state,
    () => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null,
  );
  const { requestId, renew } = useRequestId(state);
  const refresh = useRefresh();
  useRefreshWhenClosed(state, form.isOpen);
  const open = () => {
    renew();
    form.open();
  };

  if (!payable && !form.result) return null;

  return (
    <div className="grid gap-3">
      <InlineResult result={form.result} resultRef={resultRef} />
      {form.isOpen && payable ? (
        <PaymentForm
          key={state.attempt}
          ref={formRef}
          action={formAction}
          pending={pending}
          sent={sent}
          invoiceId={invoiceId}
          requestId={requestId}
          amountId={amountId}
          label={label}
          balanceCents={balanceCents}
          today={today}
          error={error}
          message={message}
          onCancel={() => {
            dismiss();
            form.close();
            // Depois de um erro, o envio pode ter sido gravado ou a mensalidade pode ter mudado.
            if (error) refresh();
          }}
        />
      ) : payable ? (
        <Button
          ref={triggerRef}
          type="button"
          className="h-11 w-fit px-4"
          aria-label={`Registrar pagamento de ${label}`}
          onClick={open}
        >
          <HandCoins aria-hidden />
          Registrar pagamento
        </Button>
      ) : null}
    </div>
  );
}

function PaymentForm({
  ref,
  action,
  pending,
  sent,
  invoiceId,
  requestId,
  amountId,
  label,
  balanceCents,
  today,
  error,
  message,
  onCancel,
}: {
  ref: Ref<HTMLFormElement>;
  action: (formData: FormData) => void;
  /** Há um pagamento desta mensalidade no ar, enviado daqui ou antes de fechar e abrir de novo. */
  pending: boolean;
  /** O que está no ar. */
  sent: Record<string, string> | null;
  invoiceId: string;
  requestId: string;
  amountId: string;
  label: string;
  balanceCents: number;
  today: string;
  error: ActionState<unknown> | null;
  message: ReactNode;
  onCancel: () => void;
}) {
  const typed = sent ?? error?.values;
  const errors = error?.fieldErrors;
  const id = (name: string) => `field-pay-${name}-${invoiceId}`;

  return (
    <form
      ref={ref}
      action={action}
      noValidate
      className="grid gap-4 rounded-lg border p-3"
      aria-label={`Registrar pagamento de ${label}`}
    >
      <input type="hidden" name="requestId" value={requestId} />
      {message}
      <FormFields locked={pending} legend="Dados do pagamento">
        <Field
          id={amountId}
          name="amount"
          label="Valor recebido (R$)"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={typed?.amount ?? centsToInput(balanceCents)}
          hint={PAYMENT_AMOUNT_HINT}
          errors={errors?.amount}
        />
        <Field
          id={id("date")}
          name="paidOn"
          type="date"
          label="Data do pagamento"
          max={today}
          defaultValue={typed?.paidOn ?? today}
          hint={PAYMENT_DATE_HINT}
          errors={errors?.paidOn}
        />
        <SelectField
          id={id("method")}
          name="method"
          label="Forma de pagamento"
          defaultValue={typed?.method ?? "pix"}
          errors={errors?.method}
          className="[&_select]:h-11"
        >
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {PAYMENT_METHOD_LABELS[m]}
            </option>
          ))}
        </SelectField>
        <Field
          id={id("reference")}
          name="reference"
          label="Referência (opcional)"
          autoComplete="off"
          maxLength={L.referenceMax}
          defaultValue={typed?.reference ?? ""}
          hint={PAYMENT_REFERENCE_HINT}
          errors={errors?.reference}
        />
      </FormFields>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Registrando…" sending={pending}>
          <HandCoins aria-hidden />
          Registrar pagamento
        </SubmitButton>
        <Button type="button" variant="ghost" className="h-11" onClick={onCancel}>
          Voltar
        </Button>
      </div>
    </form>
  );
}

/**
 * "Estornar" um pagamento ativo (dono e financeiro), com motivo de 10 a 300 caracteres. Nada se
 * apaga: o pagamento fica no histórico, riscado, com o motivo, quem e quando.
 */
export function ReversePayment({
  slug,
  paymentId,
  label,
  reversed,
}: {
  slug: string;
  paymentId: string;
  /** "R$ 90,00 em 05/12/2026", para o nome acessível do botão. */
  label: string;
  reversed: boolean;
}) {
  const [state, formAction, pending, sent] = useAttemptAction(
    reversePaymentAction.bind(null, slug, paymentId),
    REASON_FIELDS,
  );
  const reasonId = `field-reverse-reason-${paymentId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, reasonId, triggerRef, resultRef);
  const { error, message, dismiss } = useFormError(state, () => document.getElementById(reasonId));
  const descriptionId = useId();
  const refresh = useRefresh();
  useRefreshWhenClosed(state, form.isOpen);

  if (reversed && !form.result) return null;

  return (
    <div className="grid gap-3">
      <InlineResult result={form.result} resultRef={resultRef} />
      {reversed ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          noValidate
          className="grid gap-3 rounded-lg border p-3"
          aria-label={`Estornar pagamento de ${label}`}
        >
          {message}
          <FormFields locked={pending} legend="Estorno">
            <TextareaField
              id={reasonId}
              name="reason"
              label="Motivo do estorno"
              hint={`De ${L.reversalReasonMin} a ${L.reversalReasonMax} caracteres.`}
              minLength={L.reversalReasonMin}
              maxLength={L.reversalReasonMax}
              rows={3}
              defaultValue={(sent ?? error?.values)?.reason ?? ""}
              errors={error?.fieldErrors?.reason}
            />
          </FormFields>
          <p id={descriptionId} className="text-sm">
            O pagamento fica no histórico, riscado, com o motivo. Se faltar valor, a mensalidade
            volta a ficar em aberto.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              variant="destructive"
              pendingLabel="Estornando…"
              sending={pending}
              aria-describedby={descriptionId}
            >
              Confirmar estorno
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => {
                dismiss();
                form.close();
                if (error) refresh();
              }}
            >
              Voltar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 w-fit px-4"
          aria-label={`Estornar pagamento de ${label}`}
          onClick={form.open}
        >
          <Undo2 aria-hidden />
          Estornar
        </Button>
      )}
    </div>
  );
}
