import type { NextConfig } from "next";

import { oldAddressRedirects } from "./src/lib/http/old-address";

// Cabeçalhos de segurança aplicados a todas as rotas. A Content Security Policy (Sprint 10a) não fica
// aqui: ela tem um nonce novo a cada requisição e é montada no proxy (src/proxy.ts e
// src/lib/http/csp.ts, onde está o que ela permite e por quê).
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // ADR-0003: Cache Components desativado. Todo dado de academia é por usuário/tenant;
  // renderização dinâmica evita qualquer risco de cache compartilhado entre academias.
  cacheComponents: false,
  poweredByHeader: false,
  // Corpo das Server Actions: 3 MB (o padrão do Next é 1 MB). A importação de alunos (Sprint 10a)
  // manda a planilha de até 1 MB e, na confirmação, as até 1.000 linhas já normalizadas em JSON, que
  // passam de 1 MB com o multipart. Cada ação confere o próprio teto: a foto continua até
  // PHOTO_MAX_BYTES (900 KB), a planilha até CSV_MAX_BYTES (1 MB) e o JSON até IMPORT_JSON_MAX_CHARS.
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // PDF do certificado (Sprint 06a): o renderizador lê a Manrope estática de brand/fonts em tempo de
  // execução (process.cwd()), o que o rastreamento do Next não enxerga. As chaves são caminhos de
  // rota em picomatch (colchetes escapados); os valores, globs a partir da raiz do projeto.
  outputFileTracingIncludes: {
    "/app/\\[academySlug\\]/certificates/**": ["./brand/fonts/Manrope-*.ttf"],
    "/app/\\[academySlug\\]/settings/certificate/preview": ["./brand/fonts/Manrope-*.ttf"],
    // O mesmo PDF pelo portal do aluno e do responsável (Sprint 07a).
    "/portal/\\[academySlug\\]/certificados/**": ["./brand/fonts/Manrope-*.ttf"],
  },
  async redirects() {
    return oldAddressRedirects(process.env.NEXT_PUBLIC_SITE_URL);
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Convite do portal (Sprint 07a): o token vai na URL. O Referer leva só o domínio, nunca o
      // endereço, nem para a própria origem (o metadata `referrer` da página cobre o HTML; este
      // cabeçalho cobre a resposta inteira, inclusive redirecionamentos). Vem depois da regra geral
      // e a substitui. Não use no-referrer: com ele o navegador manda `Origin: null` no POST do
      // "Sair", e a rota recusa o pedido (fromThisSite). Vale também para as páginas abertas depois
      // do aceite, porque o Next navega no mesmo documento.
      {
        source: "/invite/portal/:path*",
        headers: [{ key: "Referrer-Policy", value: "strict-origin" }],
      },
      // Site público da academia (Sprint 07b, D-S7-7): sem cache em lugar nenhum. As páginas já
      // são dinâmicas (connection()); isto cobre também a rota do formulário e os redirecionamentos.
      { source: "/a/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
