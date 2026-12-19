"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requestPasswordResetAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(requestPasswordResetAction, ["email"]),
    initialActionState,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl">Redefinir senha</h1>
        </CardTitle>
        <CardDescription>Enviaremos um link para o seu e-mail.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FormMessage state={state} />
        {state.status !== "success" ? (
          <form action={action} className="grid gap-4" noValidate>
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
            <SubmitButton pendingLabel="Enviando…">Enviar link</SubmitButton>
          </form>
        ) : null}
        <Link className="text-primary text-sm underline-offset-4 hover:underline" href="/login">
          Voltar para entrar
        </Link>
      </CardContent>
    </Card>
  );
}
