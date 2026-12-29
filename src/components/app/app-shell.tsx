import { ChevronsUpDown, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { MobileNav } from "@/components/app/mobile-nav";
import { NavLink } from "@/components/app/nav-link";
import { SignOutForm } from "@/components/app/sign-out-form";
import { Logo } from "@/components/brand/logo";
import type { CurrentUser } from "@/lib/auth/session";
import { initials } from "@/lib/people";
import { cn } from "@/lib/utils";

/** Telas de cobrança da plataforma (Sprint 09a), com item próprio no menu do Super Admin. */
export const PLATFORM_BILLING_PATHS = [
  "/platform/academies",
  "/platform/plans",
  "/platform/billing-settings",
  // O contrato da assinatura (Sprint 21b).
  "/platform/contract",
  // Mensagens do "Fale com a BeltFlow" (Sprint 10a).
  "/platform/messages",
] as const;

/** Encerra a sessão (Route Handler): POST nativo, que recarrega a página (ver a rota). */
export const SIGN_OUT_PATH = "/auth/sign-out";

export type NavItem = {
  href: string;
  label: string;
  /** Ícone Lucide já renderizado (decorativo). */
  icon: ReactNode;
  /** Ativo só na rota exata (a "Visão geral", prefixo de todas as outras). */
  exact?: boolean;
  /** Sub-rotas com item próprio, que não acendem este (Certificados dentro de Graduações). */
  except?: string[];
  /** Contador ao lado do rótulo ("5", "99+") e o texto dele para o leitor de tela. */
  badge?: { text: string; label: string } | null;
};

/** Grupo do menu ("Academia", "Ferramentas", "Configurações"). Grupo vazio não aparece. */
export type NavSection = { key: string; label: string; items: NavItem[] };

export type SidebarAcademy = {
  name: string;
  /** Para onde vai "Trocar de academia" (só quando a pessoa tem mais de uma); senão, só o cartão. */
  switchHref?: string;
};

type ShellProps = {
  /** Nome acessível do menu (o <nav>). */
  navLabel: string;
  sections: NavSection[];
  academy?: SidebarAcademy;
  user: CurrentUser;
  /** Papel na academia ("Dono / Mestre"), embaixo do nome no rodapé. */
  roleLabel?: string;
  isPlatformAdmin: boolean;
  /** Algo no rodapé da barra, acima da conta: o "Fale com a BeltFlow" da academia (Sprint 10a). */
  footerExtra?: ReactNode;
};

/** Avatar redondo com as iniciais (o app usa foto enviada ou iniciais, nunca rosto gerado). */
export function InitialsAvatar({
  name,
  className,
  tone = "muted",
}: {
  name: string;
  className?: string;
  tone?: "muted" | "brand";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold",
        tone === "brand" ? "bg-brand text-primary-foreground" : "bg-brand-soft text-brand",
        className,
      )}
    >
      {initials(name) || "?"}
    </span>
  );
}

function AcademyCard({ academy }: { academy: SidebarAcademy }) {
  const body = (
    <>
      <InitialsAvatar name={academy.name} tone="brand" />
      <span className="grid min-w-0 flex-1 text-left">
        <span className="truncate text-[0.9375rem] font-bold">{academy.name}</span>
        {academy.switchHref ? (
          <span className="text-muted-foreground text-[0.8125rem]">Trocar de academia</span>
        ) : null}
      </span>
      {academy.switchHref ? (
        <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" aria-hidden />
      ) : null}
    </>
  );
  const box =
    "flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border/80 bg-card px-3 py-2.5";
  return academy.switchHref ? (
    <Link
      href={academy.switchHref}
      className={cn(
        box,
        "hover:bg-muted/60 focus-visible:ring-ring/50 transition-colors duration-150 outline-none focus-visible:ring-3",
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

/**
 * Conteúdo da barra lateral: logotipo, cartão da academia, grupos do menu e, no rodapé, a pessoa
 * (link para a conta), a Plataforma (Super Admin) e o "Sair". O mesmo conteúdo vai na coluna do
 * computador e na folha do celular; `idPrefix` separa os ids dos grupos nos dois lugares.
 */
function SidebarPanel({
  idPrefix,
  navLabel,
  sections,
  academy,
  user,
  roleLabel,
  isPlatformAdmin,
  footerExtra,
}: ShellProps & { idPrefix: string }) {
  const visible = sections.filter((s) => s.items.length > 0);
  const name = user.fullName || user.email;
  return (
    <div className="flex min-h-full flex-col gap-6 px-4 pt-6 pb-4">
      {/* min-h-11: área de toque de 44 px (o logotipo tem 30 px, centralizado). */}
      <Logo href="/app" height={30} className="min-h-11 self-start px-2" />
      {academy ? <AcademyCard academy={academy} /> : null}
      <nav aria-label={navLabel} className="grid content-start gap-5">
        {visible.map((section) => {
          const id = `${idPrefix}-${section.key}`;
          return (
            <div key={section.key} className="grid gap-1.5">
              <p
                id={id}
                className="text-muted-foreground px-3.5 text-xs font-bold tracking-[0.08em] uppercase"
              >
                {section.label}
              </p>
              <ul aria-labelledby={id} className="grid gap-1">
                {section.items.map((item) => (
                  <li key={item.href}>
                    <NavLink
                      href={item.href}
                      exact={item.exact}
                      except={item.except}
                      icon={item.icon}
                      badge={item.badge}
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-border/80 mt-auto grid gap-2 border-t pt-4">
        {footerExtra}
        <Link
          href="/account"
          className="hover:bg-muted focus-visible:ring-ring/50 flex min-h-14 items-center gap-3 rounded-2xl px-2 transition-colors duration-150 outline-none focus-visible:ring-3"
        >
          <InitialsAvatar name={name} />
          <span className="grid min-w-0">
            <span className="truncate text-[0.9375rem] font-bold">{name}</span>
            <span className="text-muted-foreground truncate text-[0.8125rem]">
              {roleLabel ? `Minha conta · ${roleLabel}` : "Minha conta"}
            </span>
          </span>
        </Link>
        {isPlatformAdmin ? (
          <NavLink
            href="/platform"
            // As telas de cobrança da plataforma (09a) têm item próprio no grupo "Plataforma".
            except={PLATFORM_BILLING_PATHS}
            icon={<ShieldCheck aria-hidden />}
          >
            Plataforma
          </NavLink>
        ) : null}
        <SignOutForm action={SIGN_OUT_PATH} placement="above" />
      </div>
    </div>
  );
}

/**
 * Moldura do app (design v2): barra lateral branca e fixa no computador (a partir de 1024 px); no
 * celular e no tablet, um cabeçalho compacto com o botão de menu, que abre a mesma barra numa
 * folha lateral (foco preso, Esc fecha). `notice` aparece no topo do conteúdo, antes da página.
 */
export function AppShell({
  children,
  notice,
  ...shell
}: ShellProps & { children: ReactNode; notice?: ReactNode }) {
  const name = shell.user.fullName || shell.user.email;
  return (
    <div className="flex min-h-full flex-1">
      {/* No papel, o menu não sai: só a página. */}
      {/* A coluna branca vai até o fim da página; o conteúdo dela fica preso no topo da tela. */}
      <aside className="bg-sidebar text-sidebar-foreground border-border/70 hidden w-[17.5rem] shrink-0 border-r lg:block print:hidden">
        <div className="sticky top-0 h-dvh overflow-y-auto">
          <SidebarPanel idPrefix="menu-lateral" {...shell} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav accountName={name} accountInitials={initials(name) || "?"}>
          <SidebarPanel idPrefix="menu-folha" {...shell} />
        </MobileNav>
        <main
          id="conteudo"
          className="mx-auto w-full max-w-[90rem] flex-1 px-4 pt-6 pb-12 sm:px-6 lg:px-10 lg:pt-10 print:p-0"
        >
          {notice}
          {children}
        </main>
      </div>
    </div>
  );
}
