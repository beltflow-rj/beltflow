import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthFrame, AuthTitle } from "@/components/auth/auth-frame";
import { PortalTermsPanel } from "@/components/portal/terms-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/schemas";

import { AcceptPortalInvitationForm } from "./accept-form";

// Aceite do convite do portal (plano, 3.1): fora do prefixo protegido /portal, ao lado do convite
// da equipe, sem enviar o link para outros sites (no-referrer). O anônimo entra ou cria a conta e
// volta pelo `next`. O banco confere tudo de novo no aceite: e-mail confirmado igual ao do convite,
// uso único, validade, idade.

export const metadata: Metadata = { title: "Convite para o portal", referrer: "no-referrer" };

const STATUS_MESSAGES: Record<string, string> = {
  accepted: "Este convite já foi aceito. Entre no portal pela sua conta.",
  revoked: "Este convite foi cancelado pela academia. Se ainda precisar de acesso, peça um novo.",
  expired: "Este convite venceu. Peça um novo à academia.",
};

/** Para quem o convite foi feito: o próprio aluno, ou o responsável. */
const KIND_LABELS: Record<string, string> = {
  student: "Aluno",
  guardian: "Responsável",
};

const KIND_TEXT: Record<string, string> = {
  student: "acompanhar os seus treinos",
  guardian: "acompanhar os treinos do seu filho ou da sua filha",
};

export default async function PortalInvitePage({ params }: PageProps<"/invite/portal/[token]">) {
  const { token } = await params;
  const parsed = invitationTokenSchema.safeParse(token);
  const user = await getCurrentUser();
  const nextPath = `/invite/portal/${token}`;

  let body: ReactNode;

  if (!parsed.success) {
    body = (
      <CardDescription className="text-base text-pretty">Link de convite inválido.</CardDescription>
    );
  } else if (!user) {
    body = (
      <>
        <CardDescription className="text-base text-pretty">
          Para aceitar, entre ou crie uma conta com o mesmo e-mail que a academia tem no cadastro.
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
    const { data } = await supabase.rpc("get_portal_invitation_preview", { p_token: parsed.data });
    const preview = Array.isArray(data) ? data[0] : data;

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
        <div className="grid gap-5">
          <div className="bg-muted/60 flex min-w-0 items-center gap-3 rounded-2xl p-4">
            <InitialsAvatar
              name={preview.academy_name}
              tone="brand"
              className="size-12 text-base"
            />
            <div className="grid min-w-0">
              <p className="text-base font-bold break-words">{preview.academy_name}</p>
              <p className="text-muted-foreground text-sm">
                Portal do {KIND_LABELS[preview.kind]?.toLocaleLowerCase("pt-BR") ?? "aluno"}
              </p>
            </div>
          </div>
          <CardDescription className="text-base text-pretty">
            A <strong className="text-foreground">{preview.academy_name}</strong> convidou você para{" "}
            {KIND_TEXT[preview.kind] ?? "acompanhar os treinos"} na BeltFlow. O convite foi enviado
            para {preview.email_hint}; você está conectado como {user.email}.
          </CardDescription>
          <PortalTermsPanel />
          <AcceptPortalInvitationForm token={parsed.data} />
        </div>
      );
    }
  }

  return (
    <AuthFrame>
      <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <CardTitle>
            <AuthTitle>Convite para o portal</AuthTitle>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-base">{body}</CardContent>
      </Card>
    </AuthFrame>
  );
}
