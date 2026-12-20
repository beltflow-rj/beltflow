"use client";

import { Archive } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import type { FormAction } from "./types";

/**
 * "Arquivar evento" em dois passos, no próprio lugar: a frase da consequência com "Arquivar" e
 * "Cancelar". Arquivar nunca apaga (os resultados ficam no quadro e nas fichas); o evento sai da
 * lista. Depois de arquivar, volta para `doneHref`.
 */
export function ArchiveChampionshipControl({
  action,
  doneHref,
  eventName,
}: {
  action: FormAction;
  doneHref: string;
  eventName: string;
}) {
  const router = useRouter();
  // A navegação sai da própria ação: depois de arquivar, a página revalida e pode tirar este
  // controle da tela antes de um efeito rodar (o evento arquivado não mostra "Arquivar").
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev, formData) => {
    const result = await settledAction(action)(prev, formData);
    if (result.status === "success") router.push(doneHref);
    return result;
  }, initialActionState);
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  if (!confirming) {
    return (
      <div className="grid gap-2">
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className="bg-card h-11 w-fit rounded-full px-4"
          onClick={() => {
            flushSync(() => setConfirming(true));
            confirmRef.current?.focus();
          }}
        >
          <Archive aria-hidden />
          Arquivar evento
        </Button>
        <FormMessage state={state} />
      </div>
    );
  }
  return (
    <form action={formAction} className="bg-muted/50 grid gap-3 rounded-2xl p-4">
      <p className="text-sm text-pretty">
        Arquivar <strong className="font-bold">{eventName}</strong>? O evento sai da lista, mas os
        resultados continuam no quadro de medalhas e nas fichas dos alunos.
      </p>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton ref={confirmRef} pendingLabel="Arquivando…">
          Arquivar
        </SubmitButton>
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-full"
          onClick={() => {
            flushSync(() => setConfirming(false));
            triggerRef.current?.focus();
          }}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
