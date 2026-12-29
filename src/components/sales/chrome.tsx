import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// O topo e o rodapé das páginas da BeltFlow para quem ainda não é cliente: a inicial e /privacidade.

export const SALES_CONTAINER = "mx-auto w-full max-w-6xl px-4 sm:px-6";

const navLink =
  "text-foreground hover:text-brand focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold outline-none focus-visible:ring-3";

/** O botão do alto: quem já entrou vai para o painel. */
export const enterLink = (signedIn: boolean) =>
  signedIn ? { href: "/app", label: "Abrir o painel" } : { href: "/login", label: "Entrar" };

/** `enter`: para onde vai o botão, conforme a pessoa já tenha entrado ou não. */
export function SalesHeader({ enter }: { enter: { href: string; label: string } }) {
  return (
    <header className={cn(SALES_CONTAINER, "flex items-center justify-between gap-3 py-4")}>
      <Logo height={30} />
      <div className="flex items-center gap-1">
        <nav aria-label="Nesta página" className="hidden sm:flex">
          <Link href="/#precos" className={navLink}>
            Preços
          </Link>
          <Link href="/#perguntas" className={navLink}>
            Perguntas
          </Link>
        </nav>
        <Button
          asChild
          variant="outline"
          className="border-highlight-border bg-card text-brand hover:bg-brand-soft hover:text-brand h-11 px-5 font-bold"
        >
          <Link href={enter.href}>{enter.label}</Link>
        </Button>
      </div>
    </header>
  );
}

export function SalesFooter() {
  return (
    <footer className="mt-auto border-t">
      <div
        className={cn(
          SALES_CONTAINER,
          "flex flex-col gap-2 py-6 text-sm sm:flex-row sm:items-center sm:justify-between",
        )}
      >
        <Logo height={24} />
        <Link
          href="/privacidade"
          className="text-brand focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-md font-semibold underline underline-offset-4 outline-none focus-visible:ring-3"
        >
          Política de privacidade
        </Link>
      </div>
    </footer>
  );
}
