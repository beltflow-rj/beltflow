"use client";

import { useActionState, useState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { setGraduationApproverAction } from "@/features/graduation/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

/** Trilho e botão do interruptor (só desenho: o estado vem escrito no texto e no aria-checked). */
function Track({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "border-foreground/40 relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
        on ? "bg-primary border-primary" : "bg-muted",
      )}
    >
      <span
        className={cn(
          "bg-background border-foreground/30 absolute size-4.5 rounded-full border shadow-sm transition-transform",
          on ? "translate-x-[1.375rem]" : "translate-x-0.5",
        )}
      />
    </span>
  );
}

/**
 * Interruptor "Aprova graduações" de um professor ativo (só o dono vê). Ligar pede confirmação;
 * desligar vale na hora. A decisão final é da RPC set_graduation_approver.
 */
export function ApproverSwitch({
  slug,
  membershipId,
  memberName,
  approves,
}: {
  slug: string;
  membershipId: string;
  memberName: string;
  approves: boolean;
}) {
  // O valor de destino vai no bind: depois do envio a página é revalidada e o interruptor
  // renasce com o estado novo (e uma ação para o estado seguinte).
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(setGraduationApproverAction.bind(null, slug, membershipId, !approves)),
    initialActionState,
  );
  // A confirmação vale para o resultado em que foi aberta: qualquer resposta nova a fecha (no
  // sucesso o interruptor já aparece ligado; no erro, a mensagem fica e dá para tentar de novo).
  const [openedAt, setOpenedAt] = useState<ActionState | null>(null);
  const confirming = !approves && openedAt === state;
  const label = `Aprova graduações: ${approves ? "ligado" : "desligado"}`;

  return (
    <div className="grid gap-2">
      {approves ? (
        <form action={action}>
          <SubmitButton
            role="switch"
            aria-checked
            aria-label={`${label}. Desligar para ${memberName}`}
            variant="ghost"
            className="h-11 justify-start gap-3 px-2"
            pendingLabel="Desligando…"
          >
            <Track on />
            {label}
          </SubmitButton>
        </form>
      ) : confirming ? (
        <form action={action} className="grid gap-3 rounded-lg border p-3">
          <p className="text-sm">
            Ligar: {memberName} vai poder confirmar faixas e aprovar graduações.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Ligando…">Ligar</SubmitButton>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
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
          className="h-11 justify-start gap-3 px-2"
          onClick={() => setOpenedAt(state)}
        >
          <Track on={false} />
          {label}
        </Button>
      )}
      <FormMessage state={state} />
    </div>
  );
}
