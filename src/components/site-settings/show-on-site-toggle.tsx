"use client";

import { useActionState, useId } from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { FormMessage } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import { SwitchTrack } from "@/components/ui/switch-track";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { PUBLIC_CLASS_NAME_WARNING } from "./view";

/**
 * Interruptor "Aparece no site" de uma turma (dono e admin). O valor novo vai no bind da ação
 * (`action` já com o `!enabled`); o banco (set_class_show_on_site) confere o papel. Desligada, a
 * frase lembra que o nome da turma fica público ao ligar. Na academia suspensa ou encerrada, a
 * situação vira texto e o aviso de somente leitura fica no lugar do interruptor.
 */
export function ShowOnSiteToggle({
  action,
  classLabel,
  enabled,
  showWarning = true,
}: {
  action: FormAction;
  /** Nome da turma, para o nome acessível do interruptor nas listas. */
  classLabel: string;
  enabled: boolean;
  /** Repetir o aviso do nome público ao lado (na lista ele já vem no topo). */
  showWarning?: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const labelId = useId();
  const warningId = useId();
  const readOnly = useAcademyReadOnly();

  if (readOnly) {
    return (
      <div className="grid gap-2">
        <p className="text-sm font-medium">
          <span className="sr-only">{classLabel}: </span>
          Aparece no site
          {/* Sem "os horários estão no site": o site sai do ar com a academia suspensa. */}
          <span className="text-muted-foreground block text-xs">
            {enabled ? "Ligado" : "Desligado"}
          </span>
        </p>
        <ReadOnlyNotice />
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-1">
      <div className="flex items-center gap-2">
        <button
          type="submit"
          role="switch"
          aria-checked={enabled}
          aria-labelledby={labelId}
          aria-describedby={!enabled && showWarning ? warningId : undefined}
          disabled={pending}
          className="focus-visible:ring-ring/50 inline-flex h-11 shrink-0 items-center rounded-full px-1 outline-none focus-visible:ring-3 disabled:opacity-60"
        >
          <SwitchTrack on={enabled} pending={pending} />
        </button>
        <span id={labelId} className="text-sm font-medium">
          <span className="sr-only">{classLabel}: </span>
          Aparece no site
          <span className="text-muted-foreground block text-xs">
            {enabled ? "Ligado: os horários estão no site" : "Desligado"}
          </span>
        </span>
      </div>
      {!enabled && showWarning ? (
        <p id={warningId} className="text-muted-foreground text-xs">
          {PUBLIC_CLASS_NAME_WARNING}
        </p>
      ) : null}
      <FormMessage state={state} />
    </form>
  );
}
