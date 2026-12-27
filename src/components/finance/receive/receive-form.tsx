"use client";

import { HandCoins, RotateCw } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { Field, FormFields, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { ChoicePills } from "@/components/leads/choice-pills";
import { Button } from "@/components/ui/button";
import { translateDbError } from "@/lib/errors";
import { CASH_METHODS } from "@/lib/finance/cash";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText, parseBRLToCents } from "@/lib/finance/money";
import { receivedPath } from "@/lib/finance/paths";
import { type OpenInvoice, paymentSentence, RECEIVE_MESSAGES } from "@/lib/finance/receive";
import type { ActionState } from "@/lib/forms";
import { formatDateBR } from "@/lib/students/domain";
import { amountProblem } from "@/lib/validations/finance";

import { centsToInput } from "../student/view";

/** Só um aberto por vez. */
export const RECEIVE_FORM_ID = "receive-form";

export type Draft = {
  /** Como a pessoa escreveu ("120,00"): é o que vai ao servidor. */
  amount: string;
  amountCents: number;
  method: PaymentMethod;
  paidOn: string;
};

/**
 * Quanto, em quê e quando. O valor já vem com o que falta, a data, com hoje, e a forma se escolhe: é ela que faz o acerto
 * do dia bater. A frase em cima do botão repete o nome, o mês e o valor, e o botão diz quanto entra.
 */
export function ReceiveForm({
  slug,
  invoice,
  today,
  yesterday,
  pending,
  waiting,
  reply,
  onSend,
  onClose,
}: {
  slug: string;
  invoice: OpenInvoice;
  today: string;
  yesterday: string;
  pending: boolean;
  /** O envio ficou sem resposta: os campos param, e só ele sai de novo. */
  waiting: boolean;
  /** A resposta com erro deste formulário. */
  reply: ActionState<unknown> | null;
  onSend: (draft: Draft) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(() => centsToInput(invoice.balanceCents));
  const [method, setMethod] = useState<PaymentMethod | undefined>();
  /** A escolha, e não a data: a tela que virou a noite aberta não guarda "Hoje" com o dia de ontem. */
  const [when, setWhen] = useState<"today" | "yesterday">("today");
  const paidOn = when === "today" ? today : yesterday;
  const [openedOn] = useState(today);
  /** O que faltou preencher, dito aqui, sem ir ao servidor. */
  const [local, setLocal] = useState<ActionState | null>(null);
  const { message, error } = useFormError(local ?? reply ?? { status: "idle" });

  const cents = parseBRLToCents(amount);
  // A mesma frase dos outros campos de valor: "100.5" não é zero, é o jeito de escrever.
  const wrongAmount =
    amountProblem(amount) ??
    (cents! > invoice.balanceCents
      ? translateDbError({ message: "payment_exceeds_balance" })
      : null);
  const ready = !wrongAmount && method !== undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!ready) {
      setLocal({
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: {
          ...(wrongAmount ? { amount: [wrongAmount] } : {}),
          ...(method ? {} : { method: [translateDbError({ message: "invalid_payment_method" })] }),
        },
      });
      return;
    }
    setLocal(null);
    onSend({ amount, amountCents: cents!, method, paidOn });
  };

  return (
    <form
      id={RECEIVE_FORM_ID}
      tabIndex={-1}
      onSubmit={submit}
      noValidate
      aria-label={`Receber de ${invoice.studentName}`}
      className="grid min-w-0 scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border p-3 outline-none sm:p-4"
    >
      {message}
      <FormFields locked={pending || waiting} legend="Dados do pagamento" className="gap-5">
        <Field
          id="receive-amount"
          name="amount"
          label="Valor recebido (R$)"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          hint="Se a pessoa pagou só uma parte, mude o valor."
          errors={error?.fieldErrors?.amount}
          className="[&_input]:h-12 [&_input]:text-lg [&_input]:font-bold"
        />
        <ChoicePills
          name="method"
          legend="Forma de pagamento"
          options={CASH_METHODS.map((value) => ({ value, label: PAYMENT_METHOD_LABELS[value] }))}
          value={method ?? ("" as PaymentMethod)}
          onValueChange={setMethod}
          errors={error?.fieldErrors?.method}
        />
        <ChoicePills
          name="paidOn"
          legend="Quando pagou"
          options={[
            { value: "today", label: `Hoje, ${formatDateBR(today).slice(0, 5)}` },
            { value: "yesterday", label: `Ontem, ${formatDateBR(yesterday).slice(0, 5)}` },
          ]}
          value={when}
          onValueChange={setWhen}
          errors={error?.fieldErrors?.paidOn}
        />
      </FormFields>
      {openedOn === today || error ? null : (
        <p role="status" className="text-sm font-semibold">
          {RECEIVE_MESSAGES.dayChanged}
        </p>
      )}
      <div aria-live="polite" className="bg-info-soft rounded-2xl px-4 py-3 text-sm">
        {ready ? (
          <>
            <p>Confira antes de registrar:</p>
            <p className="font-bold wrap-anywhere">
              {paymentSentence(invoice, { amountCents: cents!, method, paidOn }, today)}
            </p>
            {cents! < invoice.balanceCents ? (
              <p>Vão faltar {formatBRLInText(invoice.balanceCents - cents!)} deste mês.</p>
            ) : null}
          </>
        ) : wrongAmount ? (
          <p>Confira o valor.</p>
        ) : (
          <p>Escolha a forma de pagamento.</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton
          variant="action"
          className="max-sm:w-full max-sm:px-3"
          pendingLabel="Registrando…"
          sending={pending}
        >
          {waiting ? "Repetir o envio" : ready ? `Registrar ${formatBRL(cents!)}` : "Registrar"}
          {waiting ? <RotateCw aria-hidden /> : <HandCoins className="max-sm:hidden" aria-hidden />}
        </SubmitButton>
        {waiting ? (
          <Link
            href={receivedPath(slug)}
            className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full px-2 text-sm font-bold underline underline-offset-4 outline-none focus-visible:ring-3"
          >
            Ver em Recebi hoje
          </Link>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="h-11 px-4"
            disabled={pending}
            onClick={onClose}
          >
            Voltar
          </Button>
        )}
      </div>
    </form>
  );
}
