"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { authLinkClass } from "@/components/auth/auth-frame";
import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { updatePasswordAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/** O link do fim diz para onde vai: ao convite que a pessoa veio aceitar, ou ao painel. */
function nextLabel(next: string): string {
  if (next.startsWith("/invite/")) return "Voltar ao convite";
  return next === "/app" ? "Ir para o painel" : "Continuar";
}

export function UpdatePasswordForm({
  next,
  signedUpAgain,
}: {
  next: string;
  /** Veio do botão "Confirmar e-mail", com uma senha já digitada: a tela diz por que pede outra. */
  signedUpAgain: boolean;
}) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(updatePasswordAction),
    initialActionState,
  );

  if (state.status === "success") {
    return (
      <div className="grid gap-4">
        <FormMessage state={state} />
        <Link className={`${authLinkClass} gap-1.5 justify-self-start text-sm`} href={next}>
          {nextLabel(next)}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {signedUpAgain ? (
        <p className="text-base text-pretty">
          E-mail confirmado. Já havia um cadastro com este e-mail, sem confirmar. Por segurança,
          crie agora a senha que você vai usar.
        </p>
      ) : null}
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
