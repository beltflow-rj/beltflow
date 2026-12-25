"use client";

import { useActionState, useOptimistic } from "react";

import { ANSWER_LIMIT_MS, uploadMs } from "@/lib/answer-limit";
import { type ActionState, settleFormAction, formValues } from "@/lib/forms";

/** Estado de uma ação com o número da resposta: o formulário remonta (key) a cada uma. */
export type AttemptState<T> = ActionState<T> & { attempt: number };

/**
 * useActionState de uma Server Action do financeiro: nunca rejeita (sem conexão, o erro fica no
 * formulário com o que foi digitado em `fields`) e conta as respostas. O formulário usa `attempt`
 * como key: o React limpa o formulário depois do envio e o seletor nativo só aplica a
 * defaultValue ao montar; remontando, o que a pessoa digitou volta depois de um erro.
 *
 * O quarto valor é o que está no ar agora (`fields`), ou null: fechado e aberto de novo no meio do envio, o formulário
 * mostra o que foi enviado, e não o valor sugerido ao lado de "Registrando…".
 *
 * `limitMs: null`: a ação já tem o próprio limite e a própria frase (o cadastro do aluno). Com os dois, vence este, que
 * começa antes, e a frase dela não aparecia.
 */
export function useAttemptAction<T>(
  action: (prev: ActionState<T>, formData: FormData) => Promise<ActionState<T>>,
  fields: readonly string[],
  { limitMs = ANSWER_LIMIT_MS }: { limitMs?: number | null } = {},
) {
  const [sent, setSent] = useOptimistic<Record<string, string> | null>(null);
  const [state, formAction, pending] = useActionState<AttemptState<T>, FormData>(
    async (prev, formData) => {
      const values = formValues(formData, [...fields]);
      setSent(values);
      return {
        ...(await settleFormAction(() => action(prev, formData), values, {
          limitMs: limitMs === null ? null : limitMs + uploadMs(formData),
        })),
        attempt: prev.attempt + 1,
      };
    },
    { status: "idle", attempt: 0 },
  );
  return [state, formAction, pending, sent] as const;
}
