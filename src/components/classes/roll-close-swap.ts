"use client";

import { createContext, startTransition, useActionState, useMemo } from "react";

import { type ActionState, initialActionState } from "@/lib/forms";

type Send = () => Promise<ActionState>;

/** A troca de professor pedida na confirmação de "Fechar chamada" (RollCloseTeacher). */
export type TeacherSwap = { state: ActionState; pending: boolean; run: (send: Send) => void };

/**
 * Guardada por quem fecha, e não pela pergunta: "Voltar" tira a pergunta da tela com a troca ainda no ar, e a falha
 * dela se perdia, com a aula no nome errado. O limite de espera é o de settleFormAction.
 */
export function useTeacherSwap(): TeacherSwap {
  const [state, send, pending] = useActionState<ActionState, Send>(
    (_prev, run) => run(),
    initialActionState,
  );
  return useMemo(
    () => ({ state, pending, run: (run) => startTransition(() => send(run)) }),
    [state, pending, send],
  );
}

export const TeacherSwapContext = createContext<TeacherSwap | null>(null);
