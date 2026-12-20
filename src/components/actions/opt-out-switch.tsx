"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import { SwitchTrack } from "@/components/ui/switch-track";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * Interruptor "Não quer mensagens" (Sprint 08a) do aluno ou do responsável: só dono e admin veem.
 * Ligado, os avisos não oferecem WhatsApp para essa pessoa e sugerem falar pessoalmente. A ação já
 * vem com o valor de destino no bind; depois do envio a página é revalidada e o interruptor renasce
 * com o estado novo. Quem decide é a RPC set_contact_opt_out.
 */
export function OptOutSwitch({
  optedOut,
  action,
  who,
}: {
  optedOut: boolean;
  /** setContactOptOutAction com o tipo e o id no bind. */
  action: FormAction;
  who: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const label = `Não quer mensagens: ${optedOut ? "ligado" : "desligado"}`;
  return (
    <form action={formAction} className="grid gap-2">
      {/* O valor de destino: "on" liga; sem o campo, desliga (optOutSchema). */}
      {optedOut ? null : <input type="hidden" name="value" value="on" />}
      <SubmitButton
        role="switch"
        aria-checked={optedOut}
        aria-label={`${label}. ${optedOut ? "Desligar" : "Ligar"} para ${who}`}
        variant="ghost"
        className="h-11 w-fit justify-start gap-3 px-2"
        pendingLabel={optedOut ? "Desligando…" : "Ligando…"}
      >
        <SwitchTrack on={optedOut} />
        {label}
      </SubmitButton>
      <p className="text-muted-foreground text-sm text-pretty">
        {optedOut
          ? "Os avisos não oferecem WhatsApp para esta pessoa. Fale pessoalmente."
          : "Ligue quando a pessoa pedir para não receber mensagens da academia."}
      </p>
      <FormMessage state={state} />
    </form>
  );
}
