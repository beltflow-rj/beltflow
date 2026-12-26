"use client";

import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import { Label } from "@/components/ui/label";
import { APP_COLOR, APP_LOOK_LIMITS } from "@/lib/app-look/domain";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

const FIELDS = ["shortName", "appName", "color"];
const MAX_BYTES = 2 * 1024 * 1024;

export type AppLookValues = { shortName: string; appName: string; color: string };

/** O editor da equipe BeltFlow. O servidor confere tudo de novo e gera os ícones; a prévia é a dos arquivos gravados. */
export function AppLookForm({
  action,
  defaults,
  hasIcon,
}: {
  action: FormAction;
  defaults: AppLookValues;
  hasIcon: boolean;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, FIELDS),
    initialActionState,
  );
  const values = state.status === "error" ? { ...defaults, ...state.values } : defaults;
  const [shortName, setShortName] = useState(values.shortName);
  const [color, setColor] = useState(values.color);
  const [iconError, setIconError] = useState<string | null>(null);
  const err = (key: string) => state.fieldErrors?.[key];
  const iconErrors = [iconError, ...(err("icon") ?? [])].filter((x) => x);
  const used = [...shortName.trim()].length;

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />
      <div className="grid gap-1.5">
        <Field
          name="shortName"
          label="Nome curto"
          value={shortName}
          onChange={(e) => setShortName(e.currentTarget.value)}
          hint="Fica debaixo do ícone. Conta os espaços."
          errors={err("shortName")}
          className="sm:max-w-xs"
        />
        <span
          className={
            used > APP_LOOK_LIMITS.shortName
              ? "text-destructive text-xs font-semibold tabular-nums"
              : "text-muted-foreground text-xs tabular-nums"
          }
        >
          {used} de {APP_LOOK_LIMITS.shortName}
        </span>
      </div>
      <Field
        name="appName"
        label="Nome completo"
        maxLength={APP_LOOK_LIMITS.appName}
        defaultValue={values.appName}
        hint="Aparece na hora de instalar."
        errors={err("appName")}
      />
      <div className="flex items-start gap-3">
        <Field
          name="color"
          label="Cor de fundo do ícone"
          maxLength={7}
          value={color}
          onChange={(e) => setColor(e.currentTarget.value)}
          hint="Trocar a cor refaz os ícones com o mesmo logo."
          errors={err("color")}
          className="min-w-0 flex-1 sm:max-w-xs"
        />
        <input
          type="color"
          aria-label="Escolher a cor"
          value={APP_COLOR.test(color.toLowerCase()) ? color.toLowerCase() : "#1b3a6b"}
          onChange={(e) => setColor(e.currentTarget.value)}
          className="border-border bg-card mt-[1.625rem] h-11 w-14 shrink-0 cursor-pointer rounded-xl border p-1"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="field-icon">{hasIcon ? "Trocar o logo" : "Logo"}</Label>
        <input
          id="field-icon"
          name="icon"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-invalid={iconErrors.length ? true : undefined}
          aria-describedby={
            iconErrors.length ? "field-icon-hint field-icon-error" : "field-icon-hint"
          }
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            const tooLarge = file !== undefined && file.size > MAX_BYTES;
            setIconError(tooLarge ? "O arquivo passa de 2 MB. Escolha um menor." : null);
            if (tooLarge) e.currentTarget.value = "";
          }}
          className="file:bg-muted file:text-foreground min-w-0 text-sm file:mr-3 file:h-11 file:rounded-full file:border-0 file:px-4 file:font-semibold"
        />
        <p id="field-icon-hint" className="text-muted-foreground text-xs">
          PNG, JPG ou WebP até 2 MB. Melhor em PNG com fundo transparente.
          {hasIcon ? " Em branco, fica o de agora." : ""}
        </p>
        {iconErrors.length ? (
          <p id="field-icon-error" className="text-destructive text-xs">
            {iconErrors.join(" ")}
          </p>
        ) : null}
      </div>
      <SubmitButton pendingLabel="Salvando…" className="justify-self-start">
        Salvar e ver a prévia
      </SubmitButton>
    </form>
  );
}
