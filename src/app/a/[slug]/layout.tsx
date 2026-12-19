/**
 * Site público da academia (/a/<slug>, Sprint 07b): layout próprio, sem a moldura do app e sem
 * sessão. Nada aqui lê cookies nem a conta de quem abre (um membro da equipe logado vê a mesma
 * página que o visitante); os dados vêm só de `loadSite` (src/components/site/data.ts), que chama a
 * RPC pública `public_site`. Cada página monta o próprio topo, o `main#conteudo` e o rodapé.
 */
export default function AcademySiteLayout({ children }: LayoutProps<"/a/[slug]">) {
  return <div className="bg-background text-foreground flex flex-1 flex-col">{children}</div>;
}
