"use client";

import { useActionState } from "react";

import { Field, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { SelectField } from "@/components/forms/select-field";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { formatPhoneBR } from "@/lib/students/domain";
import { states, timezones } from "@/lib/validations/students";

import { TIMEZONE_LABELS } from "./timezones";

type SettingsValues = {
  name: string;
  timezone: string;
  phone: string;
  city: string;
  state: string;
};

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  defaults: SettingsValues;
};

export function SettingsForm({ action, defaults }: Props) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(action, ["name", "timezone", "phone", "city", "state"]),
    initialActionState,
  );

  // A ação devolve os valores enviados no sucesso e no erro, e o React limpa o
  // formulário depois de cada envio: os campos voltam com esses valores.
  const value = (key: keyof SettingsValues): string => {
    const sent = state.values?.[key];
    if (sent === undefined) return defaults[key];
    // Telefone salvo aparece formatado, como na próxima visita à página.
    return key === "phone" && state.status === "success" ? formatPhoneBR(sent) : sent;
  };
  const timezone = value("timezone");
  const uf = value("state");

  return (
    <form action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />

      <FormFields locked={pending} legend="Dados da academia" className="gap-5">
        <Field
          name="name"
          label="Nome da academia"
          autoComplete="off"
          required
          defaultValue={value("name")}
          errors={state.fieldErrors?.name}
        />

        {/* O React só aplica o defaultValue de um <select> quando ele monta. A chave
            remonta o campo quando o valor muda; sem ela, a limpeza automática depois
            do envio voltaria à opção da primeira visita. */}
        <SelectField
          key={`timezone-${timezone}`}
          name="timezone"
          label="Fuso horário"
          hint="Define o dia de hoje da academia: idade dos alunos, datas de cadastro e horários do histórico."
          defaultValue={timezone}
          errors={state.fieldErrors?.timezone}
        >
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {TIMEZONE_LABELS[tz]}
            </option>
          ))}
        </SelectField>

        <PhoneField
          name="phone"
          label="Telefone (opcional)"
          defaultValue={value("phone")}
          errors={state.fieldErrors?.phone}
        />

        <div className="grid gap-5 sm:grid-cols-3">
          <Field
            name="city"
            label="Cidade (opcional)"
            autoComplete="off"
            className="sm:col-span-2"
            defaultValue={value("city")}
            errors={state.fieldErrors?.city}
          />
          <SelectField
            key={`state-${uf}`}
            name="state"
            label="UF"
            defaultValue={uf}
            errors={state.fieldErrors?.state}
          >
            <option value="">Não informada</option>
            {states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
        </div>
      </FormFields>

      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel="Salvando…" sending={pending}>
          Salvar configurações
        </SubmitButton>
      </div>
    </form>
  );
}
