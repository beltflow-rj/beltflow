"use client";

import { ShieldCheck, Trash2 } from "lucide-react";
import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ConfirmTwice } from "./confirm-twice";
import type { FormAction } from "./types";

/** "Liberar" um pedido da quarentena (só o dono): ele volta para a lista como novo. */
export function ReleaseSpamButton({ action, who }: { action: FormAction; who: string }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  return (
    <form action={formAction} className="grid gap-2">
      <SubmitButton variant="outline" className="bg-card w-fit" pendingLabel="Liberando…">
        <ShieldCheck aria-hidden />
        Liberar<span className="sr-only"> o pedido de {who}</span>
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

/**
 * "Descartar todos" da quarentena (só o dono), em dois passos: apaga os pedidos de vez. Limpar a
 * quarentena não é pedido de titular: na academia suspensa o banco recusa (discard_spam_leads usa
 * private.require_role), e no lugar de "Descartar de vez" fica o aviso de somente leitura.
 */
export function DiscardSpamControl({ action, count }: { action: FormAction; count: number }) {
  return (
    <ConfirmTwice
      action={action}
      confirmLabel="Descartar de vez"
      pendingLabel="Descartando…"
      destructiveTrigger
      description={
        count === 1
          ? "O pedido em quarentena sai agora e não dá para desfazer. Libere antes o que for de verdade."
          : `Os ${count} pedidos em quarentena saem agora e não dá para desfazer. Libere antes os que forem de verdade.`
      }
    >
      <Trash2 aria-hidden />
      Descartar todos
    </ConfirmTwice>
  );
}
