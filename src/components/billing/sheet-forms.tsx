"use client";

import { type ReactNode, useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { z } from "zod";

import {
  Field,
  FormFields,
  FormMessage,
  focusReply,
  SubmitButton,
} from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import type { PreviewInvoicesState } from "@/features/billing/actions";
import {
  type Customization,
  customizationTargetText,
  DUE_DAY_MAX,
  DUE_DAY_MIN,
  type DueDayOutlook,
  dueDayText,
  type EndingInvoices,
  endingInvoicesText,
  formatBillingDate,
  formatBRL,
  formatPeriod,
  GRACE_DAYS_MAX,
  GRACE_DAYS_MIN,
  NOTES_MAX,
  parseBRLToCents,
  PAYMENT_REFERENCE_MAX,
  PILOT_END_TARGET_LABELS,
  PILOT_END_TARGETS,
  pilotUntilMax,
  PLAN_FEATURE_LABELS,
  PLAN_FEATURES,
  PLAN_NAME_MAX,
  type PlanFeature,
  PLATFORM_PAYMENT_METHOD_LABELS,
  PLATFORM_PAYMENT_METHODS,
  type PlatformPaymentMethod,
  REASON_MAX,
  REASON_MIN,
  type SubscriptionDiscount,
  SUSPENSION_REASON_LABELS,
  SUSPENSION_REASONS,
  TRIAL_EXTENSION_MAX,
  TRIAL_EXTENSION_MIN,
} from "@/lib/billing/domain";
import {
  ADD_CUSTOMIZATION_FIELDS,
  CANCEL_CONTRACT_FIELDS,
  CANCEL_INVOICE_FIELDS,
  CHANGE_PLAN_FIELDS,
  DISCOUNT_FIELDS,
  DISCOUNT_KIND_LABELS,
  DISCOUNT_KINDS,
  END_PILOT_FIELDS,
  endPilotSchema,
  EXTEND_TRIAL_FIELDS,
  GENERATE_INVOICES_FIELDS,
  PAYMENT_FIELDS,
  PAYMENT_REQUEST_ID_FIELD,
  paymentSchema,
  PILOT_FIELDS,
  pilotSchema,
  PLAN_FEATURES_FIELD,
  planValues,
  REACTIVATE_FIELDS,
  reasonSchema,
  REMOVE_CUSTOMIZATION_FIELDS,
  SUSPEND_FIELDS,
  suspendSchema,
  TERMS_FIELDS,
  TRIAL_END_FIELD,
  VOID_PAYMENT_FIELDS,
} from "@/features/billing/schemas";
import {
  type ActionState,
  formKey,
  formValues,
  initialActionState,
  settleFormAction,
  validationError,
} from "@/lib/forms";

import { useSheet } from "./billing-sheet";
import type { FormAction } from "./types";
import { cn } from "@/lib/utils";

// Os formulários das folhas da assinatura (Sprint 09a). Os nomes dos campos são os do contrato da
// frente APP (src/features/billing/schemas.ts, listas *_FIELDS). Nenhum formulário manda
// academy_id: a ação já vem com o slug (e o id da fatura ou do pagamento) no bind da página.
// Mudança de situação (pôr em piloto, encerrar piloto, suspender, reativar, encerrar contrato), a
// data do piloto, cancelamentos e o registro de pagamento pedem um passo de confirmação antes de
// gravar, que repete o que vai ser gravado (UX-B1, UX-B2). Todos os formulários usam noValidate: as
// mensagens são as do app (o mesmo Zod do servidor, conferido antes da confirmação), nunca os balões
// do navegador (UX-B3).

/** Centavos → texto do campo em reais ("79,90"), sem ponto flutuante. */
export function centsToInput(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  return `${Math.trunc(safe / 100)},${String(safe % 100).padStart(2, "0")}`;
}

type State = ActionState<unknown>;

type SheetForm = {
  state: State;
  action: (formData: FormData) => void;
  /** Há um envio desta folha no ar, daqui ou de antes de ela fechar e abrir de novo. */
  pending: boolean;
  /** O que está no ar. */
  sent: Record<string, string> | null;
  /** O que o campo mostra: o que está no ar, o que voltou com o erro ou o padrão. */
  value: (key: string, fallback: string) => string;
  errors: (key: string) => string[] | undefined;
};

/** O formulário envia pela folha, que fecha e mostra a confirmação no topo quando dá certo (useSheet). */
function useSheetForm(
  action: FormAction,
  fields: readonly string[] | ((formData: FormData) => Record<string, string>),
  successMessage: string,
): SheetForm {
  const { send, state, pending, sent } = useSheet();
  const shown = sent ?? (state.status === "error" ? state.values : undefined);
  return {
    state,
    action: (formData) =>
      send({
        run: (prev) => action(prev as ActionState<never>, formData),
        values: typeof fields === "function" ? fields(formData) : formValues(formData, [...fields]),
        successMessage,
      }),
    pending,
    sent,
    value: (key, fallback) => shown?.[key] ?? fallback,
    errors: (key) => state.fieldErrors?.[key],
  };
}

function ReasonField({
  form,
  errors,
  idPrefix,
  label = "Motivo",
  hint = "Fica no histórico da assinatura, que só a equipe BeltFlow vê.",
  name = "reason",
  required = true,
}: {
  form: SheetForm;
  /** Os erros do campo (do servidor ou da conferência antes de confirmar). */
  errors?: string[];
  idPrefix: string;
  label?: string;
  hint?: string;
  name?: string;
  required?: boolean;
}) {
  return (
    <TextareaField
      name={name}
      id={`${idPrefix}-${name}`}
      label={label}
      hint={hint ?? undefined}
      required={required}
      maxLength={REASON_MAX}
      rows={3}
      defaultValue={form.value(name, "")}
      errors={errors ?? form.errors(name)}
    />
  );
}

/** "Motivo: …" no passo de confirmação (o que vai para o histórico). */
function Echo({ label, value }: { label: string; value: string | undefined }) {
  const text = value?.trim();
  if (!text) return null;
  return (
    <span className="block break-words">
      {label}: <strong className="font-semibold whitespace-pre-line">{text}</strong>
    </span>
  );
}

/** Envio simples (sem confirmação): mudanças que não mexem na situação. */
function SimpleFooter({
  form,
  label,
  pendingLabel,
}: {
  form: SheetForm;
  label: string;
  pendingLabel: string;
}) {
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <SubmitButton pendingLabel={pendingLabel} sending={form.pending}>
        {label}
      </SubmitButton>
    </div>
  );
}

type ErrorsOf = (key: string) => string[] | undefined;

/**
 * Formulário com o passo de confirmação. "Continuar" confere os campos com o mesmo Zod do servidor
 * (os erros aparecem perto de cada campo, em português) e só então mostra a pergunta, que repete o
 * que vai ser gravado (`prompt` recebe os valores digitados). Os campos ficam montados (escondidos)
 * durante a confirmação, para irem junto no envio. Um erro do servidor volta aos campos. Com o envio
 * no ar, a pergunta fica, também na folha aberta de novo no meio dele, e "Voltar" para: ele traria de
 * volta os campos, e o valor corrigido ali sumiria com a resposta (FormFields).
 */
function ConfirmForm({
  form,
  fields,
  schema,
  prompt,
  confirmLabel,
  pendingLabel,
  confirmVariant = "default",
  continueLabel = "Continuar",
  children,
}: {
  form: SheetForm;
  /** Os nomes dos campos (para a conferência e para repetir os valores). */
  fields: readonly string[];
  /** O esquema do servidor (src/features/billing/schemas.ts). */
  schema?: z.ZodType;
  prompt: (values: Record<string, string>) => ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  /** `destructive` para suspender, encerrar e cancelar (UX-B1). */
  confirmVariant?: "default" | "destructive";
  continueLabel?: string;
  children: (errorsOf: ErrorsOf) => ReactNode;
}) {
  const { state, pending, sent } = form;
  const formRef = useRef<HTMLFormElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  // A confirmação e os erros conferidos aqui valem para a resposta em que foram pedidos: uma
  // resposta nova (com erro) volta para os campos sozinha, com o erro do servidor.
  const [confirmed, setConfirmed] = useState<{
    for: State;
    values: Record<string, string>;
  } | null>(null);
  const [checked, setChecked] = useState<{
    for: State;
    errors: Record<string, string[] | undefined>;
  } | null>(null);
  const asked = sent ?? (confirmed?.for === state ? confirmed.values : null);
  const localErrors = checked !== null && checked.for === state ? checked.errors : null;
  const errorsOf: ErrorsOf = (key) => (localErrors ? localErrors[key] : form.errors(key));

  function next() {
    const element = formRef.current;
    if (!element) return;
    const values = formValues(new FormData(element), [...fields]);
    if (schema) {
      const parsed = schema.safeParse(values);
      if (!parsed.success) {
        const invalid = validationError(parsed.error, values);
        flushSync(() => setChecked({ for: state, errors: invalid.fieldErrors ?? {} }));
        (element.querySelector<HTMLElement>("[aria-invalid=true]") ?? reviewRef.current)?.focus();
        return;
      }
    }
    flushSync(() => {
      setChecked(null);
      setConfirmed({ for: state, values });
    });
    confirmRef.current?.focus();
  }

  return (
    <form key={formKey(state)} ref={formRef} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <div ref={reviewRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {localErrors ? (
          <FormMessage state={{ status: "error", message: "Revise os campos destacados." }} />
        ) : null}
      </div>
      <div hidden={asked !== null} className="grid gap-4">
        {children(errorsOf)}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button ref={continueRef} type="button" className="h-11 rounded-full px-5" onClick={next}>
            {continueLabel}
          </Button>
        </div>
      </div>
      {asked ? (
        <div
          className={cn(
            "grid gap-3 rounded-2xl p-4",
            confirmVariant === "destructive" ? "bg-destructive/[0.06]" : "bg-muted/60",
          )}
          data-confirm-step
        >
          <div className="grid gap-1.5 text-sm text-pretty">{prompt(asked)}</div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              ref={confirmRef}
              variant={confirmVariant}
              pendingLabel={pendingLabel}
              sending={pending}
            >
              {confirmLabel}
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full px-4"
              disabled={pending}
              onClick={() => {
                flushSync(() => setConfirmed(null));
                continueRef.current?.focus();
              }}
            >
              Voltar
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

// ---------------------------------------------------------------------------- pagamento
/**
 * Registrar pagamento (UX-B2): o valor vem com o que falta pagar e a data com hoje (é o caso mais
 * comum), mas nada grava sem o passo de confirmação, que repete valor, data, forma, fatura e
 * academia. O id do envio é da folha (useSheet): sem resposta do servidor, reenviar ou fechar e abrir
 * não grava outro pagamento. Se o envio de antes gravou outros dados, ou alguém já cancelou aquele
 * pagamento, o banco recusa; ao fechar, a página se atualiza, e a folha abre com um id novo.
 */
export function PaymentForm({
  action,
  idPrefix,
  balanceCents,
  today,
  periodLabel,
  academyName,
}: {
  action: FormAction;
  idPrefix: string;
  /** O que falta pagar: sugerido no campo do valor. */
  balanceCents: number;
  today: string;
  /** "dezembro de 2026". */
  periodLabel: string;
  academyName: string;
}) {
  const form = useSheetForm(action, PAYMENT_FIELDS, "Pagamento registrado.");
  const { requestId } = useSheet();
  return (
    <ConfirmForm
      form={form}
      fields={PAYMENT_FIELDS}
      schema={paymentSchema(today)}
      continueLabel="Revisar pagamento"
      confirmLabel="Confirmar pagamento"
      pendingLabel="Registrando…"
      prompt={(v) => {
        const cents = parseBRLToCents(v.amount ?? "") ?? 0;
        const method = PLATFORM_PAYMENT_METHOD_LABELS[(v.method ?? "pix") as PlatformPaymentMethod];
        return (
          <>
            <span className="block">
              Registrar <strong>{formatBRL(cents)}</strong> pago em{" "}
              <strong>{v.paidOn ? formatBillingDate(v.paidOn) : ""}</strong> ({method}) na fatura de{" "}
              <strong>{periodLabel}</strong> de <strong>{academyName}</strong>?
            </span>
            {cents < balanceCents ? (
              <span className="text-muted-foreground block">
                Falta {formatBRL(balanceCents - cents)}: a fatura fica paga em parte.
              </span>
            ) : (
              <span className="text-muted-foreground block">A fatura fica paga.</span>
            )}
            <Echo label="Referência" value={v.reference} />
          </>
        );
      }}
    >
      {(errors) => (
        <>
          <input type="hidden" name={PAYMENT_REQUEST_ID_FIELD} value={requestId} />
          <p className="text-muted-foreground text-sm">
            Falta pagar <strong className="text-foreground">{formatBRL(balanceCents)}</strong>.
            Pagamento menor deixa a fatura paga em parte.
          </p>
          <Field
            name="amount"
            id={`${idPrefix}-amount`}
            label="Valor pago (R$)"
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={form.value("amount", centsToInput(balanceCents))}
            errors={errors("amount")}
          />
          <Field
            name="paidOn"
            id={`${idPrefix}-paidOn`}
            label="Data do pagamento"
            type="date"
            max={today}
            required
            defaultValue={form.value("paidOn", today)}
            errors={errors("paidOn")}
          />
          <SelectField
            name="method"
            id={`${idPrefix}-method`}
            label="Forma de pagamento"
            required
            defaultValue={form.value("method", "pix")}
            errors={errors("method")}
          >
            {PLATFORM_PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PLATFORM_PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </SelectField>
          <Field
            name="reference"
            id={`${idPrefix}-reference`}
            label="Referência (opcional)"
            hint="Ex.: o código da transação. Sem dado de aluno."
            maxLength={PAYMENT_REFERENCE_MAX}
            autoComplete="off"
            defaultValue={form.value("reference", "")}
            errors={errors("reference")}
          />
        </>
      )}
    </ConfirmForm>
  );
}

/** Cancelar um pagamento (estorno): marca como cancelado, nunca apaga. */
export function VoidPaymentForm({
  action,
  idPrefix,
  amountLabel,
}: {
  action: FormAction;
  idPrefix: string;
  amountLabel: string;
}) {
  const form = useSheetForm(
    action,
    VOID_PAYMENT_FIELDS,
    "Pagamento cancelado. A fatura foi recalculada.",
  );
  return (
    <ConfirmForm
      form={form}
      fields={VOID_PAYMENT_FIELDS}
      schema={reasonSchema}
      confirmVariant="destructive"
      prompt={(v) => (
        <>
          <span className="block">
            Cancelar o pagamento de <strong>{amountLabel}</strong>? Ele continua no histórico como
            cancelado e a fatura volta a ter esse valor em aberto.
          </span>
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar cancelamento"
      pendingLabel="Cancelando…"
    >
      {(errors) => <ReasonField form={form} errors={errors("reason")} idPrefix={idPrefix} />}
    </ConfirmForm>
  );
}

/** Cancelar uma fatura sem pagamento válido. */
export function CancelInvoiceForm({
  action,
  idPrefix,
  periodLabel,
  note,
}: {
  action: FormAction;
  idPrefix: string;
  periodLabel: string;
  /** Se dá para cobrar o mês depois (cancelInvoiceNote). */
  note: string;
}) {
  const form = useSheetForm(action, CANCEL_INVOICE_FIELDS, "Fatura cancelada.");
  return (
    <ConfirmForm
      form={form}
      fields={CANCEL_INVOICE_FIELDS}
      schema={reasonSchema}
      confirmVariant="destructive"
      prompt={(v) => (
        <>
          <span className="block">
            Cancelar a fatura de <strong>{periodLabel}</strong>? Ela continua na lista como
            cancelada e não entra no valor em aberto. {note}
          </span>
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar cancelamento"
      pendingLabel="Cancelando…"
    >
      {(errors) => <ReasonField form={form} errors={errors("reason")} idPrefix={idPrefix} />}
    </ConfirmForm>
  );
}

// ---------------------------------------------------------------------------- assinatura
export type PlanOption = { id: string; label: string };

export function ChangePlanForm({
  action,
  plans,
  currentPlanId,
  unpaidCustomization = false,
}: {
  action: FormAction;
  plans: PlanOption[];
  currentPlanId: string | null;
  /** Há personalização lançada e ainda não paga: ela sai se a academia subir de plano (VP7). */
  unpaidCustomization?: boolean;
}) {
  const form = useSheetForm(action, CHANGE_PLAN_FIELDS, "Plano alterado.");
  const fallback = plans.find((p) => p.id !== currentPlanId)?.id ?? "";
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <FormFields locked={form.pending} legend="Troca de plano">
        <SelectField
          name="planId"
          id="change-plan-planId"
          label="Novo plano"
          hint="O preço da versão escolhida vale para as próximas faturas. As já geradas não mudam."
          required
          defaultValue={form.value("planId", fallback)}
          errors={form.errors("planId")}
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
              {p.id === currentPlanId ? " (atual)" : ""}
            </option>
          ))}
        </SelectField>
        {unpaidCustomization ? (
          <p className="text-muted-foreground text-sm text-pretty">
            Subindo de plano, a personalização que ainda não foi paga sai da cobrança.
          </p>
        ) : null}
        <ReasonField form={form} idPrefix="change-plan" />
      </FormFields>
      <SimpleFooter form={form} label="Mudar plano" pendingLabel="Salvando…" />
    </form>
  );
}

/** Um aviso no meio da folha, antes do botão. */
function SheetWarning({ children }: { children: ReactNode }) {
  return (
    <p
      role="note"
      className="bg-warning-soft rounded-2xl px-4 py-3 text-sm text-pretty"
      data-sheet-warning
    >
      {children}
    </p>
  );
}

/** Lançar a personalização: sem campo nenhum. O valor é o do banco, e aqui só aparece. */
export function AddCustomizationForm({
  action,
  customization,
}: {
  action: FormAction;
  customization: Customization;
}) {
  const form = useSheetForm(action, ADD_CUSTOMIZATION_FIELDS, "Personalização lançada.");
  const target = customizationTargetText(customization);
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <ul className="grid list-disc gap-1.5 pl-5 text-sm text-pretty">
        <li>{target.text}</li>
        <li>É cobrada uma vez só, e o dono vê a linha na fatura.</li>
        <li>Lance só a pedido do dono.</li>
      </ul>
      {target.warning ? <SheetWarning>{target.warning}</SheetWarning> : null}
      <SimpleFooter
        form={form}
        label={`Lançar ${formatBRL(customization.amountCents)}`}
        pendingLabel="Lançando…"
      />
    </form>
  );
}

export function RemoveCustomizationForm({ action }: { action: FormAction }) {
  const form = useSheetForm(action, REMOVE_CUSTOMIZATION_FIELDS, "Personalização retirada.");
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <FormFields locked={form.pending} legend="Retirar a personalização">
        <ReasonField form={form} idPrefix="remove-customization" />
      </FormFields>
      <SimpleFooter form={form} label="Retirar" pendingLabel="Retirando…" />
    </form>
  );
}

/** Ligar ou desligar os e-mails de cobrança. O que vai acontecer já vem no bind da ação. */
export function InvoiceEmailsForm({ action, enabled }: { action: FormAction; enabled: boolean }) {
  const form = useSheetForm(action, [], "E-mails de cobrança salvos.");
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <p className="text-sm text-pretty">
        {enabled
          ? "O dono deixa de receber por e-mail a fatura nova, o aviso de 2 dias antes e o de atraso. A fatura continua na tela dele."
          : "O dono volta a receber por e-mail a fatura nova, o aviso de 2 dias antes e o de atraso, cada um uma vez por fatura."}
      </p>
      <SimpleFooter
        form={form}
        label={enabled ? "Desligar os e-mails" : "Ligar os e-mails"}
        pendingLabel="Salvando…"
      />
    </form>
  );
}

/** Estender o teste. O aviso diz o que o banco faz com as faturas e com o dia do vencimento. */
export function ExtendTrialForm({
  action,
  trialEndsOn,
  partialInvoice,
}: {
  action: FormAction;
  /** O fim do teste que a tela mostra: a ação recusa se ele já mudou. */
  trialEndsOn: string | null;
  /** Há fatura paga em parte, que a extensão não muda (hasPartialInvoice): a folha avisa antes. */
  partialInvoice: boolean;
}) {
  const form = useSheetForm(action, EXTEND_TRIAL_FIELDS, "Teste estendido.");
  // O fim que estava na tela quando a folha abriu, mesmo que a página se atualize com ela aberta.
  const [shownEnd] = useState(trialEndsOn ?? "");
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <input type="hidden" readOnly name={TRIAL_END_FIELD} value={shownEnd} />
      <FormMessage state={form.state} />
      {partialInvoice ? (
        <p className="bg-warning-soft rounded-2xl px-4 py-3 text-sm text-pretty">
          Há uma fatura paga em parte, e ela não muda: a academia pode aparecer como atrasada antes
          do novo fim. Antes de estender, registre o que falta ou cancele o pagamento.
        </p>
      ) : null}
      <FormFields locked={form.pending} legend="Extensão do teste">
        <Field
          name="days"
          id="extend-trial-days"
          label="Dias a mais"
          type="number"
          inputMode="numeric"
          min={TRIAL_EXTENSION_MIN}
          max={TRIAL_EXTENSION_MAX}
          hint={`De ${TRIAL_EXTENSION_MIN} a ${TRIAL_EXTENSION_MAX} dias por vez.`}
          required
          defaultValue={form.value("days", "7")}
          errors={form.errors("days")}
        />
        <ReasonField form={form} idPrefix="extend-trial" />
      </FormFields>
      <p className="text-muted-foreground text-sm text-pretty">
        A cobrança passa a começar no dia seguinte ao novo fim: a fatura em aberto desse mês é
        adiada, se vencer antes, e a de um mês anterior é cancelada. O dia do vencimento acompanha,
        se ninguém escolheu outro.
      </p>
      <SimpleFooter form={form} label="Estender teste" pendingLabel="Salvando…" />
    </form>
  );
}

export function DiscountForm({
  action,
  discount,
}: {
  action: FormAction;
  discount: SubscriptionDiscount;
}) {
  const form = useSheetForm(action, DISCOUNT_FIELDS, "Desconto salvo.");
  const currentKind =
    (discount.percent ?? 0) > 0 ? "percent" : (discount.cents ?? 0) > 0 ? "fixed" : "none";
  const currentValue =
    currentKind === "percent"
      ? String(discount.percent)
      : currentKind === "fixed"
        ? centsToInput(discount.cents ?? 0)
        : "";
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <FormFields locked={form.pending} legend="Desconto">
        <SelectField
          name="discountKind"
          id="discount-kind"
          label="Tipo de desconto"
          hint="Escolha “Sem desconto” para tirar o desconto atual."
          required
          defaultValue={form.value("discountKind", currentKind)}
          errors={form.errors("discountKind")}
        >
          {DISCOUNT_KINDS.map((k) => (
            <option key={k} value={k}>
              {DISCOUNT_KIND_LABELS[k]}
            </option>
          ))}
        </SelectField>
        <Field
          name="discountValue"
          id="discount-value"
          label="Valor do desconto"
          hint="Em reais (ex.: 20,00) no valor fixo, ou de 1 a 100 no percentual."
          inputMode="decimal"
          autoComplete="off"
          defaultValue={form.value("discountValue", currentValue)}
          errors={form.errors("discountValue")}
        />
        <Field
          name="discountUntil"
          id="discount-until"
          label="Vale até"
          type="date"
          defaultValue={form.value("discountUntil", discount.until ?? "")}
          errors={form.errors("discountUntil")}
        />
        <ReasonField form={form} idPrefix="discount" />
      </FormFields>
      <SimpleFooter form={form} label="Salvar desconto" pendingLabel="Salvando…" />
    </form>
  );
}

export function TermsForm({
  action,
  dueDay,
  graceDays,
  notes,
  outlook,
}: {
  action: FormAction;
  dueDay: number;
  graceDays: number;
  notes: string | null;
  /** O que cada dia faria com as próximas faturas. null: não deu para carregar, e a folha diz. */
  outlook: DueDayOutlook[] | null;
}) {
  const form = useSheetForm(action, TERMS_FIELDS, "Vencimento e carência salvos.");
  const [day, setDay] = useState(form.value("dueDay", String(dueDay)));
  const chosen = outlook?.find((o) => String(o.dueDay) === day.trim()) ?? null;
  const effect = chosen ? dueDayText(chosen) : null;
  const changed = day.trim() !== String(dueDay);
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <FormFields locked={form.pending} legend="Vencimento e carência">
        <div className="grid grid-cols-2 items-start gap-3">
          <Field
            name="dueDay"
            id="terms-dueDay"
            label="Dia do vencimento"
            type="number"
            inputMode="numeric"
            min={DUE_DAY_MIN}
            max={DUE_DAY_MAX}
            hint={`De ${DUE_DAY_MIN} a ${DUE_DAY_MAX}.`}
            required
            defaultValue={form.value("dueDay", String(dueDay))}
            onChange={(e) => setDay(e.currentTarget.value)}
            errors={form.errors("dueDay")}
          />
          <Field
            name="graceDays"
            id="terms-graceDays"
            label="Carência (dias)"
            type="number"
            inputMode="numeric"
            min={GRACE_DAYS_MIN}
            max={GRACE_DAYS_MAX}
            hint="Antes de virar “Atrasada”."
            required
            defaultValue={form.value("graceDays", String(graceDays))}
            errors={form.errors("graceDays")}
          />
        </div>
        <div className="grid gap-2" aria-live="polite" data-due-day-effect>
          {effect ? <p className="text-sm text-pretty">{effect.next}</p> : null}
          {outlook === null ? (
            <p className="text-sm text-pretty">
              Não foi possível calcular as próximas faturas agora. Confira na lista de Assinaturas
              depois de salvar.
            </p>
          ) : null}
          {chosen && effect?.missing ? (
            <SheetWarning>
              {effect.missing}{" "}
              {!changed
                ? "Se for para cobrar, gere pelo botão."
                : chosen.keptDueOn
                  ? "Dá para manter o dia antigo só nesse mês:"
                  : "Ela já estava fora do prazo. Depois de salvar, gere pelo botão se for para cobrar."}
            </SheetWarning>
          ) : null}
          {changed && chosen?.missingPeriod && chosen.keptDueOn ? (
            <CheckboxField
              name="keepMonth"
              id="terms-keepMonth"
              defaultChecked
              label={`Gerar já a fatura de ${formatPeriod(chosen.missingPeriod)}, com o dia antigo (vence em ${formatBillingDate(chosen.keptDueOn)}). O dia novo vale a partir da seguinte.`}
            />
          ) : null}
        </div>
        <TextareaField
          name="notes"
          id="terms-notes"
          label="Observação interna (opcional)"
          hint="Só a equipe BeltFlow vê. Nada de dado de aluno."
          maxLength={NOTES_MAX}
          rows={3}
          defaultValue={form.value("notes", notes ?? "")}
          errors={form.errors("notes")}
        />
      </FormFields>
      <SimpleFooter form={form} label="Salvar vencimento e carência" pendingLabel="Salvando…" />
    </form>
  );
}

/** "10/04/2027" ou "Sem data", para a confirmação das folhas do piloto. */
function pilotEndEcho(until: string | null | undefined): string {
  return until ? formatBillingDate(until) : "Sem data";
}

/** Os campos de pôr em piloto e de mudar a data: o fim (opcional) e o motivo. */
function PilotFields({
  form,
  errors,
  idPrefix,
  today,
  until,
}: {
  form: SheetForm;
  errors: ErrorsOf;
  idPrefix: string;
  today: string;
  until: string | null;
}) {
  return (
    <>
      <Field
        name="until"
        id={`${idPrefix}-until`}
        label="Fim do piloto (opcional)"
        type="date"
        min={today}
        max={pilotUntilMax(today)}
        hint="Só um lembrete para a equipe BeltFlow: o piloto continua até alguém encerrar."
        defaultValue={form.value("until", until ?? "")}
        errors={errors("until")}
      />
      <ReasonField form={form} errors={errors("reason")} idPrefix={idPrefix} />
    </>
  );
}

export function StartPilotForm({
  action,
  academyName,
  today,
  unpaidInvoices = 0,
}: {
  action: FormAction;
  academyName: string;
  today: string;
  /** Faturas sem pagamento que o banco cancela junto, porque o teste ainda vale. */
  unpaidInvoices?: number;
}) {
  const form = useSheetForm(action, PILOT_FIELDS, "Academia em piloto.");
  return (
    <ConfirmForm
      form={form}
      fields={PILOT_FIELDS}
      schema={pilotSchema(today)}
      prompt={(v) => (
        <>
          <span className="block">
            Colocar <strong>{academyName}</strong> em piloto? Ela fica sem cobrança e sem limite de
            alunos até alguém encerrar o piloto.
          </span>
          {unpaidInvoices > 0 ? (
            <strong className="block font-semibold">
              {unpaidInvoices === 1
                ? "A fatura em aberto, sem pagamento, é cancelada junto."
                : `As ${unpaidInvoices} faturas em aberto, sem pagamento, são canceladas junto.`}
            </strong>
          ) : null}
          <Echo label="Fim do piloto" value={pilotEndEcho(v.until)} />
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar piloto"
      pendingLabel="Salvando…"
    >
      {(errors) => (
        <PilotFields
          form={form}
          errors={errors}
          idPrefix="start-pilot"
          today={today}
          until={null}
        />
      )}
    </ConfirmForm>
  );
}

/** Mudar (ou tirar) a data do piloto. Confirma antes: data digitada pela metade chega vazia. */
export function PilotDateForm({
  action,
  academyName,
  today,
  pilotUntil,
}: {
  action: FormAction;
  academyName: string;
  today: string;
  pilotUntil: string | null;
}) {
  const form = useSheetForm(action, PILOT_FIELDS, "Data do piloto salva.");
  return (
    <ConfirmForm
      form={form}
      fields={PILOT_FIELDS}
      schema={pilotSchema(today)}
      prompt={(v) => (
        <>
          <span className="block">
            Mudar a data do piloto de <strong>{academyName}</strong>? A academia continua em piloto.
          </span>
          <Echo label="Data atual" value={pilotEndEcho(pilotUntil)} />
          <Echo label="Nova data" value={pilotEndEcho(v.until)} />
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar nova data"
      pendingLabel="Salvando…"
    >
      {(errors) => (
        <PilotFields
          form={form}
          errors={errors}
          idPrefix="pilot-date"
          today={today}
          until={pilotUntil}
        />
      )}
    </ConfirmForm>
  );
}

export function EndPilotForm({ action, academyName }: { action: FormAction; academyName: string }) {
  const form = useSheetForm(action, END_PILOT_FIELDS, "Piloto encerrado.");
  return (
    <ConfirmForm
      form={form}
      fields={END_PILOT_FIELDS}
      schema={endPilotSchema}
      prompt={(v) => (
        <>
          <span className="block">
            Encerrar o piloto de <strong>{academyName}</strong>? A academia passa a seguir a nova
            situação e entra na geração de faturas quando for a hora.
          </span>
          <Echo
            label="Nova situação"
            value={PILOT_END_TARGET_LABELS[(v.to ?? "trial") as (typeof PILOT_END_TARGETS)[number]]}
          />
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar fim do piloto"
      pendingLabel="Salvando…"
    >
      {(errors) => (
        <>
          <SelectField
            name="to"
            id="end-pilot-to"
            label="Nova situação"
            required
            defaultValue={form.value("to", "trial")}
            errors={errors("to")}
          >
            {PILOT_END_TARGETS.map((t) => (
              <option key={t} value={t}>
                {PILOT_END_TARGET_LABELS[t]}
              </option>
            ))}
          </SelectField>
          <ReasonField form={form} errors={errors("reason")} idPrefix="end-pilot" />
        </>
      )}
    </ConfirmForm>
  );
}

export function SuspendForm({ action, academyName }: { action: FormAction; academyName: string }) {
  const form = useSheetForm(
    action,
    SUSPEND_FIELDS,
    "Academia suspensa. A equipe dela só consegue ver, sem gravar.",
  );
  return (
    <ConfirmForm
      form={form}
      fields={SUSPEND_FIELDS}
      schema={suspendSchema}
      confirmVariant="destructive"
      prompt={(v) => (
        <>
          <span className="block">
            Suspender <strong>{academyName}</strong>? A equipe da academia continua vendo tudo, mas
            nada pode ser alterado até a reativação. Nenhum dado é apagado.
          </span>
          <Echo
            label="Motivo"
            value={
              SUSPENSION_REASON_LABELS[v.reasonCode as (typeof SUSPENSION_REASONS)[number]] ?? ""
            }
          />
          <Echo label="Observação" value={v.note} />
        </>
      )}
      confirmLabel="Confirmar suspensão"
      pendingLabel="Suspendendo…"
    >
      {(errors) => (
        <>
          <SelectField
            name="reasonCode"
            id="suspend-reasonCode"
            label="Motivo da suspensão"
            required
            defaultValue={form.value("reasonCode", "")}
            errors={errors("reasonCode")}
          >
            <option value="" disabled>
              Escolha o motivo
            </option>
            {SUSPENSION_REASONS.map((r) => (
              <option key={r} value={r}>
                {SUSPENSION_REASON_LABELS[r]}
              </option>
            ))}
          </SelectField>
          <ReasonField
            form={form}
            errors={errors("note")}
            idPrefix="suspend"
            name="note"
            label="Observação"
            hint={`Obrigatória quando o motivo é “Outro”. De ${REASON_MIN} a ${REASON_MAX} caracteres.`}
            required={false}
          />
        </>
      )}
    </ConfirmForm>
  );
}

export function ReactivateForm({
  action,
  academyName,
}: {
  action: FormAction;
  academyName: string;
}) {
  const form = useSheetForm(
    action,
    REACTIVATE_FIELDS,
    "Academia reativada. A equipe dela volta a gravar.",
  );
  return (
    <ConfirmForm
      form={form}
      fields={REACTIVATE_FIELDS}
      schema={reasonSchema}
      prompt={(v) => (
        <>
          <span className="block">
            Reativar <strong>{academyName}</strong>? A equipe volta a gravar na hora.
          </span>
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar reativação"
      pendingLabel="Reativando…"
    >
      {(errors) => <ReasonField form={form} errors={errors("reason")} idPrefix="reactivate" />}
    </ConfirmForm>
  );
}

export function CancelContractForm({
  action,
  academyName,
  ending,
}: {
  action: FormAction;
  academyName: string;
  /** O que há em aberto agora (endingInvoices). */
  ending: EndingInvoices;
}) {
  const form = useSheetForm(action, CANCEL_CONTRACT_FIELDS, "Contrato encerrado.");
  const choose = !ending.inTrial && ending.unpaid.count > 0;
  return (
    <ConfirmForm
      form={form}
      fields={CANCEL_CONTRACT_FIELDS}
      schema={reasonSchema}
      confirmVariant="destructive"
      prompt={(v) => (
        <>
          <span className="block">
            Encerrar o contrato de <strong>{academyName}</strong>? A academia fica somente leitura e
            a assinatura não muda mais. Nenhum dado é apagado agora.
          </span>
          {endingInvoicesText(ending, v.cancelUnpaid === "on").map((line) => (
            <strong key={line} className="block font-semibold" data-ending-invoices>
              {line}
            </strong>
          ))}
          <Echo label="Motivo" value={v.reason} />
        </>
      )}
      confirmLabel="Confirmar encerramento"
      pendingLabel="Encerrando…"
    >
      {(errors) => (
        <>
          <div className="grid gap-1 text-sm text-pretty">
            {endingInvoicesText(ending, false).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {choose ? (
            <CheckboxField
              name="cancelUnpaid"
              id="cancel-contract-cancelUnpaid"
              defaultChecked={form.value("cancelUnpaid", "") === "on"}
              label="Cancelar também as faturas sem pagamento. Sem marcar, elas continuam em aberto."
            />
          ) : null}
          <ReasonField form={form} errors={errors("reason")} idPrefix="cancel-contract" />
        </>
      )}
    </ConfirmForm>
  );
}

// ---------------------------------------------------------------------------- faturas do mês
type PreviewAction = (
  prev: PreviewInvoicesState,
  formData: FormData,
) => Promise<PreviewInvoicesState>;

/**
 * "Gerar faturas" (UX-M4), em dois passos: o mês e "Ver prévia" (nada grava), depois a lista das
 * academias com valor e vencimento e "Gerar N faturas". O aviso de sucesso diz quais foram criadas.
 * Na plataforma inteira (a ação laranja) ou só numa academia (a página da assinatura).
 */
export function GenerateInvoicesForm({
  previewAction,
  action,
  defaultMonth,
  maxMonth,
}: {
  previewAction: PreviewAction;
  action: FormAction;
  /** AAAA-MM. */
  defaultMonth: string;
  /** AAAA-MM: no máximo o mês seguinte ao atual. */
  maxMonth: string;
}) {
  const [previewState, previewFormAction] = useActionState<PreviewInvoicesState, FormData>(
    (prev, formData) =>
      settleFormAction(
        () => previewAction(prev, formData),
        formValues(formData, [...GENERATE_INVOICES_FIELDS]),
        { saves: false }, // só confere: nada pode ter sido salvo
      ),
    initialActionState,
  );
  const form = useSheetForm(action, GENERATE_INVOICES_FIELDS, "Faturas do mês geradas.");
  // "Voltar" esconde a prévia da resposta em que foi tocado; uma prévia nova aparece de novo.
  const [dismissed, setDismissed] = useState<PreviewInvoicesState | null>(null);
  const preview =
    previewState.status === "success" && previewState !== dismissed ? previewState.data : null;
  const previewRef = useRef<HTMLDivElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (preview) focusReply(previewRef.current);
  }, [preview]);

  if (preview) {
    const total = preview.rows.reduce((sum, r) => sum + r.amountCents, 0);
    const n = preview.rows.length;
    return (
      <div className="grid gap-4">
        <div
          ref={previewRef}
          tabIndex={-1}
          className="grid gap-1 rounded-lg outline-none"
          data-invoice-preview
        >
          <p className="text-base font-bold first-letter:uppercase">
            {formatPeriod(preview.period)}
          </p>
          <p className="text-sm text-pretty">{previewState.message}</p>
        </div>
        {n > 0 ? (
          <>
            <ul className="divide-border/70 ring-border/80 grid divide-y rounded-2xl ring-1">
              {preview.rows.map((row) => (
                <li
                  key={row.academyId}
                  data-preview-slug={row.slug}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm"
                >
                  <span className="min-w-0 font-semibold break-words">{row.name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    <strong className="text-foreground">{formatBRL(row.amountCents)}</strong>, vence{" "}
                    {formatBillingDate(row.dueOn)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm">
              Total: <strong className="tabular-nums">{formatBRL(total)}</strong>
            </p>
          </>
        ) : null}
        <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-3">
          {form.state.status === "error" ? <FormMessage state={form.state} /> : null}
          <input type="hidden" name="period" value={preview.period.slice(0, 7)} />
          <div className="flex flex-wrap gap-2">
            {n > 0 ? (
              <SubmitButton pendingLabel="Gerando…" sending={form.pending}>
                {n === 1 ? "Gerar 1 fatura" : `Gerar ${n} faturas`}
              </SubmitButton>
            ) : null}
            <Button
              type="button"
              variant={n > 0 ? "ghost" : "outline"}
              className="h-11 rounded-full px-4"
              disabled={form.pending}
              onClick={() => {
                flushSync(() => setDismissed(previewState));
                monthRef.current?.focus();
              }}
            >
              {n > 0 ? "Voltar" : "Escolher outro mês"}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <form key={formKey(previewState)} action={previewFormAction} noValidate className="grid gap-4">
      {/* Sem prévia nesta abertura, a resposta é a de uma geração que já estava no ar. */}
      <FormMessage state={previewState.status === "idle" ? form.state : previewState} />
      <FormFields locked={form.pending} legend="Mês das faturas">
        <Field
          ref={monthRef}
          name="period"
          id="generate-period"
          label="Mês de competência"
          type="month"
          max={maxMonth}
          required
          defaultValue={
            form.sent?.period ??
            (previewState.status === "error"
              ? (previewState.values?.period ?? defaultMonth)
              : (dismissed?.data?.period.slice(0, 7) ?? defaultMonth))
          }
          errors={previewState.fieldErrors?.period}
          hint="Gera para as academias em dia e atrasadas (o teste que acabou conta como em dia). Piloto, suspensa, encerrada e teste no prazo ficam de fora. Gerar de novo não duplica."
        />
      </FormFields>
      <SimpleFooter
        form={form}
        label="Ver prévia"
        pendingLabel={form.pending ? "Gerando…" : "Calculando…"}
      />
    </form>
  );
}

// ---------------------------------------------------------------------------- catálogo
/**
 * Nova versão de um plano (save_platform_plan). Mudar o preço cria uma versão nova: as assinaturas
 * e as faturas que já existem não mudam. Na 09a todo plano inclui todos os recursos do app (D-S9-8,
 * UX-M6): eles vão sempre marcados (campos escondidos), e só o suporte prioritário é escolhido.
 */
export function PlanForm({
  action,
  idPrefix,
  name,
  priceCents,
  studentLimit,
  features,
}: {
  action: FormAction;
  idPrefix: string;
  name: string;
  priceCents: number;
  studentLimit: number;
  features: readonly PlanFeature[];
}) {
  const form = useSheetForm(action, planValues, "Nova versão do plano salva.");
  const appFeatures = PLAN_FEATURES.filter((f) => f !== "priority_support");
  return (
    <form key={formKey(form.state)} action={form.action} noValidate className="grid gap-4">
      <FormMessage state={form.state} />
      <FormFields locked={form.pending} legend="Dados do plano">
        <Field
          name="name"
          id={`${idPrefix}-name`}
          label="Nome do plano"
          maxLength={PLAN_NAME_MAX}
          required
          defaultValue={form.value("name", name)}
          errors={form.errors("name")}
        />
        <div className="grid grid-cols-2 items-start gap-3">
          <Field
            name="price"
            id={`${idPrefix}-price`}
            label="Valor da assinatura (R$)"
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={form.value("price", centsToInput(priceCents))}
            errors={form.errors("price")}
          />
          <Field
            name="studentLimit"
            id={`${idPrefix}-studentLimit`}
            label="Limite de alunos ativos"
            type="number"
            inputMode="numeric"
            min={1}
            required
            defaultValue={form.value("studentLimit", String(studentLimit))}
            errors={form.errors("studentLimit")}
          />
        </div>
        {appFeatures.map((f) => (
          <input key={f} type="hidden" name={PLAN_FEATURES_FIELD} value={f} />
        ))}
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium">O que o plano inclui</legend>
          <p className="text-muted-foreground mb-1 text-xs text-pretty">
            Todos os planos incluem todos os recursos do BeltFlow. O que muda é o valor, o limite de
            alunos ativos e o suporte prioritário.
          </p>
          <CheckboxField
            name={PLAN_FEATURES_FIELD}
            id={`${idPrefix}-feature-priority_support`}
            value="priority_support"
            label={PLAN_FEATURE_LABELS.priority_support}
            defaultChecked={
              form.value("prioritySupport", features.includes("priority_support") ? "on" : "") !==
              ""
            }
          />
          {form.errors("features") ? (
            <p className="text-destructive text-xs">{form.errors("features")?.join(" ")}</p>
          ) : null}
        </fieldset>
      </FormFields>
      <SimpleFooter form={form} label="Salvar nova versão" pendingLabel="Salvando…" />
    </form>
  );
}
