import { Building2, Landmark, Layers, ReceiptText, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell, type NavSection } from "@/components/app/app-shell";
import { isPlatformAdmin, requireUser } from "@/lib/auth/session";

/**
 * Grupo "Plataforma" do menu (Sprint 09a), só para o Super Admin: as assinaturas das academias, o
 * catálogo de planos e as instruções de cobrança. A "Plataforma" do rodapé continua sendo a página
 * inicial da equipe BeltFlow (criar academia, certificado nos graus).
 */
export const PLATFORM_BILLING_NAV: NavSection = {
  key: "plataforma",
  label: "Plataforma",
  items: [
    { href: "/platform/academies", label: "Assinaturas", icon: <Landmark aria-hidden /> },
    { href: "/platform/plans", label: "Planos", icon: <Layers aria-hidden /> },
    { href: "/platform/billing-settings", label: "Cobrança", icon: <ReceiptText aria-hidden /> },
  ],
};

/**
 * Moldura das páginas autenticadas fora de uma academia (lista, conta, plataforma), com a mesma
 * barra lateral do app: as academias, a conta e, para o Super Admin, o grupo Plataforma (Sprint
 * 09a) e a página da Plataforma (no rodapé).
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
        ...(admin ? [PLATFORM_BILLING_NAV] : []),
      ]}
      user={user}
      isPlatformAdmin={admin}
    >
      {children}
    </AppShell>
  );
}
