import { Logo } from "@/components/brand/logo";
import { ErrorScene } from "@/components/errors/error-scene";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * O mesmo 404 para academia inexistente, suspensa ou sem site publicado (plano 07, seção 4.2): não
 * revela qual é o caso nem dá saída para a área da equipe. Sem nome de academia. A única saída é a
 * página da BeltFlow ("/").
 */
export default function AcademySiteNotFound() {
  return (
    <div className="flex flex-1 flex-col px-4 py-6 sm:px-8 sm:py-8">
      <Logo height={26} reload />
      <main id="conteudo" className="flex flex-1 items-center justify-center py-10">
        <ErrorScene
          pose="duvida"
          title="Página não encontrada"
          text="O endereço pode estar errado, ou a página da academia não está no ar agora."
          actions={
            // Recarrega de propósito: o site é sempre Claro, e fora dele vale a versão da pessoa (Sprint 13).
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a
              href="/"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "bg-card h-12 px-5 text-base font-semibold",
              )}
            >
              Conheça a BeltFlow
            </a>
          }
          className="max-w-3xl"
        />
      </main>
    </div>
  );
}
