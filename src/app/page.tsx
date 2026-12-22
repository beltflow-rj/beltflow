import Image from "next/image";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";

export default async function HomePage() {
  // Serviço de login fora do ar: a página inicial abre do mesmo jeito, com o botão de entrar.
  const user = await getCurrentUser().catch(() => null);
  const target = user ? "/app" : "/login";

  return (
    <div className="bg-background text-foreground relative flex flex-1 flex-col overflow-hidden">
      {/* Grafismo da marca: a linha de fluxo, contida na faixa inferior (decorativo). */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 overflow-hidden sm:h-72 dark:hidden"
      >
        <Image
          src="/brand/beltflow-grafismo-nevoa.svg"
          alt=""
          width={1600}
          height={900}
          unoptimized
          priority
          className="absolute top-0 left-1/2 h-auto w-[1600px] max-w-none -translate-x-1/2 -translate-y-[8%] select-none"
        />
      </div>
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-6">
        <Logo height={30} />
        <Button
          asChild
          variant="ghost"
          className="text-brand hover:bg-brand-soft hover:text-brand h-11"
        >
          <Link href={target}>{user ? "Abrir o painel" : "Entrar"}</Link>
        </Button>
      </header>
      <main
        id="conteudo"
        className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pt-6 pb-64 sm:pb-80"
      >
        <h1 className="max-w-3xl text-5xl leading-[1.04] font-extrabold tracking-tight sm:text-7xl">
          Menos burocracia. Mais Jiu-Jitsu.
        </h1>
        <p className="text-muted-foreground mt-6 max-w-xl text-lg leading-relaxed">
          Alunos, presença, graduação e mensalidades da sua academia num lugar só. Em fase piloto,
          com acesso por convite.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button
            asChild
            className="bg-brand hover:bg-navy-deep dark:hover:bg-brand/85 text-primary-foreground h-12 px-6 text-base font-bold"
          >
            <Link href={target}>{user ? "Abrir o painel" : "Entrar"}</Link>
          </Button>
          {!user ? (
            <Button
              asChild
              variant="outline"
              className="border-highlight-border text-brand hover:bg-brand-soft hover:text-brand h-12 bg-white px-6 text-base dark:bg-transparent"
            >
              <Link href="/signup">Criar conta</Link>
            </Button>
          ) : null}
        </div>
      </main>
    </div>
  );
}
