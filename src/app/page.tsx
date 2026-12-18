import Image from "next/image";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";

export default async function HomePage() {
  const user = await getCurrentUser();
  const target = user ? "/app" : "/login";

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#1b3a6b] text-white">
      {/* Grafismo da marca: a linha de fluxo, contida na faixa inferior (decorativo). */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 overflow-hidden sm:h-72"
      >
        <Image
          src="/brand/beltflow-grafismo-azul.svg"
          alt=""
          width={1600}
          height={900}
          unoptimized
          priority
          className="absolute top-0 left-1/2 h-auto w-[1600px] max-w-none -translate-x-1/2 -translate-y-[8%] select-none"
        />
      </div>
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-6">
        <Logo tone="white" height={30} />
        <Button
          asChild
          variant="ghost"
          className="h-11 text-white hover:bg-white/10 hover:text-white"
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
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#d6e0f0]">
          Alunos, presença, graduação e mensalidades da sua academia num lugar só. Em fase piloto,
          com acesso por convite.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button
            asChild
            className="h-12 bg-white px-6 text-base font-bold text-[#1b3a6b] hover:bg-white/90"
          >
            <Link href={target}>{user ? "Abrir o painel" : "Entrar"}</Link>
          </Button>
          {!user ? (
            <Button
              asChild
              variant="outline"
              className="h-12 border-white/40 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white"
            >
              <Link href="/signup">Criar conta</Link>
            </Button>
          ) : null}
        </div>
      </main>
    </div>
  );
}
