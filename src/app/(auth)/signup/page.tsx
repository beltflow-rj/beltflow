import type { Metadata } from "next";
import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@/lib/validations/schemas";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl">Criar conta</h1>
        </CardTitle>
        <CardDescription>
          Durante o piloto, o acesso a uma academia acontece por convite. Use o mesmo e-mail que
          recebeu o convite.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SignUpForm next={next} />
        <p className="text-sm">
          Já tem conta?{" "}
          <Link
            className="text-primary underline-offset-4 hover:underline"
            href={`/login?next=${encodeURIComponent(next)}`}
          >
            Entrar
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
