"use client";

import { LogIn } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";

/**
 * "Entrar de novo", quando a sessão acabou ou é de outra conta: depois do login, a pessoa volta para esta tela. É
 * navegação suave (a memória da chamada na aba fica) e não passa pela pergunta de saída dela (leave-guard.ts).
 */
export function SignInAgain() {
  const path = usePathname();
  return (
    <Button asChild variant="outline" className="text-foreground h-11 w-fit px-4">
      <Link href={`/login?next=${encodeURIComponent(path)}`} data-leave-guard="skip">
        <LogIn aria-hidden />
        Entrar de novo
      </Link>
    </Button>
  );
}
