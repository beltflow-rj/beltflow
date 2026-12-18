import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/schemas";

import { AcceptInvitationForm } from "./accept-form";

export const metadata: Metadata = { title: "Convite", referrer: "no-referrer" };

const STATUS_MESSAGES: Record<string, string> = {
  accepted: "Este convite já foi aceito.",
  revoked: "Este convite foi revogado.",
  expired: "Este convite expirou. Peça um novo ao responsável pela academia.",
};

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const parsed = invitationTokenSchema.safeParse(token);
  const user = await getCurrentUser();
  const nextPath = `/invite/${token}`;

  let body: ReactNode;

  if (!parsed.success) {
    body = <CardDescription>Link de convite inválido.</CardDescription>;
  } else if (!user) {
    body = (
      <>
        <CardDescription>
          Para aceitar o convite, entre ou crie uma conta usando o e-mail que recebeu o convite.
        </CardDescription>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild className="h-11">
            <Link href={`/login?next=${encodeURIComponent(nextPath)}`}>Entrar</Link>
          </Button>
          <Button asChild variant="outline" className="h-11">
            <Link href={`/signup?next=${encodeURIComponent(nextPath)}`}>Criar conta</Link>
          </Button>
        </div>
      </>
    );
  } else {
    const supabase = await createClient();
    const { data } = await supabase.rpc("get_invitation_preview", { p_token: parsed.data });
    const preview = data?.[0];

    if (!preview) {
      body = <CardDescription>Convite não encontrado.</CardDescription>;
    } else if (preview.status !== "pending") {
      body = (
        <CardDescription>
          {STATUS_MESSAGES[preview.status] ?? "Convite indisponível."}
        </CardDescription>
      );
    } else {
      body = (
        <>
          <CardDescription>
            Você foi convidado para{" "}
            <strong className="text-foreground">{preview.academy_name}</strong> como{" "}
            <strong className="text-foreground">{ROLE_LABELS[preview.role]}</strong>. O convite foi
            enviado para {preview.email_hint}; você está conectado como {user.email}.
          </CardDescription>
          <div className="mt-4">
            <AcceptInvitationForm token={parsed.data} />
          </div>
        </>
      );
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <Logo className="mb-8" height={36} />
      <main id="conteudo" className="w-full max-w-md">
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-2xl">Convite</h1>
            </CardTitle>
          </CardHeader>
          <CardContent>{body}</CardContent>
        </Card>
      </main>
    </div>
  );
}
