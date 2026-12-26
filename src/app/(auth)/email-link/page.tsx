import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AuthTitle } from "@/components/auth/auth-frame";
import { FormMessage } from "@/components/forms/form-parts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { installDevice } from "@/lib/app-look/domain";
import { emailLinkNext, emailLinkType } from "@/lib/auth/email-link";

import { EmailLinkForm } from "./email-link-form";

// A página que o link do e-mail abre (GET /auth/confirm). Mostrar não gasta o token: só o botão.
// Os títulos e os botões são os mesmos do e-mail (supabase/templates).

export const metadata: Metadata = { title: "Link do e-mail" };

const CONFIRM_EMAIL = {
  title: "Confirme o seu e-mail",
  text: "Toque no botão para confirmar o e-mail e entrar na sua conta.",
  button: "Confirmar e-mail",
};

const COPY: Record<string, typeof CONFIRM_EMAIL> = {
  recovery: {
    title: "Crie uma senha nova",
    text: "Toque no botão para entrar na sua conta e escolher a senha nova.",
    button: "Criar senha nova",
  },
  email_change: {
    title: "Confirme o novo e-mail",
    text: "Toque no botão para confirmar o novo e-mail da sua conta.",
    button: "Confirmar a troca",
  },
};

export default async function EmailLinkPage({ searchParams }: PageProps<"/email-link">) {
  const params = await searchParams;
  const type = emailLinkType(params.type);
  const next = emailLinkNext(params.next, type);
  if (typeof params.token_hash !== "string" || !params.token_hash || !type) {
    redirect(`/login?error=link&next=${encodeURIComponent(next)}`);
  }
  const copy = COPY[type] ?? CONFIRM_EMAIL;

  return (
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>{copy.title}</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base text-pretty">{copy.text}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {params.error === "service" ? (
          <FormMessage
            state={{
              status: "error",
              message:
                "Não foi possível conferir o link agora. Espere alguns minutos e toque no botão de novo.",
            }}
          />
        ) : null}
        {["iphone", "ipad"].includes(installDevice((await headers()).get("user-agent")).device) ? (
          // No iPhone, o link abre no Safari, e o aplicativo instalado tem a própria sessão (Sprint 20a).
          <p className="text-muted-foreground text-sm text-pretty">
            Usa o ícone da academia na tela do celular? Termine aqui, volte a ele e entre com o seu
            e-mail e a sua senha.
          </p>
        ) : null}
        <EmailLinkForm tokenHash={params.token_hash} type={type} next={next} label={copy.button} />
      </CardContent>
    </Card>
  );
}
