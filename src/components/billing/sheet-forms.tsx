"use client";

import { type ReactNode, useActionState, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import {
  DUE_DAY_MAX,
  DUE_DAY_MIN,
  formatBRL,
  GRACE_DAYS_MAX,
  GRACE_DAYS_MIN,
  NOTES_MAX,
  PAYMENT_REFERENCE_MAX,
  PILOT_END_TARGET_LABELS,
  PILOT_END_TARGETS,
  PLAN_FEATURE_LABELS,
  PLAN_FEATURES,
  PLAN_NAME_MAX,
  type PlanFeature,
  PLATFORM_PAYMENT_METHOD_LABELS,
  PLATFORM_PAYMENT_METHODS,
  REASON_MAX,
  REASON_MIN,
  type SubscriptionDiscount,
  SUSPENSION_REASON_LABELS,
  SUSPENSION_REASONS,
  TRIAL_EXTENSION_MAX,
  TRIAL_EXTENSION_MIN,
} from "@/lib/billing/domain";
import {
  CANCEL_CONTRACT_FIELDS,
  CANCEL_INVOICE_FIELDS,
  CHANGE_PLAN_FIELDS,
  DISCOUNT_FIELDS,
  DISCOUNT_KIND_LABELS,
  DISCOUNT_KINDS,
  END_PILOT_FIELDS,
  EXTEND_TRIAL_FIELDS,
  GENERATE_INVOICES_FIELDS,
  PAYMENT_FIELDS,
  PLAN_FEATURES_FIELD,
  PLAN_FIELDS,
  REACTIVATE_FIELDS,
  SUSPEND_FIELDS,
  TERMS_FIELDS,
  VOID_PAYMENT_FIELDS,
} from "@/features/billing/schemas";
import {
  type ActionState,
  formKey,
  formValues,
  initialActionState,
  settleFormAction,
} from "@/lib/forms";

import { useSheetDone } from "./billing-sheet";
import type { FormAction } from "./types";

// Os formulários das folhas da assinatura (Sprint 09a). Os nomes dos campos são os do contrato da
// frente APP (src/features/billing/schemas.ts, listas *_FIELDS). Nenhum formulário manda
// academy_id: a ação já vem com o slug (e o id da fatura ou do pagamento) no bind da página.
// Mudança de situação (encerrar piloto, suspender, reativar, encerrar contrato) e cancelamentos
// pedem motivo e um passo de confirmação antes de gravar.

/** Centavos → texto do campo em reais ("79,90"), sem ponto flutuante. */
export function centsToInput(cents: number): string {
  const safe = Math.max(0, Math.trunc(cents));
  return `${Math.trunc(safe / 100)},${String(safe % 100).padStart(2, "0")}`;
}

type State = ActionState<unknown>;

/** A ação do formulário com a folha: em sucesso, fecha a folha e mostra a confirmação no topo. */
function useSheetAction(action: FormAction, fields: readonly string[], success: string) {
  const done = useSheetDone();
  return useActionState<State, FormData>(async (prev, formData) => {
    const result = await settleFormAction(
      () => action(prev as ActionState<never>, formData),
      formValues(formData, [...fields]),
    );
    if (result.status === "success") done(result.message || success);
    return result;
  }, initialActionState);
}

/** O valor digitado de volta depois de um erro (ou o padrão). */
function valueOf(state: State, key: string, fallback: string): string {
  return state.status === "error" ? (state.values?.[key] ?? fallback) : fallback;
}

function errorsOf(state: State, key: string): string[] | undefined {
  return state.fieldErrors?.[key];
}

function ReasonField({
  state,
  idPrefix,
  label = "Motivo",
  hint = "Fica no histórico da assinatura e no Histórico de alterações do dono.",
  name = "reason",
  required = true,
}: {
  state: State;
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
      hint={hint}
      required={required}
      minLength={required ? REASON_MIN : undefined}
      maxLength={REASON_MAX}
      rows={3}
      defaultValue={valueOf(state, name, "")}
      errors={errorsOf(state, name)}
    />
  );
}

/** Envio simples (sem confirmação): mudanças que não mexem na situação. */
function SimpleFooter({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <SubmitButton pendingLabel={pendingLabel}>{label}</SubmitButton>
    </div>
  );
}

/**
 * Formulário com o passo de confirmação. Os campos ficam montados (escondidos) durante a
 * confirmação, para irem junto no envio. Um erro do servidor volta aos campos.
 */
function ConfirmForm({
  state,
  formAction,
  prompt,
  confirmLabel,
  pendingLabel,
  continueLabel = "Continuar",
  children,
}: {
  state: State;
  formAction: (formData: FormData) => void;
  prompt: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  continueLabel?: string;
  children: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  // A confirmação vale para a resposta em que foi pedida: uma resposta nova (com erro) volta para
  // os campos sozinha, onde a mensagem e o erro do campo aparecem.
  const [confirmedFor, setConfirmedFor] = useState<State | null>(null);
  const confirming = confirmedFor === state;
  return (
    <form key={formKey(state)} ref={formRef} action={formAction} className="grid gap-4">
      <FormMessage state={state} />
      <div hidden={confirming} className="grid gap-4">
        {children}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            ref={continueRef}
            type="button"
            className="h-11 rounded-full px-5"
            onClick={() => {
              if (!formRef.current?.reportValidity()) return;
              flushSync(() => setConfirmedFor(state));
              confirmRef.current?.focus();
            }}
          >
            {continueLabel}
          </Button>
        </div>
      </div>
      {confirming ? (
        <div className="bg-muted/60 grid gap-3 rounded-2xl p-4" data-confirm-step>
          <p className="text-sm text-pretty">{prompt}</p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton ref={confirmRef} pendingLabel={pendingLabel}>
              {confirmLabel}
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full px-4"
              onClick={() => {
                flushSync(() => setConfirmedFor(null));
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
export function PaymentForm({
  action,
  idPrefix,
  balanceCents,
  today,
}: {
  action: FormAction;
  idPrefix: string;
  /** O que falta pagar: sugerido no campo do valor. */
  balanceCents: number;
  today: string;
}) {
  const [state, formAction] = useSheetAction(action, PAYMENT_FIELDS, "Pagamento registrado.");
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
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
        defaultValue={valueOf(state, "amount", centsToInput(balanceCents))}
        errors={errorsOf(state, "amount")}
      />
      <Field
        name="paidOn"
        id={`${idPrefix}-paidOn`}
        label="Data do pagamento"
        type="date"
        max={today}
        required
        defaultValue={valueOf(state, "paidOn", today)}
        errors={errorsOf(state, "paidOn")}
      />
      <SelectField
        name="method"
        id={`${idPrefix}-method`}
        label="Forma de pagamento"
        required
        defaultValue={valueOf(state, "method", "pix")}
        errors={errorsOf(state, "method")}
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
        defaultValue={valueOf(state, "reference", "")}
        errors={errorsOf(state, "reference")}
      />
      <SimpleFooter label="Registrar pagamento" pendingLabel="Registrando…" />
    </form>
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
  const [state, formAction] = useSheetAction(
    action,
    VOID_PAYMENT_FIELDS,
    "Pagamento cancelado. A fatura foi recalculada.",
  );
  return (
    <ConfirmForm
      state={state}
      formAction={formAction}
      prompt={
        <>
          Cancelar o pagamento de <strong>{amountLabel}</strong>? Ele continua no histórico como
          cancelado e a fatura volta a ter esse valor em aberto.
        </>
      }
      confirmLabel="Confirmar cancelamento"
      pendingLabel="Cancelando…"
    >
      <ReasonField state={state} idPrefix={idPrefix} />
    </ConfirmForm>
  );
}

/** Cancelar uma fatura sem pagamento válido. */
export function CancelInvoiceForm({
  action,
  idPrefix,
  periodLabel,
}: {
  action: FormAction;
  idPrefix: string;
  periodLabel: string;
}) {
  const [state, formAction] = useSheetAction(action, CANCEL_INVOICE_FIELDS, "Fatura cancelada.");
  return (
    <ConfirmForm
      state={state}
      formAction={formAction}
      prompt={
        <>
          Cancelar a fatura de <strong>{periodLabel}</strong>? Ela continua na lista como cancelada
          e não entra no valor em aberto.
        </>
      }
      confirmLabel="Confirmar cancelamento"
      pendingLabel="Cancelando…"
    >
      <ReasonField state={state} idPrefix={idPrefix} />
    </ConfirmForm>
  );
}

// ---------------------------------------------------------------------------- assinatura
export type PlanOption = { id: string; label: string };

export function ChangePlanForm({
  action,
  plans,
  currentPlanId,
}: {
  action: FormAction;
  plans: PlanOption[];
  currentPlanId: string | null;
}) {
  const [state, formAction] = useSheetAction(action, CHANGE_PLAN_FIELDS, "Plano alterado.");
  const fallback = plans.find((p) => p.id !== currentPlanId)?.id ?? "";
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <SelectField
        name="planId"
        id="change-plan-planId"
        label="Novo plano"
        hint="O preço da versão escolhida vale para as próximas faturas. As já geradas não mudam."
        required
        defaultValue={valueOf(state, "planId", fallback)}
        errors={errorsOf(state, "planId")}
      >
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
            {p.id === currentPlanId ? " (atual)" : ""}
          </option>
        ))}
      </SelectField>
      <ReasonField state={state} idPrefix="change-plan" />
      <SimpleFooter label="Mudar plano" pendingLabel="Salvando…" />
    </form>
  );
}

export function ExtendTrialForm({ action }: { action: FormAction }) {
  const [state, formAction] = useSheetAction(action, EXTEND_TRIAL_FIELDS, "Teste estendido.");
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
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
        defaultValue={valueOf(state, "days", "7")}
        errors={errorsOf(state, "days")}
      />
      <ReasonField state={state} idPrefix="extend-trial" />
      <SimpleFooter label="Estender teste" pendingLabel="Salvando…" />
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
  const [state, formAction] = useSheetAction(action, DISCOUNT_FIELDS, "Desconto salvo.");
  const currentKind =
    (discount.percent ?? 0) > 0 ? "percent" : (discount.cents ?? 0) > 0 ? "fixed" : "none";
  const currentValue =
    currentKind === "percent"
      ? String(discount.percent)
      : currentKind === "fixed"
        ? centsToInput(discount.cents ?? 0)
        : "";
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <SelectField
        name="discountKind"
        id="discount-kind"
        label="Tipo de desconto"
        hint="Escolha “Sem desconto” para tirar o desconto atual."
        required
        defaultValue={valueOf(state, "discountKind", currentKind)}
        errors={errorsOf(state, "discountKind")}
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
        defaultValue={valueOf(state, "discountValue", currentValue)}
        errors={errorsOf(state, "discountValue")}
      />
      <Field
        name="discountUntil"
        id="discount-until"
        label="Vale até"
        type="date"
        defaultValue={valueOf(state, "discountUntil", discount.until ?? "")}
        errors={errorsOf(state, "discountUntil")}
      />
      <ReasonField state={state} idPrefix="discount" />
      <SimpleFooter label="Salvar desconto" pendingLabel="Salvando…" />
    </form>
  );
}

export function TermsForm({
  action,
  dueDay,
  graceDays,
  notes,
}: {
  action: FormAction;
  dueDay: number;
  graceDays: number;
  notes: string | null;
}) {
  const [state, formAction] = useSheetAction(action, TERMS_FIELDS, "Vencimento e carência salvos.");
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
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
          defaultValue={valueOf(state, "dueDay", String(dueDay))}
          errors={errorsOf(state, "dueDay")}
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
          defaultValue={valueOf(state, "graceDays", String(graceDays))}
          errors={errorsOf(state, "graceDays")}
        />
      </div>
      <TextareaField
        name="notes"
        id="terms-notes"
        label="Observação interna (opcional)"
        hint="Só a equipe BeltFlow vê. Nada de dado de aluno."
        maxLength={NOTES_MAX}
        rows={3}
        defaultValue={valueOf(state, "notes", notes ?? "")}
        errors={errorsOf(state, "notes")}
      />
      <SimpleFooter label="Salvar vencimento e carência" pendingLabel="Salvando…" />
    </form>
  );
}

export function EndPilotForm({ action, academyName }: { action: FormAction; academyName: string }) {
  const [state, formAction] = useSheetAction(action, END_PILOT_FIELDS, "Piloto encerrado.");
  return (
    <ConfirmForm
      state={state}
      formAction={formAction}
      prompt={
        <>
          Encerrar o piloto de <strong>{academyName}</strong>? A academia passa a seguir a nova
          situação e entra na geração de faturas quando for a hora.
        </>
      }
      confirmLabel="Confirmar fim do piloto"
      pendingLabel="Salvando…"
    >
      <SelectField
        name="to"
        id="end-pilot-to"
        label="Nova situação"
        required
        defaultValue={valueOf(state, "to", "trial")}
        errors={errorsOf(state, "to")}
      >
        {PILOT_END_TARGETS.map((t) => (
          <option key={t} value={t}>
            {PILOT_END_TARGET_LABELS[t]}
          </option>
        ))}
      </SelectField>
      <ReasonField state={state} idPrefix="end-pilot" />
    </ConfirmForm>
  );
}

export function SuspendForm({ action, academyName }: { action: FormAction; academyName: string }) {
  const [state, formAction] = useSheetAction(
    action,
    SUSPEND_FIELDS,
    "Academia suspensa. A equipe dela só consegue ver, sem gravar.",
  );
  return (
    <ConfirmForm
      state={state}
      formAction={formAction}
      prompt={
        <>
          Suspender <strong>{academyName}</strong>? A equipe da academia continua vendo tudo, mas
          nada pode ser alterado até a reativação. Nenhum dado é apagado.
        </>
      }
      confirmLabel="Confirmar suspensão"
      pendingLabel="Suspendendo…"
    >
      <SelectField
        name="reasonCode"
        id="suspend-reasonCode"
        label="Motivo da suspensão"
        required
        defaultValue={valueOf(state, "reasonCode", "")}
        errors={errorsOf(state, "reasonCode")}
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
        state={state}
        idPrefix="suspend"
        name="note"
        label="Observação"
        hint="Obrigatória quando o motivo é “Outro”."
        required={false}
      />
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
  const [state, formAction] = useSheetAction(
    action,
    REACTIVATE_FIELDS,
    "Academia reativada. A equipe dela volta a gravar.",
  );
  return (
    <ConfirmForm
      state={state}
      formAction={formAction}
      prompt={
        <>
          Reativar <strong>{academyName}</strong>? A equipe volta a gravar na hora.
        </>
      }
      confirmLabel="Confirmar reativação"
      pendingLabel="Reativando…"
    >
      <ReasonField state={state} idPrefix="reactivate" />
    </ConfirmForm>
  );
}

export function CancelContractForm({
  action,
  academyName,
}: {
  action: FormAction;
  academyName: string;
}) {
  const [state, formAction] = useSheetAction(action, CANCEL_CONTRACT_FIELDS, "Contrato encerrado.");
  return (
    <ConfirmForm
      state={state}
      formAction={formAction}
      prompt={
        <>
          Encerrar o contrato de <strong>{academyName}</strong>? A academia fica somente leitura e a
          assinatura não muda mais. Nenhum dado é apagado agora.
        </>
      }
      confirmLabel="Confirmar encerramento"
      pendingLabel="Encerrando…"
    >
      <ReasonField state={state} idPrefix="cancel-contract" />
    </ConfirmForm>
  );
}

// ---------------------------------------------------------------------------- faturas do mês
/** "Gerar faturas do mês" (todas as academias que devem pagar na competência escolhida). */
export function GenerateInvoicesForm({
  action,
  defaultMonth,
  maxMonth,
}: {
  action: FormAction;
  /** AAAA-MM. */
  defaultMonth: string;
  /** AAAA-MM: no máximo o mês seguinte ao atual. */
  maxMonth: string;
}) {
  const [state, formAction] = useSheetAction(
    action,
    GENERATE_INVOICES_FIELDS,
    "Faturas do mês geradas.",
  );
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <Field
        name="period"
        id="generate-period"
        label="Mês de competência"
        type="month"
        max={maxMonth}
        required
        defaultValue={valueOf(state, "period", defaultMonth)}
        errors={errorsOf(state, "period")}
        hint="Gera para as academias em dia, atrasadas e com o teste vencido. Piloto, suspensa, encerrada e teste no prazo ficam de fora. Gerar de novo não duplica."
      />
      <SimpleFooter label="Gerar faturas" pendingLabel="Gerando…" />
    </form>
  );
}

// ---------------------------------------------------------------------------- catálogo
/**
 * Nova versão de um plano (save_platform_plan). Mudar o preço cria uma versão nova: as assinaturas
 * e as faturas que já existem não mudam. Os recursos são só os que existem hoje no app.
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
  const [state, formAction] = useSheetAction(action, PLAN_FIELDS, "Nova versão do plano salva.");
  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <Field
        name="name"
        id={`${idPrefix}-name`}
        label="Nome do plano"
        maxLength={PLAN_NAME_MAX}
        required
        defaultValue={valueOf(state, "name", name)}
        errors={errorsOf(state, "name")}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <Field
          name="price"
          id={`${idPrefix}-price`}
          label="Mensalidade (R$)"
          inputMode="decimal"
          autoComplete="off"
          required
          defaultValue={valueOf(state, "price", centsToInput(priceCents))}
          errors={errorsOf(state, "price")}
        />
        <Field
          name="studentLimit"
          id={`${idPrefix}-studentLimit`}
          label="Limite de alunos ativos"
          type="number"
          inputMode="numeric"
          min={1}
          required
          defaultValue={valueOf(state, "studentLimit", String(studentLimit))}
          errors={errorsOf(state, "studentLimit")}
        />
      </div>
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium">Recursos que aparecem para o dono</legend>
        <p className="text-muted-foreground mb-1 text-xs">
          Só exibição: nenhum recurso é bloqueado por plano. A lista tem só o que já existe no app.
        </p>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {PLAN_FEATURES.map((f) => (
            <CheckboxField
              key={f}
              name={PLAN_FEATURES_FIELD}
              id={`${idPrefix}-feature-${f}`}
              value={f}
              label={PLAN_FEATURE_LABELS[f]}
              defaultChecked={features.includes(f)}
            />
          ))}
        </div>
        {errorsOf(state, "features") ? (
          <p className="text-destructive text-xs">{errorsOf(state, "features")?.join(" ")}</p>
        ) : null}
      </fieldset>
      <SimpleFooter label="Salvar nova versão" pendingLabel="Salvando…" />
    </form>
  );
}
