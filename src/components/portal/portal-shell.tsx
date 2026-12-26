import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { InitialsAvatar, SIGN_OUT_PATH } from "@/components/app/app-shell";
import { SignOutForm } from "@/components/app/sign-out-form";
import { Logo } from "@/components/brand/logo";
import { portalNoticesPath } from "@/lib/notices/domain";

import { PortalTabs } from "./portal-tabs";
import { StudentSwitcher, type SwitcherStudent } from "./student-switcher";
import { PORTAL_TERMS_PATH } from "./terms";
import { WelcomeNotice } from "./welcome-notice";

const footerLinkClass =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-sm text-sm font-semibold underline underline-offset-4 transition-colors duration-150 outline-none focus-visible:ring-3";

/**
 * Moldura do portal do aluno e do responsável (ref-v2-04, mobile primeiro): no topo, o logotipo,
 * o nome da academia, a conta e o "Sair"; embaixo, o seletor dos filhos (responsável com dois ou
 * mais) e as abas em pílulas. No rodapé, os termos que a pessoa aceitou. Sem barra lateral: o portal
 * é pequeno e vive no celular.
 * `tabs={false}` é a tela de espera do vínculo (sem abas, porque não há o que mostrar).
 */
export function PortalShell({
  slug,
  academyName,
  accountName,
  accountRole,
  students = [],
  tabs = true,
  welcomeText = "Pronto, acesso liberado. Agora é só acompanhar os treinos por aqui.",
  children,
}: {
  /** Sem slug (a lista /portal), só o topo, sem abas. */
  slug?: string;
  academyName?: string;
  /** Nome (ou e-mail) da pessoa que entrou. */
  accountName: string;
  /** "Aluno" ou "Responsável". */
  accountRole: string;
  students?: readonly SwitcherStudent[];
  tabs?: boolean;
  /** O aviso de uma vez só depois do aceite do convite (`?bem-vindo=1`). */
  welcomeText?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="mx-auto grid w-full max-w-6xl gap-4 px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
        <div className="flex min-w-0 items-center gap-3">
          {/* min-h-11: área de toque de 44 px. */}
          <Logo href="/portal" height={26} className="min-h-11" />
          {academyName ? (
            <p className="border-border text-muted-foreground hidden min-w-0 truncate border-l pl-3 text-[0.9375rem] font-semibold sm:block">
              {academyName}
            </p>
          ) : null}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link
              href="/account"
              className="hover:bg-muted focus-visible:ring-ring/50 flex min-h-11 min-w-11 items-center gap-2.5 rounded-full p-0.5 transition-colors duration-150 outline-none focus-visible:ring-3 md:pr-4"
            >
              <InitialsAvatar name={accountName} />
              <span className="hidden min-w-0 md:grid">
                <span className="max-w-[12rem] truncate text-[0.9375rem] leading-5 font-bold">
                  {accountName}
                </span>
                <span className="text-muted-foreground text-[0.8125rem] leading-4">
                  {accountRole}
                </span>
              </span>
              <span className="sr-only md:hidden">Minha conta</span>
            </Link>
            <SignOutForm action={SIGN_OUT_PATH} className="[&_button]:rounded-full" />
          </div>
        </div>
        {academyName ? (
          <p className="text-muted-foreground -mt-2 truncate text-sm font-semibold sm:hidden">
            {academyName}
          </p>
        ) : null}
        {tabs && slug ? (
          // useSearchParams nas pílulas: o Suspense mostra a faixa vazia até o cliente ler o ?aluno=.
          <Suspense fallback={<div className="h-14" aria-hidden />}>
            <div className="grid min-w-0 gap-3">
              <StudentSwitcher students={students} />
              <PortalTabs slug={slug} />
            </div>
          </Suspense>
        ) : null}
      </header>
      <main
        id="conteudo"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-12 sm:px-6 lg:px-8 lg:pt-8"
      >
        <Suspense fallback={null}>
          <WelcomeNotice text={welcomeText} />
        </Suspense>
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 pb-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap gap-x-6">
          {tabs && slug ? (
            <Link href={portalNoticesPath(slug)} className={footerLinkClass}>
              Avisos no celular
            </Link>
          ) : null}
          <Link href={PORTAL_TERMS_PATH} className={footerLinkClass}>
            Termos e privacidade
          </Link>
        </div>
        <p className="text-muted-foreground inline-flex min-h-11 items-center gap-2 text-sm">
          Feito com
          <Logo height={18} />
        </p>
      </footer>
    </div>
  );
}
