"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import {
  BRAZIL_UFS,
  CHAMPIONSHIP_CITY_MAX,
  CHAMPIONSHIP_NAME_MAX,
  CHAMPIONSHIP_NOTES_MAX,
  CHAMPIONSHIP_STATUS_LABELS,
  CHAMPIONSHIP_STATUSES,
  OFFICIAL_URL_MAX,
  ORGANIZER_LABELS,
  ORGANIZERS,
} from "@/lib/championships/domain";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { type ChampionshipFormDefaults, type FormAction, formKey } from "./types";

const FIELDS = [
  "name",
  "organizer",
  "organizerState",
  "city",
  "state",
  "startsOn",
  "endsOn",
  "registrationDeadline",
  "officialUrl",
  "status",
  "notes",
] as const;

/**
 * O evento (da academia ou do catálogo BeltFlow): nome, organizador (a UF da federação só na
 * federação estadual), cidade e UF, datas, prazo de inscrição, link oficial (só `https://`),
 * situação e observação. A data da conferência é a do envio (o banco grava). Serve à academia
 * (evento local) e à plataforma (catálogo BeltFlow): muda só a ação.
 */
export function ChampionshipForm({
  action,
  defaults,
  submitLabel,
  pendingLabel = "Salvando…",
  cancelHref,
  primary = true,
  ownEvent = false,
}: {
  action: FormAction;
  defaults: ChampionshipFormDefaults;
  submitLabel: string;
  pendingLabel?: string;
  cancelHref: string;
  /** Envio principal da tela (laranja). */
  primary?: boolean;
  /** Evento da própria academia: pode não ter site, e a dica do link diz o que colar. */
  ownEvent?: boolean;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, [...FIELDS]),
    initialActionState,
  );
  const values = state.status === "error" ? state.values : undefined;
  const v = (k: (typeof FIELDS)[number]) => values?.[k] ?? defaults[k] ?? "";
  const err = (k: string) => state.fieldErrors?.[k];
  const [organizer, setOrganizer] = useState(v("organizer"));

  return (
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />

      <Field
        name="name"
        label="Nome do evento"
        autoComplete="off"
        required
        maxLength={CHAMPIONSHIP_NAME_MAX}
        defaultValue={v("name")}
        errors={err("name")}
      />

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <SelectField
          name="organizer"
          label="Organizador"
          required
          defaultValue={v("organizer")}
          onChange={(e) => setOrganizer(e.target.value)}
          errors={err("organizer")}
        >
          <option value="" disabled>
            Escolha
          </option>
          {ORGANIZERS.map((o) => (
            <option key={o} value={o}>
              {ORGANIZER_LABELS[o]}
            </option>
          ))}
        </SelectField>
        {organizer === "state_federation" ? (
          <SelectField
            name="organizerState"
            label="UF da federação"
            required
            defaultValue={v("organizerState")}
            errors={err("organizerState")}
          >
            <option value="" disabled>
              Escolha
            </option>
            {BRAZIL_UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </SelectField>
        ) : null}
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field
          name="city"
          label="Cidade"
          autoComplete="off"
          required
          maxLength={CHAMPIONSHIP_CITY_MAX}
          defaultValue={v("city")}
          errors={err("city")}
        />
        <SelectField
          name="state"
          label="UF"
          required
          defaultValue={v("state")}
          errors={err("state")}
        >
          <option value="" disabled>
            Escolha
          </option>
          {BRAZIL_UFS.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-3">
        <Field
          name="startsOn"
          label="Início"
          type="date"
          required
          defaultValue={v("startsOn")}
          errors={err("startsOn")}
        />
        <Field
          name="endsOn"
          label="Fim (opcional)"
          type="date"
          hint="Evento de um dia: deixe em branco."
          defaultValue={v("endsOn")}
          errors={err("endsOn")}
        />
        <Field
          name="registrationDeadline"
          label="Inscrições até (opcional)"
          type="date"
          defaultValue={v("registrationDeadline")}
          errors={err("registrationDeadline")}
        />
      </div>

      <Field
        name="officialUrl"
        label="Link do site oficial"
        type="url"
        inputMode="url"
        autoComplete="off"
        required
        maxLength={OFFICIAL_URL_MAX}
        hint={
          ownEvent
            ? "Começa com https://. Sem site? Cole o endereço do Instagram da academia ou do evento."
            : "Começa com https://. O app só mostra o link: quem abre é a pessoa, numa aba nova."
        }
        defaultValue={v("officialUrl")}
        errors={err("officialUrl")}
      />

      <SelectField
        name="status"
        label="Situação"
        required
        defaultValue={v("status")}
        errors={err("status")}
        className="sm:max-w-xs"
      >
        {CHAMPIONSHIP_STATUSES.map((s) => (
          <option key={s} value={s}>
            {CHAMPIONSHIP_STATUS_LABELS[s]}
          </option>
        ))}
      </SelectField>

      <TextareaField
        name="notes"
        label="Observação (opcional)"
        hint={`Até ${CHAMPIONSHIP_NOTES_MAX} caracteres. Ao salvar, a data de hoje vira a data da conferência.`}
        maxLength={CHAMPIONSHIP_NOTES_MAX}
        rows={2}
        defaultValue={v("notes")}
        errors={err("notes")}
      />

      <div className="flex flex-wrap gap-3">
        <SubmitButton variant={primary ? "action" : undefined} pendingLabel={pendingLabel}>
          {submitLabel}
        </SubmitButton>
        <Button asChild variant="ghost" className="h-12 rounded-full px-5">
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
