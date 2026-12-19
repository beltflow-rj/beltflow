"use client";

import { useActionState } from "react";

import { type ActionState, settleFormAction, formValues } from "@/lib/forms";

/** Estado de uma ação com o número da resposta: o formulário remonta (key) a cada uma. */
export type AttemptState<T> = ActionState<T> & { attempt: number };

/**
 * useActionState de uma Server Action do financeiro: nunca rejeita (sem conexão, o erro fica no
 * formulário com o que foi digitado em `fields`) e conta as respostas. O formulário usa `attempt`
 * como key: o React limpa o formulário depois do envio e o seletor nativo só aplica a
 * defaultValue ao montar; remontando, o que a pessoa digitou volta depois de um erro.
 */
export function useAttemptAction<T>(
  action: (prev: ActionState<T>, formData: FormData) => Promise<ActionState<T>>,
  fields: readonly string[],
) {
  return useActionState<AttemptState<T>, FormData>(
    async (prev, formData) => ({
      ...(await settleFormAction(() => action(prev, formData), formValues(formData, [...fields]))),
      attempt: prev.attempt + 1,
    }),
    { status: "idle", attempt: 0 },
  );
}
