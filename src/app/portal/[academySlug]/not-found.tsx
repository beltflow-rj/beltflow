import { BackHomeAction } from "@/components/errors/error-actions";
import { ErrorScene } from "@/components/errors/error-scene";
import { Card } from "@/components/ui/card";

/**
 * Página não encontrada DENTRO do portal de uma academia (aluno do `?aluno=` que a conta não vê,
 * certificado de outro aluno, acesso que acabou de cair): as abas continuam no topo e a volta é para a
 * entrada do portal, que leva ao Início de quem tem um aluno só e explica a quem ficou sem acesso.
 * Mesma frase das outras: não diz se o registro existe.
 */
export default function PortalAcademyNotFound() {
  return (
    <Card className="px-6 py-8 sm:px-10 sm:py-10">
      <ErrorScene
        pose="duvida"
        title="Página não encontrada"
        text="A página não existe ou você não tem acesso a ela."
        actions={<BackHomeAction home="/portal" label="Voltar ao portal" />}
      />
    </Card>
  );
}
