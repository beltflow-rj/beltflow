"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { type ActionState, formKey, initialActionState, settledAction } from "@/lib/forms";

import { ChoicePills } from "./choice-pills";
import type { ClassOption, FormAction } from "./types";
import {
  LEAD_NOTE_MAX,
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  NO_HEALTH_DATA_HINT,
  PERIOD_LABELS,
  PREFERRED_PERIODS,
  WALK_IN_DATA_NOTICE,
} from "./view";

const FIELDS = [
  "fullName",
  "phone",
  "email",
  "forWhom",
  "participantFirstName",
  "participantAge",
  "classId",
  "preferredPeriod",
  "source",
  "note",
] as const;

/** A recepção cadastra à mão: o site entra só pelo formulário público. */
const MANUAL_SOURCES = LEAD_SOURCES.filter((s) => s !== "site");

/**
 * "Novo interessado" (recepção): quem é, como falar com a pessoa, para quem é a aula e de onde veio.
 * Pelo menos um contato (telefone ou e-mail). Para filho ou filha, só o primeiro nome e a idade
 * da criança (como no site). O aviso de uso dos dados fica à vista e precisa ser confirmado.
 */
export function NewLeadForm({
  action,
  classes,
  cancelHref,
}: {
  action: FormAction;
  classes: ClassOption[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, [...FIELDS]),
    initialActionState,
  );
  const values = state.status === "error" ? state.values : undefined;
  const [forWhom, setForWhom] = useState<"self" | "child">(
    values?.forWhom === "child" ? "child" : "self",
  );
  const err = (k: string) => state.fieldErrors?.[k];

  return (
    // Depois de um erro, o formulário remonta com o que a pessoa escolheu (os seletores não voltam
    // sozinhos para o valor devolvido).
    <form key={formKey(state)} action={formAction} noValidate className="grid gap-5">
      <FormMessage state={state} />

      <Field
        name="fullName"
        label="Nome de quem procurou a academia"
        autoComplete="off"
        required
        maxLength={120}
        defaultValue={values?.fullName}
        errors={err("fullName")}
      />

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <PhoneField
          name="phone"
          label="Telefone (WhatsApp)"
          defaultValue={values?.phone}
          errors={err("phone")}
        />
        <Field
          name="email"
          label="E-mail"
          type="email"
          inputMode="email"
          autoComplete="off"
          defaultValue={values?.email}
          errors={err("email")}
        />
      </div>
      <p className="text-muted-foreground -mt-3 text-xs">
        Informe pelo menos o telefone ou o e-mail.
      </p>

      {/* O primeiro nome da criança só aparece quando a aula é para filho ou filha. */}
      <div
        onChange={(e) => {
          const t = e.target as HTMLInputElement;
          if (t.name === "forWhom") setForWhom(t.value === "child" ? "child" : "self");
        }}
      >
        <ChoicePills
          name="forWhom"
          legend="A aula é para"
          options={[
            { value: "self", label: "A própria pessoa" },
            { value: "child", label: "Filho ou filha" },
          ]}
          defaultValue={forWhom}
          errors={err("forWhom")}
        />
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-2">
        {forWhom === "child" ? (
          <Field
            name="participantFirstName"
            label="Primeiro nome da criança"
            autoComplete="off"
            required
            maxLength={40}
            hint="Só o primeiro nome, uma palavra. O cadastro completo vem se ela virar aluna."
            defaultValue={values?.participantFirstName}
            errors={err("participantFirstName")}
          />
        ) : null}
        <Field
          name="participantAge"
          label={forWhom === "child" ? "Idade da criança" : "Idade (opcional)"}
          type="number"
          inputMode="numeric"
          min={3}
          max={forWhom === "child" ? 17 : 99}
          required={forWhom === "child"}
          hint={
            forWhom === "child"
              ? "De 3 a 17 anos."
              : "Menor de 18: marque que a aula é para filho ou filha e cadastre o responsável."
          }
          defaultValue={values?.participantAge}
          errors={err("participantAge")}
        />
      </div>

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <SelectField
          name="classId"
          label="Turma de interesse (opcional)"
          defaultValue={values?.classId ?? ""}
          errors={err("classId")}
        >
          <option value="">Ainda não sabe</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="preferredPeriod"
          label="Período preferido (opcional)"
          defaultValue={values?.preferredPeriod ?? ""}
          errors={err("preferredPeriod")}
        >
          <option value="">Qualquer um</option>
          {PREFERRED_PERIODS.map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABELS[p]}
            </option>
          ))}
        </SelectField>
      </div>

      <SelectField
        name="source"
        label="Como chegou"
        defaultValue={values?.source ?? "walk_in"}
        errors={err("source")}
        className="sm:max-w-xs"
      >
        {MANUAL_SOURCES.map((s) => (
          <option key={s} value={s}>
            {LEAD_SOURCE_LABELS[s]}
          </option>
        ))}
      </SelectField>

      <TextareaField
        name="note"
        label="Observação (opcional)"
        hint={`Até ${LEAD_NOTE_MAX} caracteres. ${NO_HEALTH_DATA_HINT}`}
        maxLength={LEAD_NOTE_MAX}
        rows={2}
        defaultValue={values?.note ?? ""}
        errors={err("note")}
      />

      <div className="bg-info-soft/60 grid gap-2 rounded-2xl p-4 text-sm">
        <p className="flex items-start gap-2">
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{WALK_IN_DATA_NOTICE}</span>
        </p>
        <CheckboxField
          name="dataNotice"
          label="Avisei a pessoa sobre o uso dos dados."
          required
          errors={err("dataNotice")}
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <SubmitButton variant="action" pendingLabel="Cadastrando…">
          Cadastrar interessado
        </SubmitButton>
        <Button asChild variant="ghost" className="h-12 rounded-full px-5">
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
