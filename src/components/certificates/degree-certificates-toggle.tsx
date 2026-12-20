"use client";

import { useActionState, useId } from "react";

import { FormMessage } from "@/components/forms/form-parts";
import { SwitchTrack } from "@/components/ui/switch-track";
import { setDegreeCertificatesAction } from "@/features/certificates/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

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
          className="focus-visible:ring-ring/50 inline-flex h-11 shrink-0 items-center rounded-full px-1 outline-none focus-visible:ring-3 disabled:opacity-60"
        >
          <SwitchTrack on={enabled} pending={pending} />
        </button>
        <span id={labelId} className="text-sm font-medium">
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
