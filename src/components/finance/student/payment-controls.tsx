"use client";

import { HandCoins, Undo2 } from "lucide-react";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  PAYMENT_AMOUNT_HINT,
  PAYMENT_DATE_HINT,
  PAYMENT_REFERENCE_HINT,
} from "@/components/finance/invoices/view";
import { Field, FormMessage, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { recordPaymentAction, reversePaymentAction } from "@/features/finance/actions";
import { PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { PAYMENT_FIELDS, REASON_FIELDS } from "@/lib/finance/form-data";
import { FINANCE_LIMITS as L, PAYMENT_METHODS } from "@/lib/validations/finance";

import { type AttemptState, useAttemptAction } from "./use-attempt-action";
import { centsToInput } from "./view";

/**
 * Abre e fecha um formulário no próprio lugar e guarda o resultado. Uma resposta de sucesso
 * depois de abrir fecha o formulário e deixa a confirmação, que recebe o foco (o botão de envio
 * sumiu). `opened` guarda o número da resposta quando abriu.
 */
function useInlineForm<T>(
  state: AttemptState<T>,
  fieldId: string,
  triggerRef: RefObject<HTMLButtonElement | null>,
  resultRef: RefObject<HTMLDivElement | null>,
) {
  const [opened, setOpened] = useState<number | null>(null);
  const done = opened !== null && state.status === "success" && state.attempt > opened;
  const isOpen = opened !== null && !done;
  const result = done ? state : null;

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result, resultRef]);

  return {
    isOpen,
    result,
    open() {
      flushSync(() => setOpened(state.attempt));
      document.getElementById(fieldId)?.focus();
    },
    close() {
      flushSync(() => setOpened(null));
      triggerRef.current?.focus();
    },
  };
}

function Result<T>({
  result,
  resultRef,
}: {
  result: AttemptState<T> | null;
  resultRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
      {result ? <FormMessage state={result} /> : null}
    </div>
  );
}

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
  const [state, formAction] = useAttemptAction(
    recordPaymentAction.bind(null, slug, invoiceId),
    PAYMENT_FIELDS,
  );
  const amountId = `field-pay-amount-${invoiceId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, amountId, triggerRef, resultRef);
  // Id do envio, novo a cada abertura do formulário: um reenvio não grava outro pagamento.
  const [requestId, setRequestId] = useState("");
  const open = () => {
    setRequestId(crypto.randomUUID());
    form.open();
  };

  if (!payable && !form.result) return null;

  return (
    <div className="grid gap-3">
      <Result result={form.result} resultRef={resultRef} />
      {form.isOpen && payable ? (
        <PaymentForm
          key={state.attempt}
          state={state}
          action={formAction}
          invoiceId={invoiceId}
          requestId={requestId}
          amountId={amountId}
          label={label}
          balanceCents={balanceCents}
          today={today}
          onCancel={form.close}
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
  state,
  action,
  invoiceId,
  requestId,
  amountId,
  label,
  balanceCents,
  today,
  onCancel,
}: {
  state: AttemptState<{ paymentId: string }>;
  action: (formData: FormData) => void;
  invoiceId: string;
  requestId: string;
  amountId: string;
  label: string;
  balanceCents: number;
  today: string;
  onCancel: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { message, dismiss } = useFormError(state, () => {
    const field = Object.keys(state.fieldErrors ?? {})[0];
    return field
      ? (formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`) ?? null)
      : null;
  });
  const typed = state.status === "error" ? state.values : undefined;
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const id = (name: string) => `field-pay-${name}-${invoiceId}`;

  return (
    <form
      ref={formRef}
      action={action}
      noValidate
      className="grid gap-4 rounded-lg border p-3"
      aria-label={`Registrar pagamento de ${label}`}
    >
      <input type="hidden" name="requestId" value={requestId} />
      {message}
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
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Registrando…">
          <HandCoins aria-hidden />
          Registrar pagamento
        </SubmitButton>
        <Button
          type="button"
          variant="ghost"
          className="h-11"
          onClick={() => {
            dismiss();
            onCancel();
          }}
        >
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
  const [state, formAction] = useAttemptAction(
    reversePaymentAction.bind(null, slug, paymentId),
    REASON_FIELDS,
  );
  const reasonId = `field-reverse-reason-${paymentId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, reasonId, triggerRef, resultRef);
  const { message, dismiss } = useFormError(state, () => document.getElementById(reasonId));
  const descriptionId = useId();

  if (reversed && !form.result) return null;

  return (
    <div className="grid gap-3">
      <Result result={form.result} resultRef={resultRef} />
      {reversed ? null : form.isOpen ? (
        <form
          key={state.attempt}
          action={formAction}
          noValidate
          className="grid gap-3 rounded-lg border p-3"
          aria-label={`Estornar pagamento de ${label}`}
        >
          {message}
          <TextareaField
            id={reasonId}
            name="reason"
            label="Motivo do estorno"
            hint={`De ${L.reversalReasonMin} a ${L.reversalReasonMax} caracteres.`}
            minLength={L.reversalReasonMin}
            maxLength={L.reversalReasonMax}
            rows={3}
            defaultValue={state.status === "error" ? (state.values?.reason ?? "") : ""}
            errors={state.status === "error" ? state.fieldErrors?.reason : undefined}
          />
          <p id={descriptionId} className="text-sm">
            O pagamento fica no histórico, riscado, com o motivo. Se faltar valor, a mensalidade
            volta a ficar em aberto.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              variant="destructive"
              pendingLabel="Estornando…"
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
