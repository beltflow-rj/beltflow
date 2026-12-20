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
        <CardDescription className="text-base">Acesse o painel da sua academia.</CardDescription>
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
