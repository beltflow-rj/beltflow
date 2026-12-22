"use client";

import { useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { requestPasswordResetAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function ForgotPasswordForm({ next }: { next: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(requestPasswordResetAction, ["email"]),
    initialActionState,
  );

  if (state.status === "success") return <FormMessage state={state} />;

  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage state={state} />
      <Field
        name="email"
        label="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.values?.email}
        errors={state.fieldErrors?.email}
      />
      <SubmitButton variant="action" className="mt-1 h-12 w-full" pendingLabel="Enviando…">
        Enviar link
      </SubmitButton>
    </form>
  );
}
