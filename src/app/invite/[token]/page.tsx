import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthFrame, AuthTitle } from "@/components/auth/auth-frame";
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
    body = (
      <CardDescription className="text-base text-pretty">Link de convite inválido.</CardDescription>
    );
  } else if (!user) {
    body = (
      <>
        <CardDescription className="text-base text-pretty">
          Para aceitar o convite, entre ou crie uma conta usando o e-mail que recebeu o convite.
        </CardDescription>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button asChild variant="action">
            <Link href={`/login?next=${encodeURIComponent(nextPath)}`}>Entrar</Link>
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-full text-base font-semibold">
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
      body = (
        <CardDescription className="text-base text-pretty">Convite não encontrado.</CardDescription>
      );
    } else if (preview.status !== "pending") {
      body = (
        <CardDescription className="text-base text-pretty">
          {STATUS_MESSAGES[preview.status] ?? "Convite indisponível."}
        </CardDescription>
      );
    } else {
      body = (
        <>
          {/* A academia do convite, como o cartão da academia na barra lateral do app. */}
          <div className="bg-muted/60 mb-4 flex min-w-0 items-center gap-3 rounded-2xl p-4">
            <InitialsAvatar
              name={preview.academy_name}
              tone="brand"
              className="size-12 text-base"
            />
            <div className="grid min-w-0">
              <p className="text-base font-bold break-words">{preview.academy_name}</p>
              <p className="text-muted-foreground text-sm">{ROLE_LABELS[preview.role]}</p>
            </div>
          </div>
          <CardDescription className="text-base text-pretty">
            Você foi convidado para{" "}
            <strong className="text-foreground">{preview.academy_name}</strong> como{" "}
            <strong className="text-foreground">{ROLE_LABELS[preview.role]}</strong>. O convite foi
            enviado para {preview.email_hint}; você está conectado como {user.email}.
          </CardDescription>
          <div className="mt-6">
            <AcceptInvitationForm token={parsed.data} />
          </div>
        </>
      );
    }
  }

  return (
    <AuthFrame>
      <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <CardTitle>
            <AuthTitle>Convite</AuthTitle>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-base">{body}</CardContent>
      </Card>
    </AuthFrame>
  );
}
