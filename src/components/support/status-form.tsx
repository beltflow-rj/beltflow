"use client";

import { CheckCheck, Eye } from "lucide-react";
import { type ReactNode, useActionState } from "react";

import { SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SUPPORT_STATUS_FIELD, type SupportStatus } from "@/features/support/schemas";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type StatusAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * Mudar a situação de uma mensagem na plataforma (Sprint 10a): "Marcar como vista" e "Marcar como
 * resolvida", só os que mudam alguma coisa. A ação já vem com o id da mensagem (bind no servidor).
 */
export function SupportStatusForms({
  action,
  current,
  context,
  reply,
}: {
  action: StatusAction;
  current: SupportStatus;
  /** Para o nome acessível do botão ("da mensagem de Fulano, 20/12/2026"). */
  context: string;
  /** "Responder por e-mail" (UX-M7), ao lado dos botões. */
  reply?: ReactNode;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const { message } = useFormError(state);
  return (
    <div className="grid gap-2">
      {message}
      {/* A mudança da pílula basta para quem vê; o leitor de tela ouve a confirmação (UX-B7). */}
      <p role="status" className="sr-only">
        {state.status === "success" ? state.message : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        {reply}
        {current === "new" ? (
          <form action={formAction}>
            <input type="hidden" name={SUPPORT_STATUS_FIELD} value="seen" />
            <SubmitButton
              variant="outline"
              className="bg-card"
              pendingLabel="Salvando…"
              aria-label={`Marcar como vista a mensagem ${context}`}
            >
              <Eye aria-hidden />
              Marcar como vista
            </SubmitButton>
          </form>
        ) : null}
        {current !== "resolved" ? (
          <form action={formAction}>
            <input type="hidden" name={SUPPORT_STATUS_FIELD} value="resolved" />
            <SubmitButton
              pendingLabel="Salvando…"
              aria-label={`Marcar como resolvida a mensagem ${context}`}
            >
              <CheckCheck aria-hidden />
              Marcar como resolvida
            </SubmitButton>
          </form>
        ) : (
          <form action={formAction}>
            <input type="hidden" name={SUPPORT_STATUS_FIELD} value="seen" />
            <SubmitButton
              variant="outline"
              className="bg-card"
              pendingLabel="Salvando…"
              aria-label={`Reabrir como vista a mensagem ${context}`}
            >
              <Eye aria-hidden />
              Reabrir como vista
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
