"use client";

import Link from "next/link";
import { useActionState } from "react";

import { authLinkClass } from "@/components/auth/auth-frame";
import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { signUpAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export function SignUpForm({ next }: { next: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(signUpAction, ["fullName", "email"]),
    initialActionState,
  );

  // A página já traz "Entrar" logo abaixo; quem descobre aqui que já tem conta pode não lembrar a
  // senha.
  if (state.status === "success")
    return (
      <>
        <FormMessage state={state} />
        <Link
          className={`${authLinkClass} justify-self-start text-sm`}
          href={`/forgot-password?next=${encodeURIComponent(next)}`}
        >
          Esqueci minha senha
        </Link>
      </>
    );

  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage state={state} />
      <Field
        name="fullName"
        label="Nome completo"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName}
        errors={state.fieldErrors?.fullName}
      />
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
        autoComplete="new-password"
        required
        hint="Mínimo de 10 caracteres, com letras e números."
        errors={state.fieldErrors?.password}
      />
      <Field
        name="confirmPassword"
        label="Confirmar senha"
        type="password"
        autoComplete="new-password"
        required
        errors={state.fieldErrors?.confirmPassword}
      />
      <SubmitButton variant="action" className="mt-1 h-12 w-full" pendingLabel="Criando conta…">
        Criar conta
      </SubmitButton>
    </form>
  );
}
