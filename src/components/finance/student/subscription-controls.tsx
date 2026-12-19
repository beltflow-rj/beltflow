"use client";

import { CalendarX2, Repeat, WalletCards } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Field, FormMessage, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { endSubscriptionAction, subscribeStudentAction } from "@/features/finance/actions";
import { DISCOUNT_KIND_LABELS, type DiscountKind } from "@/lib/finance/domain";
import { END_SUBSCRIPTION_FIELDS, SUBSCRIPTION_FIELDS } from "@/lib/finance/form-data";
import { formatBRL } from "@/lib/finance/money";
import { DISCOUNT_KINDS, FINANCE_LIMITS as L } from "@/lib/validations/finance";
import { formatDateBR } from "@/lib/students/domain";

import { type AttemptState, useAttemptAction } from "./use-attempt-action";
import { type PlanOption, previewAmountCents, subscriptionDefaults } from "./view";

type CurrentPlan = {
  id: string;
  planName: string;
  startsOn: string;
  discountKind: DiscountKind;
  discountValue: number | null;
  dueDay: number | null;
};

type Props = {
  slug: string;
  studentId: string;
  current: CurrentPlan | null;
  /** Planos ativos da academia (vazio: a academia ainda não cadastrou nenhum). */
  plans: PlanOption[];
  today: string;
  defaultDueDay: number;
  /** O aluno pode receber plano agora (canSubscribeStudent). */
  canSubscribe: boolean;
  plansHref: string;
};

type Mode = "idle" | "subscribe" | "end";

/**
 * Controles do plano do aluno, para dono e financeiro (D-S5-5): "Ligar a um plano" ou "Trocar de
 * plano" e "Encerrar plano". Os dois formulários abrem no próprio lugar; o resultado fica aqui
 * (e não dentro do formulário) para continuar na tela depois que a ficha atualiza.
 */
export function SubscriptionControls({
  slug,
  studentId,
  current,
  plans,
  today,
  defaultDueDay,
  canSubscribe,
  plansHref,
}: Props) {
  const [subState, subAction] = useAttemptAction(
    subscribeStudentAction.bind(null, slug, studentId),
    SUBSCRIPTION_FIELDS,
  );
  const [endState, endAction] = useAttemptAction(
    endSubscriptionAction.bind(null, slug, current?.id ?? ""),
    END_SUBSCRIPTION_FIELDS,
  );
  // O formulário aberto e o número da resposta quando abriu: uma resposta de sucesso depois
  // disso fecha o formulário (sem estado extra) e a confirmação fica no lugar dele.
  const [opened, setOpened] = useState<{ mode: Mode; sub: number; end: number }>({
    mode: "idle",
    sub: 0,
    end: 0,
  });
  const subscribeRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const subDone = subState.status === "success" && subState.attempt > opened.sub;
  const endDone = endState.status === "success" && endState.attempt > opened.end;
  const mode: Mode =
    (opened.mode === "subscribe" && subDone) || (opened.mode === "end" && endDone)
      ? "idle"
      : opened.mode;
  const result =
    opened.mode === "subscribe" && subDone
      ? subState
      : opened.mode === "end" && endDone
        ? endState
        : null;

  // Deu certo: o botão de envio sumiu, então o foco vai para a confirmação.
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  function open(next: Exclude<Mode, "idle">) {
    flushSync(() => setOpened({ mode: next, sub: subState.attempt, end: endState.attempt }));
    document.getElementById(next === "subscribe" ? "field-sub-plan" : "field-end-date")?.focus();
  }

  /** Cancelar: o foco volta ao botão que abriu o formulário. */
  function close() {
    const from = opened.mode;
    flushSync(() => setOpened({ mode: "idle", sub: subState.attempt, end: endState.attempt }));
    (from === "end" ? endRef : subscribeRef).current?.focus();
  }

  return (
    <div className="grid gap-3">
      <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {result ? <FormMessage state={result} /> : null}
      </div>

      {mode === "subscribe" ? (
        <SubscribeForm
          key={subState.attempt}
          state={subState}
          action={subAction}
          current={current}
          plans={plans}
          today={today}
          defaultDueDay={defaultDueDay}
          onCancel={close}
        />
      ) : mode === "end" && current ? (
        <EndForm
          key={endState.attempt}
          state={endState}
          action={endAction}
          current={current}
          today={today}
          onCancel={close}
        />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-3">
            {canSubscribe && plans.length > 0 ? (
              <Button
                ref={subscribeRef}
                type="button"
                className="h-11 px-4"
                onClick={() => open("subscribe")}
              >
                {current ? <Repeat aria-hidden /> : <WalletCards aria-hidden />}
                {current ? "Trocar de plano" : "Ligar a um plano"}
              </Button>
            ) : null}
            {current ? (
              <Button
                ref={endRef}
                type="button"
                variant="outline"
                className="h-11 px-4"
                onClick={() => open("end")}
              >
                <CalendarX2 aria-hidden />
                Encerrar plano
              </Button>
            ) : null}
          </div>
          {canSubscribe && plans.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              A academia ainda não tem planos ativos.{" "}
              <Link
                href={plansHref}
                className="text-primary inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
              >
                Cadastrar planos
              </Link>
            </p>
          ) : null}
          {!canSubscribe ? (
            <p className="text-muted-foreground text-sm">
              Aluno arquivado, inativo ou cancelado não recebe plano novo.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function SubscribeForm({
  state,
  action,
  current,
  plans,
  today,
  defaultDueDay,
  onCancel,
}: {
  state: AttemptState<{ subscriptionId: string }>;
  action: (formData: FormData) => void;
  current: CurrentPlan | null;
  plans: PlanOption[];
  today: string;
  defaultDueDay: number;
  onCancel: () => void;
}) {
  const initial = subscriptionDefaults(
    today,
    current,
    state.status === "error" ? state.values : undefined,
  );
  const [planId, setPlanId] = useState(
    plans.some((p) => p.id === initial.planId) ? initial.planId : "",
  );
  const [kind, setKind] = useState<DiscountKind>(initial.discountKind);
  const [percent, setPercent] = useState(initial.discountPercent);
  const [amount, setAmount] = useState(initial.discountAmount);
  const formRef = useRef<HTMLFormElement>(null);
  const { message, dismiss } = useFormError(state, () => {
    const field = Object.keys(state.fieldErrors ?? {})[0];
    return field
      ? (formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`) ?? null)
      : null;
  });
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const plan = plans.find((p) => p.id === planId);
  const preview = previewAmountCents(plan, kind, percent, amount);

  return (
    <form
      ref={formRef}
      action={action}
      noValidate
      className="grid gap-4 rounded-lg border p-3"
      aria-label={current ? "Trocar de plano" : "Ligar a um plano"}
    >
      {message}
      <SelectField
        id="field-sub-plan"
        name="planId"
        label="Plano"
        value={planId}
        onChange={(e) => setPlanId(e.target.value)}
        errors={errors?.planId}
        className="[&_select]:h-11"
      >
        <option value="">Escolha o plano</option>
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({formatBRL(p.amountCents)})
          </option>
        ))}
      </SelectField>

      <Field
        id="field-sub-starts"
        name="startsOn"
        type="date"
        label="Começa em"
        defaultValue={initial.startsOn}
        errors={errors?.startsOn}
        hint={
          <>
            <span className="block">
              Começando no meio do mês, a mensalidade daquele mês vem cheia.
            </span>
            {current ? (
              <span className="mt-1 block">
                Na troca, o plano atual ({current.planName}) termina na véspera desta data. Se a
                troca for no meio do mês, aquele mês fica no plano atual e o novo vale a partir do
                mês seguinte.
              </span>
            ) : null}
            <span className="mt-1 block">
              Não dá para começar antes de um mês que já tem mensalidade gerada.
            </span>
          </>
        }
      />

      <SelectField
        id="field-sub-discount"
        name="discountKind"
        label="Desconto"
        value={kind}
        onChange={(e) => setKind(e.target.value as DiscountKind)}
        errors={errors?.discountKind}
        className="[&_select]:h-11"
      >
        {DISCOUNT_KINDS.map((k) => (
          <option key={k} value={k}>
            {DISCOUNT_KIND_LABELS[k]}
          </option>
        ))}
      </SelectField>
      {kind === "percent" ? (
        <Field
          id="field-sub-percent"
          name="discountPercent"
          label="Percentual de desconto"
          inputMode="numeric"
          autoComplete="off"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
          hint={`De ${L.percentMin} a ${L.percentMax}%. Arredonda para o centavo mais próximo.`}
          errors={errors?.discountPercent}
        />
      ) : null}
      {kind === "fixed" ? (
        <Field
          id="field-sub-amount"
          name="discountAmount"
          label="Desconto em reais"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          hint="Ex.: 30,00. Maior que o plano, a mensalidade fica zerada e não é gerada."
          errors={errors?.discountAmount}
        />
      ) : null}
      {kind === "scholarship" ? (
        <p className="text-muted-foreground -mt-2 text-xs">
          Bolsa integral: nenhuma mensalidade é gerada para o aluno.
        </p>
      ) : null}

      <p className="text-sm" aria-live="polite">
        {preview === null ? (
          <span className="text-muted-foreground">
            Escolha o plano e o desconto para ver o valor previsto.
          </span>
        ) : (
          <>
            Valor previsto da mensalidade:{" "}
            <strong className="tabular-nums">{formatBRL(preview)}</strong>
          </>
        )}
      </p>

      <Field
        id="field-sub-due"
        name="dueDay"
        label="Dia de vencimento (opcional)"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={initial.dueDay}
        hint={`Em branco, vale o padrão da academia (dia ${defaultDueDay}). De ${L.dueDayMin} a ${L.dueDayMax}; dia 31 em mês mais curto vence no último dia.`}
        errors={errors?.dueDay}
      />

      <TextareaField
        id="field-sub-notes"
        name="notes"
        label="Observações (opcional)"
        maxLength={L.notesMax}
        rows={2}
        defaultValue={initial.notes}
        hint={`Até ${L.notesMax} caracteres. Ex.: motivo da bolsa.`}
        errors={errors?.notes}
      />

      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Salvando…">
          {current ? "Salvar troca de plano" : "Ligar ao plano"}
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
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function EndForm({
  state,
  action,
  current,
  today,
  onCancel,
}: {
  state: AttemptState<undefined>;
  action: (formData: FormData) => void;
  current: CurrentPlan;
  today: string;
  onCancel: () => void;
}) {
  const { message, dismiss } = useFormError(state, () => document.getElementById("field-end-date"));
  const descriptionId = useId();
  const typed = state.status === "error" ? state.values?.endsOn : undefined;

  return (
    <form
      action={action}
      noValidate
      className="grid gap-3 rounded-lg border p-3"
      aria-label="Encerrar plano"
    >
      {message}
      <Field
        id="field-end-date"
        name="endsOn"
        type="date"
        label="Último dia do plano"
        min={current.startsOn}
        defaultValue={typed ?? today}
        hint={`O plano ${current.planName} começou em ${formatDateBR(current.startsOn)}. O último dia conta.`}
        errors={state.status === "error" ? state.fieldErrors?.endsOn : undefined}
      />
      <p id={descriptionId} className="text-sm">
        Depois desse dia, o aluno não recebe mensalidade nova. As já geradas continuam; não dá para
        encerrar antes de um mês que já tem mensalidade.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          variant="destructive"
          pendingLabel="Encerrando…"
          aria-describedby={descriptionId}
        >
          Confirmar encerramento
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
          Cancelar
        </Button>
      </div>
    </form>
  );
}
