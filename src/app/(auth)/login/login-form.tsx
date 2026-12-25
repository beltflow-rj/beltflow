"use client";

import { useActionState, useState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { signInAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function LoginForm({ next, initialError }: { next: string; initialError?: string }) {
  // O aviso com que a tela abre não é resposta a envio nenhum: não leva o foco.
  const [opened] = useState<ActionState>(
    initialError ? { status: "error", message: initialError } : initialActionState,
  );
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(signInAction, ["email"], { saves: false }),
    opened,
  );

  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage state={state} focus={state !== opened} />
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
      <Field
        name="password"
        label="Senha"
        type="password"
        autoComplete="current-password"
        required
        errors={state.fieldErrors?.password}
      />
      <SubmitButton variant="action" className="mt-1 h-12 w-full" pendingLabel="Entrando…">
        Entrar
      </SubmitButton>
    </form>
  );
}
