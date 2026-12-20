/**
 * Cabeçalho com o caminho pedido, posto pelo proxy (src/proxy.ts) em toda requisição e sempre
 * sobrescrito lá. Serve só para o layout da academia decidir um 404 ANTES do streaming começar
 * (com o loading.tsx, um notFound() dentro da página já sai com status 200). Nunca decide acesso a
 * dado: cada página confere o papel de novo no servidor.
 */
export const PATHNAME_HEADER = "x-beltflow-pathname";
