"use client";

import { useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import {
  ALERT_KIND_DESCRIPTIONS,
  ALERT_KIND_LABELS,
  ALERT_KINDS,
  type AlertSettings,
} from "@/lib/actions/domain";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { thresholdLabel, THRESHOLDS, type ThresholdField } from "./view";

const FIELDS = [
  "absenceShortDays",
  "absenceLongDays",
  "invoiceOverdueDays",
  "leadUnattendedHours",
  "certificatePendingDays",
  "classLowRate",
  "classLowWeeks",
  "enabledKinds",
  "pilotStartedOn",
];

/**
 * Configurações → Ações, a parte dos sinais (só o dono salva; save_alert_settings): cada sinal
 * ligado ou desligado, com o prazo dele, e desde quando a academia usa o BeltFlow (a linha de base
 * dos Resultados). Num erro, os valores digitados voltam.
 */
export function AlertSettingsForm({
  action,
  settings,
  today,
}: {
  action: FormAction;
  settings: AlertSettings;
  /** Hoje no fuso da academia: o início do uso do BeltFlow não pode estar no futuro. */
  today: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, FIELDS),
    initialActionState,
  );
  const values = state.status === "error" ? state.values : undefined;
  const enabled =
    values?.enabledKinds !== undefined
      ? new Set(values.enabledKinds.split(",").filter(Boolean))
      : new Set<string>(settings.enabledKinds);
  const valueOf = (name: ThresholdField["name"]) => values?.[name] ?? String(settings[name] ?? "");

  return (
    <form action={formAction} noValidate className="grid gap-6">
      <FormMessage state={state} />
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-base font-bold">Sinais</legend>
        <ul className="divide-border/70 grid divide-y">
          {ALERT_KINDS.map((kind) => (
            <li key={kind} className="grid gap-3 py-4 first:pt-0">
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  name="enabledKinds"
                  value={kind}
                  defaultChecked={enabled.has(kind)}
                  className="accent-primary mt-1 size-5 shrink-0"
                  aria-describedby={`sinal-${kind}-desc`}
                />
                <span className="grid gap-0.5">
                  <span className="text-[0.9375rem] font-bold">{ALERT_KIND_LABELS[kind]}</span>
                  <span id={`sinal-${kind}-desc`} className="text-muted-foreground text-sm">
                    {ALERT_KIND_DESCRIPTIONS[kind]}
                  </span>
                </span>
              </label>
              {THRESHOLDS[kind].length > 0 ? (
                <div className="flex flex-wrap gap-4 pl-8">
                  {THRESHOLDS[kind].map((t) => (
                    <Field
                      key={t.name}
                      id={`field-${t.name}`}
                      name={t.name}
                      label={thresholdLabel(t)}
                      hint={`De ${t.min} a ${t.max}.`}
                      type="number"
                      inputMode="numeric"
                      min={t.min}
                      max={t.max}
                      step={1}
                      defaultValue={valueOf(t.name)}
                      errors={state.fieldErrors?.[t.name]}
                      className="w-44"
                    />
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {state.fieldErrors?.enabledKinds?.length ? (
          <p className="text-destructive text-xs">{state.fieldErrors.enabledKinds.join(" ")}</p>
        ) : null}
      </fieldset>

      <Field
        id="field-pilotStartedOn"
        name="pilotStartedOn"
        label="Desde quando a academia usa o BeltFlow (opcional)"
        hint="Os Resultados mostram os números de antes e de depois desta data."
        type="date"
        max={today}
        defaultValue={values?.pilotStartedOn ?? settings.pilotStartedOn ?? ""}
        errors={state.fieldErrors?.pilotStartedOn}
        className="w-fit"
      />

      <SubmitButton pendingLabel="Salvando…" className="justify-self-start">
        Salvar prazos
      </SubmitButton>
    </form>
  );
}
