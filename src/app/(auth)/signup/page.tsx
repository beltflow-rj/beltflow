import type { Metadata } from "next";
import Link from "next/link";

import { authLinkClass, AuthTitle } from "@/components/auth/auth-frame";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@/lib/validations/schemas";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Criar conta" };

/** Quem vem de um convite não sabe o que é o piloto: a frase só diz qual e-mail usar, como a de Entrar. */
function signUpDescription(next: string): string {
  if (next.startsWith("/invite/portal/"))
    return "Crie a conta com o e-mail que a academia tem no seu cadastro para aceitar o convite.";
  if (next.startsWith("/invite/"))
    return "Crie a conta com o e-mail para o qual o convite foi feito.";
  return "Durante o piloto, o acesso a uma academia acontece por convite. Use o e-mail para o qual o convite foi feito.";
}

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  return (
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Criar conta</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base text-pretty">
          {signUpDescription(next)}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SignUpForm next={next} />
        <p className="text-sm">
          Já tem conta?{" "}
          <Link className={authLinkClass} href={`/login?next=${encodeURIComponent(next)}`}>
            Entrar
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
