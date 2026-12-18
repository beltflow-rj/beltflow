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
  experimental: {
    serverActions: {
      // Foto do aluno: até 2 MB (validado na ação e no bucket) + folga do multipart.
      // O padrão do Next é 1 MB, que recusaria fotos válidas.
      bodySizeLimit: "3mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
