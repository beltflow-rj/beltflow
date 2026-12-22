import type { Metadata } from "next";

import { AuthFrame, AuthTitle } from "@/components/auth/auth-frame";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { afterUpdatePassword, updatePasswordPath } from "@/lib/auth/update-password-path";

import { UpdatePasswordForm } from "./update-password-form";

export const metadata: Metadata = { title: "Nova senha" };

export default async function UpdatePasswordPage({ searchParams }: PageProps<"/update-password">) {
  const params = await searchParams;
  const next = afterUpdatePassword(params.next);
  await requireUser(updatePasswordPath(next));

  return (
    <AuthFrame logoHref="/app">
      <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader className="gap-2">
          <CardTitle>
            <AuthTitle>Definir nova senha</AuthTitle>
          </CardTitle>
          <CardDescription className="text-base">
            Mínimo de 10 caracteres, com letras e números.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UpdatePasswordForm next={next} signedUpAgain={params.from === "signup"} />
        </CardContent>
      </Card>
    </AuthFrame>
  );
}
