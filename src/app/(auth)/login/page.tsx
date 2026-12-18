import type { Metadata } from "next";
import Link from "next/link";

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
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl">Entrar</h1>
        </CardTitle>
        <CardDescription>Acesse o painel da sua academia.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <LoginForm next={next} initialError={errorKey ? ERRORS[errorKey] : undefined} />
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <Link className="text-primary underline-offset-4 hover:underline" href="/forgot-password">
            Esqueci minha senha
          </Link>
          <Link
            className="text-primary underline-offset-4 hover:underline"
            href={`/signup?next=${encodeURIComponent(next)}`}
          >
            Criar conta
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
