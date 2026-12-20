import { Logo } from "@/components/brand/logo";
import { BackHomeAction } from "@/components/errors/error-actions";
import { ErrorScene } from "@/components/errors/error-scene";

/**
 * Página não encontrada no portal, fora de uma academia (slug que a conta não vê, ou de outra
 * academia): o logotipo leva ao portal, e a saída é "Voltar ao portal", não ao painel da equipe.
 * Mesma frase das outras: não diz se a academia ou o aluno existem.
 */
export default function PortalNotFound() {
  return (
    <div className="flex flex-1 flex-col px-4 py-6 sm:px-8 sm:py-8">
      <Logo href="/portal" height={30} className="min-h-11" />
      <main id="conteudo" className="flex flex-1 items-center justify-center py-10">
        <ErrorScene
          pose="duvida"
          title="Página não encontrada"
          text="A página não existe ou você não tem acesso a ela."
          actions={<BackHomeAction home="/portal" label="Voltar ao portal" />}
          className="max-w-3xl"
        />
      </main>
    </div>
  );
}
