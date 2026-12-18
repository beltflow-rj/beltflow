import type { ReactNode } from "react";

import { AppHeader } from "@/components/app/app-header";
import { isPlatformAdmin, requireUser } from "@/lib/auth/session";

/** Moldura das páginas autenticadas fora de uma academia (lista, conta, plataforma). */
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
    <>
      <AppHeader user={user} isPlatformAdmin={admin} />
      <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </>
  );
}
