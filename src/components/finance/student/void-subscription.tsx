"use client";

import { Undo2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useRef } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { FormFields, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { voidSubscriptionAction } from "@/features/finance/actions";
import { competenceMonth, formatCompetence } from "@/lib/finance/domain";
import { REASON_FIELDS } from "@/lib/finance/form-data";
import { financePath } from "@/lib/finance/paths";
import type { ActionState } from "@/lib/forms";
import { FINANCE_LIMITS as L } from "@/lib/validations/finance";

import { CloseButton, InlineResult, useInlineForm, usePlanGone } from "./inline-form";
import { type AttemptState, useAttemptAction } from "./use-attempt-action";
import { voidBlockedText, type VoidNotice } from "./view";

/**
 * O motivo e a confirmação de "Anular ligação". Quem abre guarda o estado e o erro (useFormError),
 * para um erro dispensado não voltar quando a pessoa abre de novo.
 */
export function VoidSubscriptionForm({
  state,
  action,
  pending,
  sent,
  reasonId,
  label,
  notice,
  intro,
  reason = "",
  cancelReason = null,
  submitLabel = "Confirmar anulação",
  error,
  message,
  onCancel,
}: {
  state: AttemptState<undefined>;
  action: (formData: FormData) => void;
  /** Há uma anulação no ar. */
  pending: boolean;
  /** O que está no ar. */
  sent: Record<string, string> | null;
  reasonId: string;
  label: string;
  notice: VoidNotice;
  /** Por que esta tela abriu, quando a pessoa não tocou em "Anular ligação". */
  intro?: string;
  /** O motivo que já vem escrito. */
  reason?: string;
  /** O do cancelamento da mensalidade (lastCancelReason): já vem escrito, e a dica diz de onde veio. */
  cancelReason?: string | null;
  submitLabel?: string;
  error: ActionState<undefined> | null;
  message: ReactNode;
  onCancel: () => void;
}) {
  const descriptionId = useId();
  return (
    <form
      key={state.attempt}
      action={action}
      noValidate
      className="grid gap-3 rounded-lg border p-3"
      aria-label={label}
    >
      {message}
      {intro ? <p className="bg-muted rounded-lg p-3 text-sm wrap-anywhere">{intro}</p> : null}
      <FormFields locked={pending} legend="Anulação">
        <TextareaField
          id={reasonId}
          name="reason"
          label="Motivo da anulação"
          hint={`${cancelReason ? "É o motivo do cancelamento da mensalidade: mude se precisar. " : ""}De ${L.voidReasonMin} a ${L.voidReasonMax} caracteres. Não registre dados de saúde.`}
          minLength={L.voidReasonMin}
          maxLength={L.voidReasonMax}
          rows={2}
          defaultValue={(sent ?? error?.values)?.reason ?? cancelReason ?? reason}
          errors={error?.fieldErrors?.reason}
        />
      </FormFields>
      <div id={descriptionId} className="grid gap-1.5 text-sm wrap-anywhere">
        <p>{notice.effect}</p>
        <p>{notice.next}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          variant="destructive"
          pendingLabel="Anulando…"
          sending={pending}
          aria-describedby={descriptionId}
        >
          {submitLabel}
        </SubmitButton>
        <CloseButton pending={pending} onClick={onCancel}>
          Voltar
        </CloseButton>
      </div>
    </form>
  );
}

/** No lugar do botão: a mensalidade que precisa ser cancelada antes, com o atalho para o mês dela. */
export function VoidBlocked({ slug, months }: { slug: string; months: readonly string[] }) {
  const first = months[0];
  if (!first) return null;
  return (
    <div className="text-sm">
      <p className="text-muted-foreground">{voidBlockedText(months)}</p>
      <Link
        href={financePath(slug, competenceMonth(first))}
        className="text-primary inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
      >
        Abrir {formatCompetence(first)}
      </Link>
    </div>
  );
}

/**
 * "Anular ligação" de um plano já encerrado, em "Planos anteriores" (dono e financeiro). Fica
 * montado depois de anular, para a confirmação continuar na tela.
 */
export function VoidPastSubscription({
  slug,
  subscriptionId,
  label,
  notice,
  billedCompetences,
  voided,
  cancelReason = null,
}: {
  slug: string;
  subscriptionId: string;
  /** "Adulto, de 01/03/2026 a 30/06/2026", para o nome acessível do botão. */
  label: string;
  notice: VoidNotice;
  /** Meses com mensalidade não cancelada: com algum, a frase entra no lugar do botão. */
  billedCompetences: readonly string[];
  voided: boolean;
  /** O motivo com que a mensalidade desta ligação foi cancelada, de quem parou (lastCancelReason). */
  cancelReason?: string | null;
}) {
  const [state, formAction, pending, sent] = useAttemptAction(
    voidSubscriptionAction.bind(null, slug, subscriptionId, useOpenedBy()),
    REASON_FIELDS,
  );
  const reasonId = `field-void-plan-${subscriptionId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const form = useInlineForm(state, reasonId, triggerRef, resultRef);
  const { error, message, dismiss } = useFormError(state);
  const doubtRef = usePlanGone(voided);

  if (voided && !form.result) return null;

  return (
    <div className="mt-1.5 grid gap-3">
      <InlineResult result={form.result} resultRef={resultRef} />
      {voided ? null : form.isOpen ? (
        <VoidSubscriptionForm
          state={state}
          action={formAction}
          pending={pending}
          sent={sent}
          reasonId={reasonId}
          label={`Anular ligação: ${label}`}
          notice={notice}
          cancelReason={cancelReason}
          error={error}
          message={message}
          onCancel={() => {
            doubtRef.current = error !== null;
            dismiss();
            form.close();
          }}
        />
      ) : billedCompetences.length > 0 ? (
        <VoidBlocked slug={slug} months={billedCompetences} />
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="h-11 w-fit px-4"
          aria-label={`Anular ligação: ${label}`}
          onClick={form.open}
        >
          <Undo2 aria-hidden />
          Anular ligação
        </Button>
      )}
    </div>
  );
}
