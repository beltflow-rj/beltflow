import Link from "next/link";

import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main
      id="conteudo"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <Logo height={30} />
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="text-muted-foreground max-w-md">
        A página não existe ou você não tem acesso a ela.
      </p>
      <Link className="text-primary underline-offset-4 hover:underline" href="/app">
        Voltar ao painel
      </Link>
    </main>
  );
}
