import Link from "next/link";
import type { ReactNode } from "react";

import { SignOutForm } from "@/components/app/sign-out-form";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import type { CurrentUser } from "@/lib/auth/session";

/** Encerra a sessão (Route Handler): POST nativo, que recarrega a página (ver a rota). */
export const SIGN_OUT_PATH = "/auth/sign-out";

export function AppHeader({
  user,
  isPlatformAdmin,
  nav,
}: {
  user: CurrentUser;
  isPlatformAdmin: boolean;
  nav?: ReactNode;
}) {
  return (
    <header className="bg-card border-b">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        {/* min-h-11: área de toque de 44 px de altura (o logotipo tem 24 px, centralizado). */}
        <Logo href="/app" height={24} className="min-h-11" />
        {nav ? (
          // No celular o menu vai para a segunda linha, numa faixa só com rolagem lateral
          // (em vez de quebrar em várias linhas e empurrar o conteúdo para baixo).
          <nav
            aria-label="Seções da academia"
            className="order-last -mx-2 flex w-[calc(100%+1rem)] gap-1 overflow-x-auto px-2 md:order-none md:mx-0 md:w-auto md:flex-wrap md:overflow-visible md:px-0"
          >
            {nav}
          </nav>
        ) : null}
        <div className="ml-auto flex items-center gap-2 text-sm">
          {/* Botões de 44 px (área de toque). No celular o nome fica mais curto: logotipo, conta e
              "Sair" cabem numa linha em 375 px, e o menu vai para a segunda. */}
          {isPlatformAdmin ? (
            <Button asChild variant="ghost" className="h-11">
              <Link href="/platform">Plataforma</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" className="h-11">
            <Link href="/account">
              <span className="max-w-28 truncate sm:max-w-40">{user.fullName || user.email}</span>
            </Link>
          </Button>
          {/* POST nativo, sem Server Action: "Sair" recarrega a página e descarta a memória da
              aba (marcações de chamada não salvas não passam para quem entra depois). Sem rede,
              avisa em vez de levar à página de erro do navegador. */}
          <SignOutForm action={SIGN_OUT_PATH} />
        </div>
      </div>
    </header>
  );
}

export { NavLink } from "./nav-link";
