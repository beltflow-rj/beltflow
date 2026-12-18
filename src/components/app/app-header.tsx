import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";
import type { CurrentUser } from "@/lib/auth/session";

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
        <Logo href="/app" height={24} />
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
          {isPlatformAdmin ? (
            <Button asChild variant="ghost" className="h-10">
              <Link href="/platform">Plataforma</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" className="h-10">
            <Link href="/account">
              <span className="max-w-40 truncate">{user.fullName || user.email}</span>
            </Link>
          </Button>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" className="h-10">
              Sair
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}

export { NavLink } from "./nav-link";
