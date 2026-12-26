"use client";

import Link from "next/link";
import { type ReactNode, useActionState, useEffect, useRef, useState } from "react";

import { authLinkClass, AuthTitle } from "@/components/auth/auth-frame";
import { Field, FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signUpAction } from "@/features/auth/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type Props = { next: string; description: string };

/** Criar conta e, depois de enviado, "Agora, abra o seu e-mail". `round`: corrigir o e-mail começa de novo. */
export function SignUpCard(props: Props) {
  const [round, setRound] = useState(0);
  return <SignUpRound key={round} {...props} onRestart={() => setRound(round + 1)} />;
}

function SignUpRound({ next, description, onRestart }: Props & { onRestart: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(
    settledAction(signUpAction, ["fullName", "email"]),
    initialActionState,
  );
  const sent = state.status === "success";
  const signIn = (
    <Link className={authLinkClass} href={`/login?next=${encodeURIComponent(next)}`}>
      Entrar
    </Link>
  );

  return sent ? (
    <CheckEmail state={state} onRestart={onRestart}>
      {signIn}
      {/* Quem descobre aqui que já tem conta pode não lembrar a senha. */}
      <Link className={authLinkClass} href={`/forgot-password?next=${encodeURIComponent(next)}`}>
        Esqueci minha senha
      </Link>
    </CheckEmail>
  ) : (
    <>
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Criar conta</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base text-pretty">{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SignUpForm next={next} state={state} action={action} />
        <p className="text-sm">Já tem conta? {signIn}</p>
      </CardContent>
    </>
  );
}

/**
 * O cadastro foi enviado. É a mesma tela para quem já tinha conta e para quem não tinha: nenhuma frase diz qual dos
 * dois é o caso (signUpAction).
 */
function CheckEmail({
  state,
  onRestart,
  children,
}: {
  state: ActionState;
  onRestart: () => void;
  /** As saídas de quem já tem conta. */
  children: ReactNode;
}) {
  // O formulário saiu da tela com o botão que tinha o foco.
  const titleRef = useRef<HTMLDivElement>(null);
  useEffect(() => focusReply(titleRef.current), []);
  return (
    <>
      <CardHeader>
        <CardTitle ref={titleRef} tabIndex={-1} className="outline-none">
          <AuthTitle>Agora, abra o seu e-mail</AuthTitle>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FormMessage state={state} />
        <div className="grid gap-2 text-sm">
          <h2 className="text-base font-bold">Não chegou?</h2>
          <ul className="grid list-disc gap-1.5 pl-5 text-pretty">
            <li>Veja também no spam e confira se o endereço está certo.</li>
            <li>
              Para quem já tem conta, esse <span className="whitespace-nowrap">e-mail</span> não
              vai: use Entrar ou Esqueci minha senha.
            </li>
            <li>Passou de 1 hora? Esqueci minha senha manda outro link.</li>
          </ul>
          <div className="flex flex-wrap gap-x-5">
            {children}
            <button type="button" className={authLinkClass} onClick={onRestart}>
              Corrigir o e-mail
            </button>
          </div>
        </div>
      </CardContent>
    </>
  );
}

function SignUpForm({
  next,
  state,
  action,
}: {
  next: string;
  state: ActionState;
  action: (formData: FormData) => void;
}) {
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
