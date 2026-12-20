"use client";

import { type ReactNode, useActionState, useId, useRef, useState } from "react";
import { flushSync, useFormStatus } from "react-dom";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import type { FormAction } from "./types";

function CancelButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 rounded-full"
      disabled={pending}
      onClick={onClick}
    >
      Cancelar
    </Button>
  );
}

/**
 * Ação que não se desfaz (excluir os dados, descartar a quarentena) em dois passos, no próprio
 * lugar: o botão abre a frase da consequência com "Confirmar" (vermelho) e "Cancelar". O foco
 * acompanha a troca, e o erro fica no próprio controle.
 */
export function ConfirmTwice({
  action,
  children,
  description,
  confirmLabel,
  pendingLabel,
  triggerClassName,
  destructiveTrigger = false,
  allowWhenReadOnly = false,
}: {
  action: FormAction;
  /** Conteúdo do botão que abre a confirmação (ícone e texto). */
  children: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  triggerClassName?: string;
  destructiveTrigger?: boolean;
  /** Pedido de titular (LGPD) que a academia suspensa ainda faz (09a, BD-B7). */
  allowWhenReadOnly?: boolean;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();

  if (!confirming) {
    return (
      <div className="grid gap-2">
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className={cn(
            "bg-card h-11 w-fit rounded-full px-4",
            destructiveTrigger && "text-destructive",
            triggerClassName,
          )}
          onClick={() => {
            flushSync(() => setConfirming(true));
            confirmRef.current?.focus();
          }}
        >
          {children}
        </Button>
        <FormMessage state={state} />
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-3">
      <FormMessage state={state} />
      <div id={descriptionId} className="text-sm">
        {description}
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          ref={confirmRef}
          variant="destructive"
          pendingLabel={pendingLabel}
          aria-describedby={descriptionId}
          allowWhenReadOnly={allowWhenReadOnly}
        >
          {confirmLabel}
        </SubmitButton>
        <CancelButton
          onClick={() => {
            flushSync(() => setConfirming(false));
            triggerRef.current?.focus();
          }}
        />
      </div>
    </form>
  );
}
