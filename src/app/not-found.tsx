import { Logo } from "@/components/brand/logo";
import { BackHomeAction } from "@/components/errors/error-actions";
import { ErrorScene } from "@/components/errors/error-scene";

/** Página não encontrada fora da academia: o logotipo, o Beltinho em dúvida e a volta ao painel. */
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col px-4 py-6 sm:px-8 sm:py-8">
      <Logo height={30} />
      <main id="conteudo" className="flex flex-1 items-center justify-center py-10">
        <ErrorScene
          pose="duvida"
          title="Página não encontrada"
          text="A página não existe ou você não tem acesso a ela."
          actions={<BackHomeAction home="/app" label="Voltar ao painel" />}
          className="max-w-3xl"
        />
      </main>
    </div>
  );
}
