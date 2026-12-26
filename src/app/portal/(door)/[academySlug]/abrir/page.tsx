import { ChevronRight, GraduationCap, LayoutGrid } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { InstallTitle } from "@/components/academy-app/install-title";
import { InstalledApp } from "@/components/academy-app/installed-app";
import { AuthFrame, AuthTitle } from "@/components/auth/auth-frame";
import { SIGN_OUT_PATH } from "@/components/app/app-shell";
import { LinkPending } from "@/components/app/link-pending";
import { SignOutForm } from "@/components/app/sign-out-form";
import { portalPath } from "@/components/portal/view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { appDoorPath } from "@/lib/app-look/domain";
import { appMetadata } from "@/lib/app-look/metadata";
import { getPortalAccount } from "@/lib/auth/portal";
import { requireUser } from "@/lib/auth/session";
import { getMyAcademies } from "@/lib/data/academies";
import { ROLE_LABELS } from "@/lib/permissions/roles";
import { getPublicApp } from "@/lib/public/app";

type Props = PageProps<"/portal/[academySlug]/abrir">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: "Abrir", ...appMetadata((await params).academySlug) };
}

function Choice({
  href,
  icon,
  title,
  text,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="hover:bg-muted border-border focus-visible:ring-ring/50 flex min-h-16 items-center gap-3 rounded-2xl border p-3 transition-colors duration-150 outline-none focus-visible:ring-3"
      >
        <span className="bg-brand-soft text-brand grid size-11 shrink-0 place-items-center rounded-full [&_svg]:size-5">
          {icon}
        </span>
        <span className="grid min-w-0 flex-1">
          <span className="font-bold">{title}</span>
          <span className="text-muted-foreground text-sm">{text}</span>
        </span>
        <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden />
        <LinkPending />
      </Link>
    </li>
  );
}

/** A conta aberta não é da academia deste ícone. */
function OtherAccount({ name, email, next }: { name: string; email: string; next: string }) {
  return (
    <AuthFrame logoHref="/app">
      <InstalledApp />
      <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader className="gap-2">
          <CardTitle>
            <AuthTitle>Esta conta não é da {name}</AuthTitle>
          </CardTitle>
          <CardDescription className="text-base text-pretty wrap-anywhere">
            Você está na conta <strong className="text-foreground block">{email}</strong>
            Para entrar na {name}, toque em Sair e use a conta de lá.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <SignOutForm
            action={SIGN_OUT_PATH}
            next={next}
            label="Sair"
            className="[&_button]:justify-center [&_button]:rounded-full"
          />
          <Button asChild variant="action" className="w-full">
            <Link href="/app" prefetch={false}>
              Continuar nesta conta
            </Link>
          </Button>
        </CardContent>
      </Card>
    </AuthFrame>
  );
}

/**
 * Por onde o aplicativo da academia abre (Sprint 20a). A mesma porta para todos: quem é da equipe vai ao painel, quem é
 * aluno ou responsável vai ao portal, e quem é os dois escolhe. Fica fora da moldura do portal, que recusa quem não é
 * aluno. O vínculo é conferido de novo no destino; aqui só se decide para onde ir.
 */
export default async function AppDoorPage({ params }: Props) {
  const { academySlug: slug } = await params;
  const user = await requireUser(appDoorPath(slug));
  const [academies, portal] = await Promise.all([getMyAcademies(), getPortalAccount()]);
  const team = academies.find((academy) => academy.slug === slug);
  const student = portal.contexts.find((context) => context.academySlug === slug);
  if (!team && !student) {
    // Vínculo à espera da academia: o portal explica.
    if (portal.pendingAcademies.some((a) => a.slug === slug)) redirect("/portal");
    // A conta é de outra pessoa da casa, ou de outra academia: calada, a porta abriria a errada. Só o nome público.
    const app = await getPublicApp(slug);
    if (!app) redirect("/app");
    return <OtherAccount name={app.academyName} email={user.email} next={appDoorPath(slug)} />;
  }
  if (!student) redirect(`/app/${slug}`);
  if (!team) redirect(portalPath(slug));

  return (
    <AuthFrame logoHref="/app">
      <InstalledApp />
      <InstallTitle slug={slug} />
      <Card className="[--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader className="gap-2">
          <CardTitle>
            <AuthTitle>Onde você quer entrar?</AuthTitle>
          </CardTitle>
          <CardDescription className="text-base text-pretty">{team.name}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3">
            <Choice
              href={`/app/${slug}`}
              icon={<LayoutGrid aria-hidden />}
              title="Painel da academia"
              text={ROLE_LABELS[team.role]}
            />
            <Choice
              href={portalPath(slug)}
              icon={<GraduationCap aria-hidden />}
              title="Portal do aluno"
              text="Seus treinos ou os dos seus filhos"
            />
          </ul>
        </CardContent>
      </Card>
    </AuthFrame>
  );
}
