import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SIGN_OUT_PATH } from "@/components/app/app-shell";
import { SignOutForm } from "@/components/app/sign-out-form";
import { AuthTitle } from "@/components/auth/auth-frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { emailLinkNext } from "@/lib/auth/email-link";
import { getCurrentUser } from "@/lib/auth/session";

// O link de confirmar o e-mail não vale mais, e há uma conta aberta neste aparelho, que pode ser a de outra pessoa da
// casa. A tela diz em que conta a pessoa está, e ela escolhe. De quem é o link, ninguém sabe daqui, e a tela não diz.

export const metadata: Metadata = { title: "Link do e-mail" };

export default async function UsedLinkPage({ searchParams }: PageProps<"/email-link/used">) {
  const next = emailLinkNext((await searchParams).next, "email");
  const user = await getCurrentUser();
  if (!user) redirect(`/login?error=link&next=${encodeURIComponent(next)}`);

  return (
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Este link já foi usado ou venceu</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base text-pretty wrap-anywhere">
          Você está na conta <strong className="text-foreground">{user.email}</strong>. Se ela não é
          a sua, toque em Sair e entre com a sua.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Button asChild variant="action" className="w-full">
          <Link href={next} prefetch={false}>
            Continuar
          </Link>
        </Button>
        <SignOutForm
          action={SIGN_OUT_PATH}
          next={next}
          label="Sair"
          className="[&_button]:justify-center [&_button]:rounded-full"
        />
      </CardContent>
    </Card>
  );
}
