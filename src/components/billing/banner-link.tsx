"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * O link da faixa de aviso para a assinatura. Some quando a página aberta já é a assinatura
 * (UX-B5). Fica no cliente porque o layout da academia não renderiza de novo na navegação
 * dentro do app, então o caminho lido no servidor ficaria velho.
 */
export function BannerLink({ path, hash, label }: { path: string; hash: string; label: string }) {
  const pathname = usePathname();
  if (pathname === path) return null;
  return (
    <Link
      href={`${path}${hash}`}
      className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
    >
      {label}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}
