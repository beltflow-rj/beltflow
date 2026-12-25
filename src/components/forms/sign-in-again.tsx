"use client";

import { LogIn } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";

/**
 * "Entrar de novo", quando a sessão acabou ou é de outra conta: depois do login, a pessoa volta para esta tela, com a
 * busca e os filtros (o login só aceita destino deste site, safeNextPath). É navegação suave (a
 * memória da chamada na aba fica) e não passa pela pergunta de saída dela (leave-guard.ts).
 */
export function SignInAgain() {
  const path = usePathname();
  const query = useSearchParams().toString();
  const here = query ? `${path}?${query}` : path;
  return (
    <Button asChild variant="outline" className="text-foreground h-11 w-fit px-4">
      <Link href={`/login?next=${encodeURIComponent(here)}`} data-leave-guard="skip">
        <LogIn aria-hidden />
        Entrar de novo
      </Link>
    </Button>
  );
}
