"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { authLinkClass, AuthTitle } from "@/components/auth/auth-frame";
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
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Redefinir senha</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base">
          Enviaremos um link para o seu e-mail.
        </CardDescription>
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
            <SubmitButton variant="action" className="mt-1 h-12 w-full" pendingLabel="Enviando…">
              Enviar link
            </SubmitButton>
          </form>
        ) : null}
        <Link className={`${authLinkClass} gap-1.5 justify-self-start text-sm`} href="/login">
          <ArrowLeft className="size-4" aria-hidden />
          Voltar para entrar
        </Link>
      </CardContent>
    </Card>
  );
}
