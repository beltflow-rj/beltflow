import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { InitialsAvatar, SIGN_OUT_PATH } from "@/components/app/app-shell";
import { SignOutForm } from "@/components/app/sign-out-form";
import { AuthFrame, AuthTitle } from "@/components/auth/auth-frame";
import { OtherAccountNotice } from "@/components/auth/other-account-notice";
import { PortalTermsPanel } from "@/components/portal/terms-panel";
import { emailMatchesHint } from "@/components/portal/view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/schemas";

import { AcceptPortalInvitationForm } from "./accept-form";

// Aceite do convite do portal (plano, 3.1): fora do prefixo protegido /portal, ao lado do convite
// da equipe. O Referer leva só o domínio, nunca o token do link (strict-origin); com no-referrer, o
// "Sair" era recusado, aqui e depois do aceite (ver o convite da equipe). O anônimo entra ou cria a
// conta e volta pelo `next`. O banco confere tudo de novo no aceite: e-mail confirmado igual ao do
// convite, uso único, validade, idade.

export const metadata: Metadata = { title: "Convite para o portal", referrer: "strict-origin" };

const STATUS_MESSAGES: Record<string, string> = {
  accepted: "Este convite já foi aceito. Entre no portal pela sua conta.",
  // O mesmo para o cancelado e para o trocado por "Criar outro link", que é o mais comum.
  revoked:
    "Este link não vale mais. Se a academia mandou outro depois, use a mensagem mais nova. Se não mandou, peça um novo.",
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

const OTHER_ACCOUNT = "Sair e entrar com outra conta";

/** Frase de apoio dos avisos sem saída: o caminho é falar com a academia. */
const ASK_NEW_LINK = "Peça um novo link à academia.";

function Notice({ children, help }: { children: ReactNode; help?: ReactNode }) {
  return (
    <div className="grid gap-2">
      <CardDescription className="text-base text-pretty">{children}</CardDescription>
      {help ? <p className="text-muted-foreground text-sm text-pretty">{help}</p> : null}
    </div>
  );
}

/**
 * A saída de quem abriu o link na conta de outra pessoa (o celular é dividido, ou o e-mail é outro e parecido, e a
 * máscara não mostra a diferença). Só texto: quase sempre a conta está certa. O login volta para o convite.
 */
function OtherAccountExit({ email, next }: { email?: string; next: string }) {
  return (
    <div className="text-muted-foreground -my-2 grid min-w-0 text-sm">
      {email ? <p className="wrap-anywhere">Você está conectado como {email}.</p> : null}
      <SignOutForm
        action={SIGN_OUT_PATH}
        next={next}
        label={OTHER_ACCOUNT}
        className="[&_button]:text-action-ink w-fit [&_button]:h-auto [&_button]:min-h-11 [&_button]:gap-2 [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-0 [&_button]:text-left [&_button]:font-bold [&_button]:whitespace-normal [&_button]:hover:underline [&_svg]:size-4"
      />
    </div>
  );
}

export default async function PortalInvitePage({ params }: PageProps<"/invite/portal/[token]">) {
  const { token } = await params;
  const parsed = invitationTokenSchema.safeParse(token);
  const user = await getCurrentUser();
  const nextPath = `/invite/portal/${token}`;

  let body: ReactNode;

  if (!parsed.success) {
    body = <Notice help={ASK_NEW_LINK}>Link de convite inválido.</Notice>;
  } else if (!user) {
    // Sem sessão, o banco não mostra a prévia (get_portal_invitation_preview exige a conta): a tela
    // explica quem mandou o link e qual e-mail usar, sem dizer nada do convite.
    body = (
      <>
        <div className="grid gap-3">
          <CardDescription className="text-base text-pretty">
            A academia mandou este link para você acompanhar os treinos pelo portal da BeltFlow.
          </CardDescription>
          <p className="text-muted-foreground text-sm text-pretty">
            Para aceitar, crie a sua conta (ou entre, se já tiver uma) com o mesmo e-mail que a
            academia tem no seu cadastro. Depois de entrar, você vê o nome da academia e os termos.
          </p>
        </div>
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
    const { data, error } = await supabase.rpc("get_portal_invitation_preview", {
      p_token: parsed.data,
    });
    // Falha do banco não é "não encontrado": cai na tela de erro, com "Tentar de novo".
    if (error) throw new Error("Falha ao carregar o convite do portal.");
    const preview = Array.isArray(data) ? data[0] : data;

    if (!preview) {
      body = <Notice help={ASK_NEW_LINK}>Convite não encontrado.</Notice>;
    } else if (preview.status === "accepted") {
      body = (
        <div className="grid gap-6">
          <Notice>{STATUS_MESSAGES.accepted}</Notice>
          <Button asChild className="h-12 rounded-full text-base font-semibold sm:w-fit sm:px-6">
            <Link href="/portal">
              Ir para o portal
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <OtherAccountExit email={user.email} next={nextPath} />
        </div>
      );
    } else if (preview.status !== "pending") {
      body = (
        <div className="grid gap-6">
          <Notice>{STATUS_MESSAGES[preview.status] ?? "Convite indisponível."}</Notice>
          {/* Quem abriu um link antigo pode já ter entrado pelo novo: a tela não fica sem saída. */}
          <Button
            asChild
            variant="outline"
            className="h-12 rounded-full text-base font-semibold sm:w-fit sm:px-6"
          >
            <Link href="/portal">Ir para o portal</Link>
          </Button>
          <OtherAccountExit email={user.email} next={nextPath} />
        </div>
      );
    } else {
      // O banco só aceita com o e-mail do convite. A prévia traz o e-mail mascarado; se a conta
      // conectada com certeza é outra, a tela avisa antes e oferece sair e entrar com a certa.
      const otherAccount = !emailMatchesHint(user.email, preview.email_hint);
      body = (
        <div className="grid min-w-0 gap-5">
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
          {/* Um e-mail comprido quebra a linha: sem isto ele alargava a tela toda, e o cartão cortava os termos. */}
          <CardDescription className="text-base text-pretty wrap-anywhere">
            A <strong className="text-foreground">{preview.academy_name}</strong> convidou você para{" "}
            {KIND_TEXT[preview.kind] ?? "acompanhar os treinos"} na BeltFlow. O convite foi feito
            para {preview.email_hint}; você está conectado como {user.email}.
          </CardDescription>
          {otherAccount ? (
            <OtherAccountNotice emailHint={preview.email_hint} next={nextPath} />
          ) : (
            <OtherAccountExit next={nextPath} />
          )}
          <PortalTermsPanel />
          <AcceptPortalInvitationForm
            token={parsed.data}
            signOut={
              <SignOutForm
                action={SIGN_OUT_PATH}
                next={nextPath}
                label={OTHER_ACCOUNT}
                className="mb-3 [&_button]:h-auto [&_button]:min-h-11 [&_button]:justify-center [&_button]:rounded-full [&_button]:py-2 [&_button]:whitespace-normal"
              />
            }
            needsName={!user.fullName && !otherAccount}
          />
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
