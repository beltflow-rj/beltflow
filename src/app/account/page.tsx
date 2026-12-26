import { ArrowLeft, BellRing, KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { PortalShell } from "@/components/portal/portal-shell";
import { portalRoleLabel } from "@/components/portal/view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPortalAccount, groupByAcademy, type PortalAccount } from "@/lib/auth/portal";
import { isPlatformAdmin, requireUser } from "@/lib/auth/session";
import { getMyAcademies } from "@/lib/data/academies";
import { myNoticePreferences } from "@/lib/data/notices";
import { portalNoticesPath, teamNoticesPath } from "@/lib/notices/domain";
import { currentTheme } from "@/lib/theme-server";

import { ProfileForm } from "./profile-form";
import { ThemePicker } from "./theme-picker";

export const metadata: Metadata = { title: "Minha conta" };

/**
 * A conta só tem o portal (aluno ou responsável, sem academia na equipe)? Então "Minha conta" fica
 * na moldura do portal, com a volta para ele. Qualquer falha ao ler: a moldura da equipe, como antes.
 */
async function portalOnlyAccount(): Promise<PortalAccount | null> {
  try {
    const [academies, admin, portal] = await Promise.all([
      getMyAcademies(),
      isPlatformAdmin(),
      getPortalAccount(),
    ]);
    const hasPortal = portal.contexts.length > 0 || portal.pendingAcademies.length > 0;
    return academies.length === 0 && !admin && hasPortal ? portal : null;
  } catch {
    return null;
  }
}

/** Onde a pessoa escolhe os avisos: um por academia, no portal e, para quem dá baixa em pagamentos, na equipe. */
async function noticeLinks(): Promise<{ href: string; label: string }[]> {
  try {
    const [academies, portal] = await Promise.all([getMyAcademies(), getPortalAccount()]);
    const team = await Promise.all(
      academies.map(async ({ slug, name }) =>
        (await myNoticePreferences(slug)).some((n) => n.kind === "staff_overdue")
          ? [{ href: teamNoticesPath(slug), label: `Equipe da ${name}` }]
          : [],
      ),
    );
    return [
      ...team.flat(),
      ...groupByAcademy(portal.contexts).map(({ slug, name }) => ({
        href: portalNoticesPath(slug),
        label: `Portal da ${name}`,
      })),
    ];
  } catch {
    return [];
  }
}

/** Minha conta (design v2): os dados pessoais, a segurança (troca de senha) e a aparência. */
export default async function AccountPage() {
  const user = await requireUser("/account");
  const [portal, notices] = await Promise.all([portalOnlyAccount(), noticeLinks()]);

  const content = (
    <div className="grid gap-6 lg:gap-8">
      <PageHeader
        title="Minha conta"
        description="Seu nome no BeltFlow, a sua senha e as cores do app."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:max-w-5xl">
        <Card>
          <CardHeader className="grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4">
            <InitialsAvatar
              name={user.fullName || user.email}
              tone="brand"
              className="row-span-2 size-14 text-lg"
            />
            <CardTitle>
              <h2 className="text-xl font-extrabold tracking-[-0.02em]">Dados pessoais</h2>
            </CardTitle>
            <CardDescription className="break-words">E-mail: {user.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm fullName={user.fullName} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-xl font-extrabold tracking-[-0.02em]">Segurança</h2>
            </CardTitle>
            <CardDescription>
              A senha nova precisa de 10 caracteres ou mais, com letras e números.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="h-11 rounded-full px-5">
              <Link href="/update-password">
                <KeyRound aria-hidden />
                Alterar senha
              </Link>
            </Button>
          </CardContent>
        </Card>

        {notices.length > 0 ? (
          <Card id="avisos" className="scroll-mt-6 lg:col-span-2">
            <CardHeader>
              <CardTitle>
                <h2 className="text-xl font-extrabold tracking-[-0.02em]">Avisos</h2>
              </CardTitle>
              <CardDescription>
                No celular e por e-mail: escolha quais quer receber, ou desligue.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-wrap gap-2">
                {notices.map(({ href, label }) => (
                  <li key={href} className="min-w-0">
                    <Button asChild variant="outline" className="h-auto min-h-11 rounded-full px-5">
                      <Link href={href} className="whitespace-normal">
                        <BellRing aria-hidden />
                        {label}
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <h2 className="text-xl font-extrabold tracking-[-0.02em]">Aparência</h2>
            </CardTitle>
            <CardDescription>
              Escolha as cores do app. Vale só neste aparelho: no celular, escolha de novo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ThemePicker current={await currentTheme()} />
          </CardContent>
        </Card>
      </div>
    </div>
  );

  if (portal) {
    return (
      <PortalShell
        accountName={user.fullName || user.email}
        accountRole={portalRoleLabel(portal.contexts.map((c) => c.relation))}
      >
        <div className="grid gap-4">
          <Link
            href="/portal"
            className="text-brand focus-visible:ring-ring/50 -ml-1 inline-flex min-h-11 w-fit items-center gap-2 rounded-full px-1 text-[0.9375rem] font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Voltar ao portal
          </Link>
          {content}
        </div>
      </PortalShell>
    );
  }

  return <AuthedShell nextPath="/account">{content}</AuthedShell>;
}
