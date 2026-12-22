import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { authLinkClass, AuthTitle } from "@/components/auth/auth-frame";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { afterUpdatePassword } from "@/lib/auth/update-password-path";

import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Redefinir senha" };

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const params = await searchParams;
  // De onde a pessoa veio (o convite): o link do e-mail e a volta ao login levam junto.
  const next = afterUpdatePassword(params.next);

  return (
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Redefinir senha</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base">
          Digite o e-mail da sua conta para pedir um link de senha nova.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ForgotPasswordForm next={next} />
        <Link
          className={`${authLinkClass} gap-1.5 justify-self-start text-sm`}
          href={`/login?next=${encodeURIComponent(next)}`}
        >
          <ArrowLeft className="size-4" aria-hidden />
          Voltar para entrar
        </Link>
      </CardContent>
    </Card>
  );
}
