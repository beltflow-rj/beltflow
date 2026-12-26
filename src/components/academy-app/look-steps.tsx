"use client";

import { Send, Undo2 } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { ConfirmTwice } from "@/components/leads/confirm-twice";
import type { FormAction } from "@/components/leads/types";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function SubmitLook({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  return (
    <form action={formAction} className="grid gap-3">
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Mandando…" className="w-fit">
        <Send aria-hidden />
        Mandar para o dono aprovar
      </SubmitButton>
    </form>
  );
}

export function WithdrawLook({ action }: { action: FormAction }) {
  return (
    <ConfirmTwice
      action={action}
      confirmLabel="Voltar ao da BeltFlow"
      pendingLabel="Voltando…"
      description="Quem instalar daqui em diante vê o nome e o ícone da BeltFlow. Em quem já instalou, o ícone pode demorar a mudar, ou não mudar. Os arquivos do ícone são apagados: para voltar atrás, envie o logo de novo, e o dono aprova."
      destructiveTrigger
    >
      <Undo2 aria-hidden />
      Voltar ao ícone da BeltFlow
    </ConfirmTwice>
  );
}
