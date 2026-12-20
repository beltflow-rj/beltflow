import type { NextConfig } from "next";

// Cabeçalhos de segurança aplicados a todas as rotas.
// CSP completa fica para a sprint de endurecimento (ver docs/SECURITY.md).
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
  // Corpo das Server Actions no padrão do Next (1 MB). A foto chega já reduzida pelo navegador
  // e a ação aceita até PHOTO_MAX_BYTES (900 KB), abaixo desse limite com folga para o multipart.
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
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Convite do portal (Sprint 07a): o token vai na URL. Sem Referer nenhum, nem para a própria
      // origem (o metadata `referrer` da página cobre o HTML; este cabeçalho cobre a resposta
      // inteira, inclusive redirecionamentos). Vem depois da regra geral e a substitui.
      {
        source: "/invite/portal/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      // Site público da academia (Sprint 07b, D-S7-7): sem cache em lugar nenhum. As páginas já
      // são dinâmicas (connection()); isto cobre também a rota do formulário e os redirecionamentos.
      { source: "/a/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
