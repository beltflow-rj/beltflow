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
          <nav aria-label="Seções da academia" className="flex flex-wrap gap-1">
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

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild variant="ghost" className="h-10">
      <Link href={href}>{children}</Link>
    </Button>
  );
}
