import type { Metadata } from "next";
import Link from "next/link";

import { authLinkClass, AuthTitle } from "@/components/auth/auth-frame";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { afterUpdatePassword } from "@/lib/auth/update-password-path";
import { safeNextPath } from "@/lib/validations/schemas";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

/**
 * O link do e-mail não valeu (/auth/confirm): o que fazer agora, conforme o que ele ia fazer. Quem não
 * confirmou o e-mail pede outro link por "Esqueci minha senha", e não por "Criar conta": o Supabase
 * mandaria o link, mas ignoraria a senha digitada, e a que vale é a do primeiro cadastro.
 */
function linkError(forNewPassword: boolean): string {
  return forNewPassword
    ? "Este link já foi usado ou venceu. Para trocar a senha, peça outro em Esqueci minha senha."
    : "Este link já foi usado ou venceu. Se você já confirmou o e-mail, entre com a sua senha. Se ainda não, use Esqueci minha senha para receber outro link e criar uma senha nova.";
}

/** O envio que chegou sem sessão (requireUser): sem isto, a pessoa acharia que foi salvo. */
const SESSION_ENDED =
  "Sua sessão terminou. Se você estava enviando algo, não foi salvo: entre e envie de novo.";

/**
 * A frase do login. Quem vem do convite do portal (aluno ou responsável) não tem "painel": a frase
 * diz qual e-mail usar. Quem volta ao portal vê uma frase neutra.
 */
function loginDescription(next: string): string {
  if (next.startsWith("/invite/portal/"))
    return "Entre com o e-mail que a academia tem no seu cadastro para aceitar o convite.";
  // A porta do aplicativo serve à equipe e ao aluno: a frase não diz qual dos dois.
  if (/^\/portal\/[^/?]+\/abrir$/.test(next)) return "Entre com o seu e-mail e a sua senha.";
  if (next === "/portal" || next.startsWith("/portal/") || next.startsWith("/portal?"))
    return "Entre para ver o portal da sua academia.";
  return "Acesse o painel da sua academia.";
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  // Quem ia para a tela da senha nova: o destino de verdade (o convite) vai dentro do endereço dela.
  const destination = afterUpdatePassword(next);
  const query = `next=${encodeURIComponent(destination)}`;

  return (
    <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <AuthTitle>Entrar</AuthTitle>
        </CardTitle>
        <CardDescription className="text-base text-pretty">
          {loginDescription(destination)}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <LoginForm
          next={next}
          initialError={
            params.error === "link"
              ? linkError(destination !== next)
              : params.error === "session"
                ? SESSION_ENDED
                : undefined
          }
        />
        <div className="flex flex-wrap justify-between gap-x-4 text-sm">
          <Link className={authLinkClass} href={`/forgot-password?${query}`}>
            Esqueci minha senha
          </Link>
          <Link className={authLinkClass} href={`/signup?${query}`}>
            Criar conta
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
