"use client";

import { useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { updateProfileAction } from "@/features/account/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function ProfileForm({ fullName }: { fullName: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(updateProfileAction, ["fullName"]),
    initialActionState,
  );
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <Field
        name="fullName"
        label="Nome completo"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName ?? fullName}
        errors={state.fieldErrors?.fullName}
      />
      <SubmitButton pendingLabel="Salvando…">Salvar</SubmitButton>
    </form>
  );
}
