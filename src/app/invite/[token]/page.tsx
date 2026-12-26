import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthFrame, AuthTitle } from "@/components/auth/auth-frame";
import {
  INVITED_ACCOUNT,
  OtherAccountExit,
  OtherAccountNotice,
} from "@/components/auth/other-account-notice";
import { emailMatchesHint } from "@/components/portal/view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { type AcademyRole, ROLE_LABELS } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/schemas";

import { AcceptInvitationForm } from "./accept-form";

// O token vai no endereço: o Referer leva só o domínio. Não use no-referrer: a política continua
// valendo nas telas abertas depois do aceite (o Next navega no mesmo documento), e com ela o
// navegador manda `Origin: null` no POST do "Sair", que a rota recusa (fromThisSite).
export const metadata: Metadata = { title: "Convite", referrer: "strict-origin" };

/**
 * O convite que não vale mais, e a quem pedir outro. O do dono sai da BeltFlow: é quem mandou o link. O
 * da equipe sai da academia, e não de quem mandou: sair da equipe derruba os convites que a pessoa fez,
 * e ela não pode mais convidar.
 */
function closedMessage(preview: { status: string; role: AcademyRole; academy_name: string }) {
  const owner = preview.role === "owner";
  const invitation = owner
    ? "Este convite"
    : `Este convite para a equipe de ${preview.academy_name}`;
  switch (preview.status) {
    case "revoked":
      return `${invitation} foi cancelado. Se você recebeu um link mais novo, use o mais novo. Se não, peça outro ${owner ? "a quem mandou este" : "à academia"}.`;
    case "expired":
      return `${invitation} venceu. Peça outro ${owner ? "a quem mandou este link" : "à academia"}.`;
    default:
      return "Convite indisponível.";
  }
}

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
    // Quem chega por convite quase sempre ainda não tem conta: criar vem primeiro e em destaque,
    // com os mesmos nomes do convite do portal.
    body = (
      <>
        <CardDescription className="text-base text-pretty">
          Para aceitar o convite, crie a sua conta com o e-mail para o qual ele foi feito. Se já
          tiver conta, entre com esse mesmo e-mail. Em dúvida, pergunte a quem mandou o link.
        </CardDescription>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button asChild variant="action">
            <Link href={`/signup?next=${encodeURIComponent(nextPath)}`}>Criar conta</Link>
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-full text-base font-semibold">
            <Link href={`/login?next=${encodeURIComponent(nextPath)}`}>Já tenho conta</Link>
          </Button>
        </div>
      </>
    );
  } else {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_invitation_preview", { p_token: parsed.data });
    // Falha do banco não é "não encontrado": cai na tela de erro, com "Tentar de novo".
    if (error) throw new Error("Falha ao carregar o convite.");
    const preview = data?.[0];

    if (!preview) {
      body = (
        <CardDescription className="text-base text-pretty">Convite não encontrado.</CardDescription>
      );
    } else if (preview.status === "accepted") {
      body = (
        <div className="grid gap-6">
          <CardDescription className="text-base text-pretty">
            Este convite já foi aceito.
          </CardDescription>
          <Button asChild className="h-12 w-fit rounded-full text-base font-semibold sm:px-6">
            <Link href="/app">
              Entrar no app
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <OtherAccountExit email={user.email} next={nextPath} />
        </div>
      );
    } else if (preview.status !== "pending") {
      body = (
        <div className="grid gap-6">
          <CardDescription className="text-base text-pretty">
            {closedMessage(preview)}
          </CardDescription>
          {/* Quem abriu um link antigo pode já ter entrado pelo novo: a tela não fica sem saída. */}
          <Button
            asChild
            variant="outline"
            className="h-12 w-fit rounded-full text-base font-semibold sm:px-6"
          >
            <Link href="/app">Ir para o painel</Link>
          </Button>
          <OtherAccountExit email={user.email} next={nextPath} />
        </div>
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
          {/* Um e-mail comprido quebra a linha, em vez de sair do cartão. */}
          <CardDescription className="text-base text-pretty wrap-anywhere">
            Você foi convidado para{" "}
            <strong className="text-foreground">{preview.academy_name}</strong> como{" "}
            <strong className="text-foreground">{ROLE_LABELS[preview.role]}</strong>. O convite foi
            feito para {preview.email_hint}; você está conectado como {user.email}.
          </CardDescription>
          <div className="mt-6 grid gap-5">
            {preview.wrong_account ? (
              // O banco sabe que a conta é outra, e recusaria o aceite: a saída vem no lugar dele.
              <OtherAccountNotice
                emailHint={preview.email_hint}
                next={nextPath}
                label={INVITED_ACCOUNT}
              />
            ) : (
              <>
                {emailMatchesHint(user.email, preview.email_hint) ? (
                  <OtherAccountExit next={nextPath} />
                ) : (
                  <OtherAccountNotice emailHint={preview.email_hint} next={nextPath} />
                )}
                <AcceptInvitationForm
                  token={parsed.data}
                  needsName={!user.fullName && emailMatchesHint(user.email, preview.email_hint)}
                />
              </>
            )}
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
