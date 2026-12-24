"use client";

import { useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { acceptInvitationAction } from "@/features/invitations/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function AcceptInvitationForm({
  token,
  needsName,
}: {
  token: string;
  /** A conta ainda não tem nome: o aceite pede. */
  needsName: boolean;
}) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(acceptInvitationAction.bind(null, token), ["fullName"]),
    initialActionState,
  );
  return (
    <form action={action} className="grid gap-3">
      <FormMessage state={state} />
      {needsName || state.fieldErrors?.fullName ? (
        <Field
          name="fullName"
          label="Seu nome"
          autoComplete="name"
          required
          minLength={2}
          maxLength={120}
          hint="É assim que a equipe vai ver você."
          defaultValue={state.values?.fullName}
          errors={state.fieldErrors?.fullName}
        />
      ) : null}
      <SubmitButton variant="action" className="h-12 w-full" pendingLabel="Aceitando…">
        Aceitar convite
      </SubmitButton>
    </form>
  );
}
