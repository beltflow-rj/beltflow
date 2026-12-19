import type { Metadata } from "next";
import Link from "next/link";

import { authLinkClass, AuthTitle } from "@/components/auth/auth-frame";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@/lib/validations/schemas";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

const ERRORS: Record<string, string> = {
  link: "O link é inválido ou expirou. Solicite um novo.",
};

/**
 * A frase do login. Quem vem do convite do portal (aluno ou responsável) não tem "painel": a frase
 * diz qual e-mail usar. Quem volta ao portal vê uma frase neutra.
 */
function loginDescription(next: string): string {
  if (next.startsWith("/invite/portal/"))
    return "Entre com o e-mail que a academia tem no seu cadastro para aceitar o convite.";
  if (next === "/portal" || next.startsWith("/portal/") || next.startsWith("/portal?"))
    return "Entre para ver o portal da sua academia.";
  return "Acesse o painel da sua academia.";
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const errorKey = typeof params.error === "string" ? params.error : undefined;

  return (
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Entrar</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base text-pretty">
          {loginDescription(next)}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <LoginForm next={next} initialError={errorKey ? ERRORS[errorKey] : undefined} />
        <div className="flex flex-wrap justify-between gap-x-4 text-sm">
          <Link className={authLinkClass} href="/forgot-password">
            Esqueci minha senha
          </Link>
          <Link className={authLinkClass} href={`/signup?next=${encodeURIComponent(next)}`}>
            Criar conta
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
