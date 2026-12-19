import { Building2, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app/app-shell";
import { isPlatformAdmin, requireUser } from "@/lib/auth/session";

/**
 * Moldura das páginas autenticadas fora de uma academia (lista, conta, plataforma), com a mesma
 * barra lateral do app: as academias, a conta e, para o Super Admin, a Plataforma (no rodapé).
 */
export async function AuthedShell({
  nextPath,
  children,
}: {
  nextPath: string;
  children: ReactNode;
}) {
  const user = await requireUser(nextPath);
  const admin = await isPlatformAdmin();
  return (
    <AppShell
      navLabel="Menu principal"
      sections={[
        {
          key: "conta",
          label: "BeltFlow",
          items: [
            {
              href: "/app",
              label: "Minhas academias",
              icon: <Building2 aria-hidden />,
              exact: true,
            },
            {
              href: "/account",
              label: "Minha conta",
              icon: <UserRound aria-hidden />,
              exact: true,
            },
          ],
        },
      ]}
      user={user}
      isPlatformAdmin={admin}
    >
      {children}
    </AppShell>
  );
}
