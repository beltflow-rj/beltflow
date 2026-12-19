"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { authLinkClass } from "@/components/auth/auth-frame";
import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { updatePasswordAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function UpdatePasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(updatePasswordAction),
    initialActionState,
  );

  if (state.status === "success") {
    return (
      <div className="grid gap-4">
        <FormMessage state={state} />
        <Link className={`${authLinkClass} gap-1.5 justify-self-start text-sm`} href="/app">
          Ir para o painel
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <Field
        name="password"
        label="Nova senha"
        type="password"
        autoComplete="new-password"
        required
        errors={state.fieldErrors?.password}
      />
      <Field
        name="confirmPassword"
        label="Confirmar nova senha"
        type="password"
        autoComplete="new-password"
        required
        errors={state.fieldErrors?.confirmPassword}
      />
      <SubmitButton variant="action" className="mt-1 h-12 w-full" pendingLabel="Salvando…">
        Salvar nova senha
      </SubmitButton>
    </form>
  );
}
