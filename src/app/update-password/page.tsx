import type { Metadata } from "next";

import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";

import { UpdatePasswordForm } from "./update-password-form";

export const metadata: Metadata = { title: "Nova senha" };

export default async function UpdatePasswordPage() {
  await requireUser("/update-password");
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <Logo href="/app" className="mb-8" height={36} />
      <main id="conteudo" className="w-full max-w-md">
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-2xl">Definir nova senha</h1>
            </CardTitle>
            <CardDescription>Mínimo de 10 caracteres, com letras e números.</CardDescription>
          </CardHeader>
          <CardContent>
            <UpdatePasswordForm />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
