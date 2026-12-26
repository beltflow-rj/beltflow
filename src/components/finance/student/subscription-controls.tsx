"use client";

import { CalendarX2, Repeat, Undo2, WalletCards } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useOpenedBy } from "@/components/app/opened-by";
import {
  Field,
  FormFields,
  FormMessage,
  focusReply,
  SubmitButton,
  useFormError,
} from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import {
  endSubscriptionAction,
  subscribeStudentAction,
  voidSubscriptionAction,
} from "@/features/finance/actions";
import { type DiscountKind, formatCompetence } from "@/lib/finance/domain";
import {
  END_SUBSCRIPTION_FIELDS,
  REASON_FIELDS,
  SUBSCRIPTION_FIELDS,
} from "@/lib/finance/form-data";
import type { ActionState } from "@/lib/forms";
import { FINANCE_LIMITS as L } from "@/lib/validations/finance";
import { formatDateBR } from "@/lib/students/domain";

import { useRefresh, useRefreshWhenClosed } from "../use-request-id";
import { CloseButton, usePlanGone } from "./inline-form";
import { PlanFields, type PlanValues } from "./plan-fields";
import { useAttemptAction } from "./use-attempt-action";
import {
  endPlanForm,
  type LinkToRedo,
  type PlanOption,
  type StopShortcut,
  subscriptionDefaults,
  suggestedStart,
  SWITCH_REASON,
  switchPlanForm,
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
  /** O que "Ligar a um plano" traz da ligação que acabou de ser anulada. */
  redo: LinkToRedo | null;
  /** Planos ativos da academia (vazio: a academia ainda não cadastrou nenhum). */
  plans: PlanOption[];
  today: string;
  defaultDueDay: number;
  /** O aluno pode receber plano agora (canSubscribeStudent). */
  canSubscribe: boolean;
  plansHref: string;
  /** Quem veio de cancelar a mensalidade de quem parou já encontra este formulário aberto. */
  arrival?: StopShortcut | null;
  /** O motivo desse cancelamento, que já vem escrito ao anular (lastCancelReason). */
  cancelReason?: string | null;
};

/** "switch": o primeiro passo da troca de um plano que ainda não começou (switchPlanForm); o segundo é "subscribe". */
type Mode = "idle" | "subscribe" | "end" | "void" | "switch";

/** O primeiro campo de cada formulário, que recebe o foco quando ele abre. */
const FIRST_FIELD: Record<Exclude<Mode, "idle">, string> = {
  subscribe: "field-sub-plan",
  end: "field-end-date",
  void: "field-void-plan-current",
  switch: "field-void-plan-current",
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
  redo,
  plans,
  today,
  defaultDueDay,
  canSubscribe,
  plansHref,
  arrival = null,
  cancelReason = null,
}: Props) {
  const userId = useOpenedBy();
  const [subState, subAction, subPending, subSent] = useAttemptAction(
    subscribeStudentAction.bind(null, slug, studentId, userId),
    SUBSCRIPTION_FIELDS,
  );
  const [endState, endAction, endPending, endSent] = useAttemptAction(
    endSubscriptionAction.bind(null, slug, current?.id ?? "", userId),
    END_SUBSCRIPTION_FIELDS,
  );
  const [voidState, voidAction, voidPending, voidSent] = useAttemptAction(
    voidSubscriptionAction.bind(null, slug, current?.id ?? "", userId),
    REASON_FIELDS,
  );
  const states = { subscribe: subState, end: endState, void: voidState, switch: voidState };
  // Aqui, e não dentro de cada formulário: ele remonta a cada resposta (key), e o erro novo já
  // nasceria visto, sem levar o foco (iria para o começo da página).
  const voidError = useFormError(voidState);
  const formErrors = {
    subscribe: useFormError(subState),
    end: useFormError(endState),
    void: voidError,
    switch: voidError,
  };
  // O formulário aberto e o número da resposta dele quando abriu: uma resposta de sucesso depois
  // disso fecha o formulário (sem estado extra) e a confirmação fica no lugar dele.
  const [opened, setOpened] = useState<{ mode: Mode; attempt: number; secondStep?: boolean }>({
    mode: "idle",
    attempt: 0,
    ...(arrival && { mode: arrival.mode }),
  });
  const subscribeRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLButtonElement>(null);
  const voidRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const last = opened.mode === "idle" ? null : states[opened.mode];
  const result = last?.status === "success" && last.attempt > opened.attempt ? last : null;
  const mode: Mode = result ? "idle" : opened.mode;
  // Anulada a ligação que ia ser trocada, e a ficha já sem ela: o plano novo se escolhe em seguida.
  if (opened.mode === "switch" && result && !current && redo)
    setOpened({ mode: "subscribe", attempt: subState.attempt, secondStep: true });
  const secondStep = mode === "subscribe" && opened.secondStep === true;

  const doubtRef = usePlanGone(current === null);
  const refresh = useRefresh();
  useRefreshWhenClosed(subState, mode === "subscribe");
  useRefreshWhenClosed(endState, mode === "end");
  useRefreshWhenClosed(voidState, mode === "void" || mode === "switch");

  // Deu certo: o botão de envio sumiu, então o foco vai para a confirmação.
  useEffect(() => {
    if (result) focusReply(resultRef.current);
  }, [result]);
  useEffect(() => {
    if (secondStep) focusReply(document.getElementById(FIRST_FIELD.subscribe));
  }, [secondStep]);

  const arrivedAt = useRef(arrival?.mode);
  useEffect(() => {
    if (arrivedAt.current) focusReply(document.getElementById(FIRST_FIELD[arrivedAt.current]));
  }, []);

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
    ({ subscribe: subscribeRef, end: endRef, void: voidRef, switch: subscribeRef })[
      from
    ].current?.focus();
    doubtRef.current = error !== null;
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
          redo={redo}
          secondStep={secondStep}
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
          until={arrival?.mode === "end" ? arrival.until : null}
          today={today}
          error={formErrors.end.error}
          message={formErrors.end.message}
          onCancel={() => close("end")}
        />
      ) : mode === "switch" && current ? (
        <VoidSubscriptionForm
          state={voidState}
          action={voidAction}
          pending={voidPending}
          sent={voidSent}
          reasonId={FIRST_FIELD.switch}
          label="Trocar de plano"
          intro={`Passo 1 de 2: anule a ligação com o plano ${current.planName}. Ele ${current.startsOn > today ? "ainda não começou" : "começa hoje"}, e assim o plano novo vale desde o mesmo dia, ${formatDateBR(current.startsOn)}.`}
          reason={SWITCH_REASON}
          submitLabel="Anular e escolher o plano novo"
          notice={{
            effect: current.voidNotice.effect,
            next: "Em seguida, você escolhe o plano novo. Até lá, o aluno fica sem plano.",
          }}
          error={formErrors.switch.error}
          message={formErrors.switch.message}
          onCancel={() => close("switch")}
        />
      ) : mode === "void" && current ? (
        <VoidSubscriptionForm
          state={voidState}
          action={voidAction}
          pending={voidPending}
          sent={voidSent}
          reasonId={FIRST_FIELD.void}
          label={`Anular ligação: ${current.planName}`}
          reason={cancelReason ?? ""}
          reasonNote={
            cancelReason
              ? "É o motivo do cancelamento da mensalidade: mude se precisar."
              : undefined
          }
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
                onClick={() =>
                  open(current && switchPlanForm(current, today).restart ? "switch" : "subscribe")
                }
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
  redo,
  secondStep,
  plans,
  today,
  defaultDueDay,
  error,
  message,
  onCancel,
}: SendingProps & {
  current: CurrentPlan | null;
  lastEnded: LastEnded | null;
  redo: LinkToRedo | null;
  /** A ligação de antes acabou de ser anulada para esta troca: o plano se escolhe, e não vem o mesmo. */
  secondStep: boolean;
  plans: PlanOption[];
  today: string;
  defaultDueDay: number;
  error: ActionState<unknown> | null;
  message: ReactNode;
  onCancel: () => void;
}) {
  const change = current && switchPlanForm(current, today);
  const initial = subscriptionDefaults(
    change
      ? change.suggested
      : (redo?.startsOn ?? suggestedStart(today, lastEnded?.endsOn ?? null)),
    current ??
      (redo && {
        planId: secondStep ? "" : redo.planId,
        dueDay: redo.dueDay,
        discountKind: "none",
        discountValue: null,
      }),
    sent ?? error?.values,
  );
  const [values, setValues] = useState<PlanValues>(() => ({
    ...initial,
    // O plano enviado pode ter sido arquivado: a lista já não o tem.
    planId: plans.some((p) => p.id === initial.planId) ? initial.planId : "",
  }));
  const errors = error?.fieldErrors;

  return (
    <form
      action={action}
      noValidate
      className="grid gap-4 rounded-lg border p-3"
      aria-label={current || secondStep ? "Trocar de plano" : "Ligar a um plano"}
    >
      {message}
      {!current && redo ? (
        <p className="bg-muted rounded-lg p-3 text-sm wrap-anywhere">
          {secondStep ? redo.switchNote : redo.note}
        </p>
      ) : null}
      <FormFields locked={pending} legend="Dados do plano">
        <PlanFields
          plans={plans}
          values={values}
          onChange={(changes) => setValues((now) => ({ ...now, ...changes }))}
          errors={errors}
          defaultDueDay={defaultDueDay}
          firstMonth={
            current || redo ? undefined : { today, lastEndedOn: lastEnded?.endsOn ?? null }
          }
          startsHint={
            current ? (
              <>
                <span className="mt-1 block">
                  Na troca, o plano atual ({current.planName}) termina na véspera desta data. Se a
                  troca for no meio do mês, aquele mês fica no plano atual e o novo vale a partir do
                  mês seguinte.
                </span>
                <span className="mt-1 block">
                  A data tem de ser depois de {formatDateBR(current.startsOn)}, o início do plano
                  atual, e não pode vir antes de um mês que já tem mensalidade gerada. Se o plano
                  atual foi ligado errado, não troque: anule a ligação errada e ligue de novo.
                </span>
                {change?.kept ? (
                  <span className="text-foreground mt-1 block font-semibold">
                    A data sugerida é {formatDateBR(change.suggested)}, porque{" "}
                    {formatCompetence(change.kept)} já tem mensalidade e fica no plano atual. Para o
                    plano novo valer nesse mês, cancele antes essa mensalidade e troque de novo.
                  </span>
                ) : null}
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
            ) : null
          }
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
  until,
  today,
  error,
  message,
  onCancel,
}: SendingProps & {
  current: CurrentPlan;
  /** O último dia que para a cobrança, para quem veio do cancelamento. */
  until: string | null;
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
          defaultValue={(sent ?? error?.values)?.endsOn ?? until ?? suggested}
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
