"use client";

import { CalendarX2, Repeat, Undo2, WalletCards } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  Field,
  FormFields,
  FormMessage,
  focusReply,
  SubmitButton,
  useFormError,
} from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import {
  endSubscriptionAction,
  subscribeStudentAction,
  voidSubscriptionAction,
} from "@/features/finance/actions";
import { DISCOUNT_KIND_LABELS, type DiscountKind } from "@/lib/finance/domain";
import {
  END_SUBSCRIPTION_FIELDS,
  REASON_FIELDS,
  SUBSCRIPTION_FIELDS,
} from "@/lib/finance/form-data";
import { formatBRL } from "@/lib/finance/money";
import type { ActionState } from "@/lib/forms";
import { DISCOUNT_KINDS, FINANCE_LIMITS as L } from "@/lib/validations/finance";
import { formatDateBR } from "@/lib/students/domain";

import { useRefresh, useRefreshWhenClosed } from "../use-request-id";
import { CloseButton } from "./inline-form";
import { useAttemptAction } from "./use-attempt-action";
import {
  endPlanForm,
  firstStartDate,
  type PlanOption,
  previewAmountCents,
  subscriptionDefaults,
  type VoidNotice,
} from "./view";
import { VoidBlocked, VoidSubscriptionForm } from "./void-subscription";

type CurrentPlan = {
  id: string;
  planName: string;
  startsOn: string;
  /** Gera mensalidade para este aluno: não é bolsa, o desconto não zera, e ele não está arquivado. */
  charges: boolean;
  discountKind: DiscountKind;
  discountValue: number | null;
  dueDay: number | null;
  /** Meses com mensalidade não cancelada: com algum, não dá para anular a ligação. */
  billedCompetences: string[];
  /** O que a pessoa lê antes de anular esta ligação (voidNotice). */
  voidNotice: VoidNotice;
};

/** O último plano encerrado (lastEndedPlan): a ligação nova só começa depois do fim dele. */
type LastEnded = {
  endsOn: string;
  /** "Corrigir último dia" está em "Planos anteriores" (lastDayLimits). */
  canCorrect: boolean;
};

type Props = {
  slug: string;
  studentId: string;
  current: CurrentPlan | null;
  lastEnded: LastEnded | null;
  /** Planos ativos da academia (vazio: a academia ainda não cadastrou nenhum). */
  plans: PlanOption[];
  today: string;
  defaultDueDay: number;
  /** O aluno pode receber plano agora (canSubscribeStudent). */
  canSubscribe: boolean;
  plansHref: string;
};

type Mode = "idle" | "subscribe" | "end" | "void";

/** O primeiro campo de cada formulário, que recebe o foco quando ele abre. */
const FIRST_FIELD: Record<Exclude<Mode, "idle">, string> = {
  subscribe: "field-sub-plan",
  end: "field-end-date",
  void: "field-void-plan-current",
};

/**
 * Controles do plano do aluno, para dono e financeiro (D-S5-5): "Ligar a um plano" ou "Trocar de
 * plano", "Encerrar plano" e "Anular ligação" (a ligação feita errada). Um formulário abre por vez,
 * no próprio lugar; o resultado fica aqui (e não dentro do formulário) para continuar na tela
 * depois que a ficha atualiza.
 */
export function SubscriptionControls({
  slug,
  studentId,
  current,
  lastEnded,
  plans,
  today,
  defaultDueDay,
  canSubscribe,
  plansHref,
}: Props) {
  const [subState, subAction, subPending, subSent] = useAttemptAction(
    subscribeStudentAction.bind(null, slug, studentId),
    SUBSCRIPTION_FIELDS,
  );
  const [endState, endAction, endPending, endSent] = useAttemptAction(
    endSubscriptionAction.bind(null, slug, current?.id ?? ""),
    END_SUBSCRIPTION_FIELDS,
  );
  const [voidState, voidAction, voidPending, voidSent] = useAttemptAction(
    voidSubscriptionAction.bind(null, slug, current?.id ?? ""),
    REASON_FIELDS,
  );
  const states = { subscribe: subState, end: endState, void: voidState };
  // Aqui, e não dentro de cada formulário: ele remonta a cada resposta (key), e o erro novo já
  // nasceria visto, sem levar o foco (iria para o começo da página).
  const formErrors = {
    subscribe: useFormError(subState),
    end: useFormError(endState),
    void: useFormError(voidState),
  };
  // O formulário aberto e o número da resposta dele quando abriu: uma resposta de sucesso depois
  // disso fecha o formulário (sem estado extra) e a confirmação fica no lugar dele.
  const [opened, setOpened] = useState<{ mode: Mode; attempt: number }>({
    mode: "idle",
    attempt: 0,
  });
  const subscribeRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLButtonElement>(null);
  const voidRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const last = opened.mode === "idle" ? null : states[opened.mode];
  const result = last?.status === "success" && last.attempt > opened.attempt ? last : null;
  const mode: Mode = result ? "idle" : opened.mode;

  const refresh = useRefresh();
  useRefreshWhenClosed(subState, mode === "subscribe");
  useRefreshWhenClosed(endState, mode === "end");
  useRefreshWhenClosed(voidState, mode === "void");

  // Deu certo: o botão de envio sumiu, então o foco vai para a confirmação.
  useEffect(() => {
    if (result) focusReply(resultRef.current);
  }, [result]);

  function open(next: Exclude<Mode, "idle">) {
    flushSync(() => setOpened({ mode: next, attempt: states[next].attempt }));
    document.getElementById(FIRST_FIELD[next])?.focus();
  }

  /**
   * Cancelar ou voltar: o erro é dispensado e o foco vai para o botão que abriu o formulário. Depois
   * de um erro, a ficha se atualiza, como em useInlineForm: sem resposta, o plano pode ter sido gravado.
   */
  function close(from: Exclude<Mode, "idle">) {
    const { error, dismiss } = formErrors[from];
    dismiss();
    flushSync(() => setOpened({ mode: "idle", attempt: 0 }));
    ({ subscribe: subscribeRef, end: endRef, void: voidRef })[from].current?.focus();
    if (error) refresh();
  }

  return (
    <div className="grid gap-3">
      <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {result ? <FormMessage state={result} /> : null}
      </div>

      {mode === "subscribe" ? (
        <SubscribeForm
          key={subState.attempt}
          action={subAction}
          pending={subPending}
          sent={subSent}
          current={current}
          lastEnded={lastEnded}
          plans={plans}
          today={today}
          defaultDueDay={defaultDueDay}
          error={formErrors.subscribe.error}
          message={formErrors.subscribe.message}
          onCancel={() => close("subscribe")}
        />
      ) : mode === "end" && current ? (
        <EndForm
          key={endState.attempt}
          action={endAction}
          pending={endPending}
          sent={endSent}
          current={current}
          today={today}
          error={formErrors.end.error}
          message={formErrors.end.message}
          onCancel={() => close("end")}
        />
      ) : mode === "void" && current ? (
        <VoidSubscriptionForm
          state={voidState}
          action={voidAction}
          pending={voidPending}
          sent={voidSent}
          reasonId={FIRST_FIELD.void}
          label={`Anular ligação: ${current.planName}`}
          notice={current.voidNotice}
          error={formErrors.void.error}
          message={formErrors.void.message}
          onCancel={() => close("void")}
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
            {current && current.billedCompetences.length === 0 ? (
              <Button
                ref={voidRef}
                type="button"
                variant="outline"
                className="h-11 px-4"
                aria-label={`Anular ligação: ${current.planName}`}
                onClick={() => open("void")}
              >
                <Undo2 aria-hidden />
                Anular ligação
              </Button>
            ) : null}
          </div>
          {current ? <VoidBlocked slug={slug} months={current.billedCompetences} /> : null}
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

type SendingProps = {
  action: (formData: FormData) => void;
  /** Há um envio deste formulário no ar. */
  pending: boolean;
  /** O que está no ar. */
  sent: Record<string, string> | null;
};

function SubscribeForm({
  action,
  pending,
  sent,
  current,
  lastEnded,
  plans,
  today,
  defaultDueDay,
  error,
  message,
  onCancel,
}: SendingProps & {
  current: CurrentPlan | null;
  lastEnded: LastEnded | null;
  plans: PlanOption[];
  today: string;
  defaultDueDay: number;
  error: ActionState<unknown> | null;
  message: ReactNode;
  onCancel: () => void;
}) {
  const initial = subscriptionDefaults(
    current ? today : firstStartDate(today, lastEnded?.endsOn ?? null),
    current,
    sent ?? error?.values,
  );
  const [planId, setPlanId] = useState(
    plans.some((p) => p.id === initial.planId) ? initial.planId : "",
  );
  const [kind, setKind] = useState<DiscountKind>(initial.discountKind);
  const [percent, setPercent] = useState(initial.discountPercent);
  const [amount, setAmount] = useState(initial.discountAmount);
  const errors = error?.fieldErrors;
  const plan = plans.find((p) => p.id === planId);
  const preview = previewAmountCents(plan, kind, percent, amount);

  return (
    <form
      action={action}
      noValidate
      className="grid gap-4 rounded-lg border p-3"
      aria-label={current ? "Trocar de plano" : "Ligar a um plano"}
    >
      {message}
      <FormFields locked={pending} legend="Dados do plano">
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
                Começando no meio do mês, a mensalidade daquele mês vem cheia. Gerada naquele mesmo
                mês, com o vencimento já passado, ela vence em 7 dias.
              </span>
              {current ? (
                <>
                  <span className="mt-1 block">
                    Na troca, o plano atual ({current.planName}) termina na véspera desta data. Se a
                    troca for no meio do mês, aquele mês fica no plano atual e o novo vale a partir
                    do mês seguinte.
                  </span>
                  <span className="mt-1 block">
                    A data tem de ser depois de {formatDateBR(current.startsOn)}, o início do plano
                    atual, e não pode vir antes de um mês que já tem mensalidade gerada. Se o plano
                    atual foi ligado errado, não troque: anule a ligação errada e ligue de novo.
                  </span>
                </>
              ) : lastEnded ? (
                <span className="mt-1 block">
                  A data tem de ser depois de {formatDateBR(lastEnded.endsOn)}, o fim do plano
                  anterior.{" "}
                  {lastEnded.canCorrect
                    ? "Se esse dia está errado, corrija o último dia em Planos anteriores. "
                    : ""}
                  Se o plano foi ligado errado, anule a ligação errada em Planos anteriores.
                </span>
              ) : null}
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
            Bolsa integral: este plano não gera mensalidade.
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
      </FormFields>

      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Salvando…" sending={pending}>
          {current ? "Salvar troca de plano" : "Ligar ao plano"}
        </SubmitButton>
        <CloseButton pending={pending} onClick={onCancel}>
          Cancelar
        </CloseButton>
      </div>
    </form>
  );
}

function EndForm({
  action,
  pending,
  sent,
  current,
  today,
  error,
  message,
  onCancel,
}: SendingProps & {
  current: CurrentPlan;
  today: string;
  error: ActionState<unknown> | null;
  message: ReactNode;
  onCancel: () => void;
}) {
  const descriptionId = useId();
  const { earliest, suggested, hint } = endPlanForm(current, today);

  return (
    <form
      action={action}
      noValidate
      className="grid gap-3 rounded-lg border p-3"
      aria-label="Encerrar plano"
    >
      {message}
      <FormFields locked={pending} legend="Encerramento">
        <Field
          id={FIRST_FIELD.end}
          name="endsOn"
          type="date"
          label="Último dia do plano"
          min={earliest}
          defaultValue={(sent ?? error?.values)?.endsOn ?? suggested}
          hint={hint}
          errors={error?.fieldErrors?.endsOn}
        />
      </FormFields>
      <p id={descriptionId} className="text-sm">
        {current.charges ? (
          <>
            O mês desse dia é cobrado inteiro; depois dele, o aluno não recebe mensalidade nova. As
            já geradas continuam; não dá para encerrar antes de um mês que já tem mensalidade.
          </>
        ) : (
          "Depois desse dia, o plano não vale mais."
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          variant="destructive"
          pendingLabel="Encerrando…"
          sending={pending}
          aria-describedby={descriptionId}
        >
          Confirmar encerramento
        </SubmitButton>
        <CloseButton pending={pending} onClick={onCancel}>
          Cancelar
        </CloseButton>
      </div>
    </form>
  );
}
