"use client";

import { useActionState, useState } from "react";

import { CopyField } from "@/components/copy-field";
import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { createAcademyAction } from "@/features/platform/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { suggestSlug } from "@/lib/validations/schemas";

type State = ActionState<{ inviteUrl: string; ownerEmail: string }>;

export function CreateAcademyForm() {
  const [state, action] = useActionState<State, FormData>(
    settledAction(createAcademyAction, ["name", "slug", "ownerEmail"]),
    initialActionState,
  );
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const formKey = state.status === "success" ? state.data?.inviteUrl : "form";

  return (
    <div className="grid gap-4">
      <FormMessage state={state} />
      {state.status === "success" && state.data ? (
        <CopyField
          label={`Convite de dono para ${state.data.ownerEmail}`}
          value={state.data.inviteUrl}
        />
      ) : null}
      <form key={formKey} action={action} className="grid gap-4" noValidate>
        <Field
          name="name"
          label="Nome da academia"
          required
          defaultValue={state.status === "error" ? state.values?.name : undefined}
          onChange={(e) => {
            if (!slugTouched) setSlug(suggestSlug(e.currentTarget.value));
          }}
          errors={state.fieldErrors?.name}
        />
        <Field
          name="slug"
          label="Identificador na URL"
          required
          value={slug || (state.status === "error" ? (state.values?.slug ?? "") : "")}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.currentTarget.value);
          }}
          hint="Ex.: academia-sao-jorge. Não pode ser alterado depois."
          errors={state.fieldErrors?.slug}
        />
        <Field
          name="ownerEmail"
          label="E-mail do dono (mestre)"
          type="email"
          inputMode="email"
          required
          defaultValue={state.status === "error" ? state.values?.ownerEmail : undefined}
          errors={state.fieldErrors?.ownerEmail}
        />
        <SubmitButton pendingLabel="Criando…">Criar academia</SubmitButton>
      </form>
    </div>
  );
}
