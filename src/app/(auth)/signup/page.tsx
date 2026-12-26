import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { safeNextPath } from "@/lib/validations/schemas";

import { SignUpCard } from "./signup-form";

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
      <SignUpCard next={next} description={signUpDescription(next)} />
    </Card>
  );
}
