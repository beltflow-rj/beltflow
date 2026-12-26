"use client";

import { type ReactNode, useActionState, useState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { SwitchTrack } from "@/components/ui/switch-track";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/** Na tela estreita (320 px), o texto quebra de linha em vez de alargar o cartão. */
const SWITCH = "h-auto min-h-11 shrink justify-start gap-3 px-2 py-1 text-left whitespace-normal";

/**
 * Interruptor de uma marca de um professor ativo (só o dono vê): "Aprova graduações" ou "Registra pagamentos". Ligar
 * pede confirmação e diz o que muda; desligar vale na hora. A decisão final é da função do banco.
 */
export function MemberMarkSwitch({
  mark,
  memberName,
  on,
  action: setMark,
  children,
}: {
  /** O nome da marca, como na lista da equipe. */
  mark: string;
  memberName: string;
  on: boolean;
  /** Grava o valor pedido: a ação da marca, com a academia e a pessoa no bind. */
  action: (allowed: boolean, prev: ActionState) => Promise<ActionState>;
  /** O que a pessoa passa a poder, e a não poder, antes de ligar. */
  children: ReactNode;
}) {
  // O valor de destino vai no bind: depois do envio a página é revalidada e o interruptor
  // renasce com o estado novo (e uma ação para o estado seguinte).
  const [state, action, pending] = useActionState<ActionState, FormData>(
    settledAction(setMark.bind(null, !on)),
    initialActionState,
  );
  // A confirmação vale para o resultado em que foi aberta: qualquer resposta nova a fecha (no
  // sucesso o interruptor já aparece ligado; no erro, a mensagem fica e dá para tentar de novo).
  const [openedAt, setOpenedAt] = useState<ActionState | null>(null);
  const confirming = !on && openedAt === state;
  const label = `${mark}: ${on ? "ligado" : "desligado"}`;

  return (
    <div className="grid gap-2">
      {on ? (
        <form action={action}>
          <SubmitButton
            role="switch"
            aria-checked
            aria-label={`${label}. Desligar para ${memberName}`}
            variant="ghost"
            className={SWITCH}
            pendingLabel="Desligando…"
          >
            <SwitchTrack on />
            {label}
          </SubmitButton>
        </form>
      ) : confirming ? (
        <form action={action} className="grid gap-3 rounded-lg border p-3">
          <div className="grid gap-2 text-sm text-pretty">{children}</div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Ligando…">Ligar</SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={pending}
              onClick={() => setOpenedAt(null)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          role="switch"
          aria-checked={false}
          aria-label={`${label}. Ligar para ${memberName}`}
          variant="ghost"
          className={SWITCH}
          onClick={() => setOpenedAt(state)}
        >
          <SwitchTrack on={false} />
          {label}
        </Button>
      )}
      <FormMessage state={state} />
    </div>
  );
}
