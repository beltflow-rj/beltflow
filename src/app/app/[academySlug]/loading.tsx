// Esqueleto enquanto a página da academia carrega. Efeito conhecido (Next.js, "Status codes" em
// node_modules/next/dist/docs/app/api-reference/file-conventions/loading.md): com este limite de
// carregamento, a resposta começa a ser enviada antes da página decidir notFound(), então "não
// encontrado" (inclusive a chamada para o financeiro) volta com status HTTP 200 e a página de não
// encontrado, com <meta name="robots" content="noindex">. Nenhum dado vaza: o conteúdo nunca é
// renderizado. Decisão: manter o esqueleto (o app é autenticado, não há o que indexar).
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="grid gap-4">
      <span className="sr-only">Carregando…</span>
      <div className="bg-muted h-8 w-48 animate-pulse rounded-md" />
      <div className="bg-muted h-32 animate-pulse rounded-xl" />
    </div>
  );
}
