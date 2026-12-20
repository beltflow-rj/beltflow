"use client";

import { LoaderCircle } from "lucide-react";
import { useActionState, useId } from "react";

import { FormMessage } from "@/components/forms/form-parts";
import { setDegreeCertificatesAction } from "@/features/certificates/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * Interruptor "Certificado também nos graus" de uma academia (só a equipe BeltFlow, na
 * /platform). Desligado, só a troca de faixa gera certificado (D-S6-2). O valor novo vai no bind
 * da ação; o banco (set_degree_certificates) confere que é Super Admin.
 */
export function DegreeCertificatesToggle({
  academyId,
  academyName,
  enabled,
}: {
  academyId: string;
  academyName: string;
  enabled: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(setDegreeCertificatesAction.bind(null, academyId, !enabled)),
    initialActionState,
  );
  const labelId = useId();

  return (
    <form action={formAction} className="grid gap-1">
      <div className="flex items-center gap-2">
        <button
          type="submit"
          role="switch"
          aria-checked={enabled}
          aria-labelledby={labelId}
          disabled={pending}
          className={cn(
            "focus-visible:ring-ring/50 relative inline-flex h-11 w-16 shrink-0 items-center rounded-full outline-none focus-visible:ring-3 disabled:opacity-60",
          )}
        >
          <span
            className={cn(
              "absolute inset-x-1 h-7 rounded-full border transition-colors",
              // Desligado com borda visível (3:1 com o fundo), não só um cinza claro sobre branco.
              enabled ? "bg-primary border-primary" : "bg-muted border-muted-foreground/60",
            )}
            aria-hidden
          />
          <span
            className={cn(
              "bg-background relative flex size-6 items-center justify-center rounded-full border shadow-sm transition-transform",
              enabled ? "translate-x-8" : "border-foreground/40 translate-x-2",
            )}
            aria-hidden
          >
            {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
          </span>
        </button>
        <span id={labelId} className="text-sm">
          <span className="sr-only">{academyName}: </span>
          Certificado também nos graus
          <span className="text-muted-foreground block text-xs">
            {enabled ? "Ligado" : "Desligado: só na troca de faixa"}
          </span>
        </span>
      </div>
      {/* Erro ou sucesso ("Certificado nos graus ligado."), anunciado pelo leitor de tela. */}
      <FormMessage state={state} />
    </form>
  );
}
