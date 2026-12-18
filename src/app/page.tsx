import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";

export default async function HomePage() {
  const user = await getCurrentUser();

  return (
    <div className="flex flex-1 flex-col bg-[#101010] text-[#f5f5f0]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5">
        <Logo className="[&>span:first-child]:text-[#f5f5f0]" />
        <Button
          asChild
          variant="ghost"
          className="h-10 text-[#f5f5f0] hover:bg-white/10 hover:text-[#f5f5f0]"
        >
          <Link href={user ? "/app" : "/login"}>{user ? "Ir para o painel" : "Entrar"}</Link>
        </Button>
      </header>
      <main
        id="conteudo"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16"
      >
        <p className="text-sm font-medium tracking-widest text-[#e45735] uppercase">BeltFlow</p>
        <h1 className="mt-3 max-w-3xl text-4xl leading-tight font-bold sm:text-6xl">
          Menos burocracia. <span className="text-[#e45735]">Mais Jiu-Jitsu.</span>
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-[#a3a3a3]">
          Gestão, crescimento e evolução para academias de Jiu-Jitsu. Em fase piloto, com acesso por
          convite.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button
            asChild
            className="h-12 bg-[#e45735] px-6 text-base text-[#101010] hover:bg-[#e45735]/90"
          >
            <Link href={user ? "/app" : "/login"}>{user ? "Abrir o painel" : "Entrar"}</Link>
          </Button>
          {!user ? (
            <Button
              asChild
              variant="outline"
              className="h-12 border-white/20 bg-transparent px-6 text-base text-[#f5f5f0] hover:bg-white/10 hover:text-[#f5f5f0]"
            >
              <Link href="/signup">Criar conta</Link>
            </Button>
          ) : null}
        </div>
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 py-6 text-xs text-[#a3a3a3]">
        © {new Date().getFullYear()} BeltFlow
      </footer>
    </div>
  );
}
