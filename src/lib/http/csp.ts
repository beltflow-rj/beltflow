// Sprint 10a — Content Security Policy com nonce por requisição (plano, seção 7; contrato 10a,
// seção 2), conforme node_modules/next/dist/docs/app/guides/content-security-policy.md: o proxy gera
// o nonce, põe a política no cabeçalho da REQUISIÇÃO (o Next lê o 'nonce-…' do script-src e o aplica
// sozinho aos scripts dele) e no da RESPOSTA. Toda página é dinâmica (sem cacheComponents, ADR-0003,
// e o layout raiz força a renderização por requisição), então todo HTML sai com o nonce certo.
//
// O que a política permite e por quê:
//   default-src 'self'                       o resto (manifest, worker, frame) só do próprio site.
//   script-src 'self' 'nonce-…' 'strict-dynamic'
//                                            só os scripts com o nonce desta resposta e os que eles
//                                            carregam; nada de script inline sem nonce nem de outro
//                                            domínio. Em desenvolvimento, 'unsafe-eval' (o React usa
//                                            eval para montar a pilha de erros do servidor; a
//                                            documentação do Next exige; produção não tem).
//   style-src 'self' 'unsafe-inline'         o HTML do servidor traz atributos style="…" (React) e
//                                            o Next e os componentes (Radix) põem <style> sem nonce;
//                                            com um nonce aqui, o navegador ignoraria o
//                                            'unsafe-inline' e quebraria o layout. CSS não executa
//                                            script: a proteção contra XSS é o script-src.
//   img-src 'self' blob: data: <Supabase>    o logo, os ícones e as imagens do próprio site; a prévia
//                                            do logo do certificado (blob:/data:); as fotos dos alunos,
//                                            por rota do próprio app; e o logo do site público
//                                            (bucket público), que vem do Storage do Supabase (a origem de
//                                            NEXT_PUBLIC_SUPABASE_URL, a local em desenvolvimento).
//   font-src 'self'                          a Manrope vem do próprio site (next/font hospeda).
//   connect-src 'self'                       o navegador só fala com o próprio app (Server Actions, a
//                                            rota da chamada e a do formulário do site): o app não
//                                            tem cliente Supabase no navegador. Em desenvolvimento,
//                                            também ws:/wss: (o recarregamento do Next).
//   manifest-src 'self'; worker-src 'self'  o aplicativo instalado (Sprint 20a): o manifest da academia e o
//                                            public/sw.js, só do próprio site.
//   object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
//                                            sem plugin, sem <base> de fora, formulário só para o
//                                            próprio site, e ninguém põe o app num iframe.
//   upgrade-insecure-requests                só quando o Supabase é https (produção): no local tudo é
//                                            http e o navegador tentaria https://127.0.0.1.
//
// Rotas que devolvem arquivo (PDF do certificado, ZIP da exportação) não recebem a política na
// resposta (isFileRoute): ela vale para HTML, e o visualizador de PDF do navegador não precisa dela.

export const CSP_HEADER = "Content-Security-Policy";
export const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";
/** O nonce também vai num cabeçalho próprio, para algum <Script> futuro (docs do Next). */
export const NONCE_HEADER = "x-nonce";

/** Nonce novo, imprevisível, em base64 (o formato que o Next aceita). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** A origem (protocolo, host e porta) de uma URL, ou null se não for http(s). */
export function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

export type CspOptions = {
  nonce: string;
  isDev: boolean;
  /** NEXT_PUBLIC_SUPABASE_URL. */
  supabaseUrl?: string;
};

export function buildCsp({ nonce, isDev, supabaseUrl }: CspOptions): string {
  const supabase = originOf(supabaseUrl);
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    [
      "script-src",
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(isDev ? ["'unsafe-eval'"] : []),
    ],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "blob:", "data:", ...(supabase ? [supabase] : [])],
    ["font-src", "'self'"],
    ["connect-src", "'self'", ...(isDev ? ["ws:", "wss:"] : [])],
    ["manifest-src", "'self'"],
    ["worker-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  if (!isDev && supabase?.startsWith("https:")) directives.push(["upgrade-insecure-requests"]);
  return directives.map((d) => d.join(" ")).join("; ");
}

/**
 * O cabeçalho da política: a de verdade, ou só o relatório quando CSP_MODE=report-only (para
 * investigar uma violação sem bloquear; os testes E2E falham em qualquer violação nos dois modos).
 * Na produção da Vercel (VERCEL_ENV=production) o modo de relatório é ignorado: uma variável
 * esquecida não pode deixar o site sem a política (revisão de segurança da 10a, SEG-B5).
 */
export function cspHeaderName(mode: string | undefined, deployEnv?: string): string {
  if (deployEnv === "production") return CSP_HEADER;
  return mode === "report-only" ? CSP_REPORT_ONLY_HEADER : CSP_HEADER;
}

/** Rotas que devolvem arquivo (PDF ou ZIP), e não HTML. */
const FILE_ROUTES = [
  /^\/app\/[^/]+\/certificates\/[^/]+\/pdf$/,
  /^\/app\/[^/]+\/certificates\/print$/,
  /^\/app\/[^/]+\/settings\/certificate\/preview$/,
  /^\/app\/[^/]+\/settings\/export\/download$/,
  /^\/portal\/[^/]+\/certificados\/[^/]+\/pdf$/,
];

export function isFileRoute(pathname: string): boolean {
  return FILE_ROUTES.some((route) => route.test(pathname));
}
