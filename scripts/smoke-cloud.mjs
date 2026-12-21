/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 10b (P4): conferência DEPOIS de publicar, só com leitura (GET), contra a URL de verdade.
// Não entra em conta nenhuma, não grava nada e não manda formulário.
//
//   node scripts/smoke-cloud.mjs <url-do-app> [--site <slug-de-um-site-publicado>]
//
// Confere:
//   - /login e / respondem 200, com os cabeçalhos de segurança (scripts/lib/cloud-checks.mjs:
//     CSP ativa com nonce e sem unsafe-eval, frame-ancestors, X-Frame-Options, nosniff,
//     Referrer-Policy e, em https, HSTS);
//   - o nonce muda a cada pedido (a página não está vindo de cache);
//   - /app sem sessão manda para o login (nada de academia aparece sem entrar);
//   - um site público que não existe responde 404, não 500; com --site, o site publicado responde 200
//     e sem cache (no-store);
//   - nenhuma resposta traz "Internal Server Error" nem página de erro do Next.
import { checkSecurityHeaders } from "./lib/cloud-checks.mjs";

const args = process.argv.slice(2);
const base = args.find((a) => /^https?:\/\//.test(a))?.replace(/\/$/, "");
const siteIndex = args.indexOf("--site");
const site = siteIndex >= 0 ? args[siteIndex + 1] : undefined;
if (!base) {
  console.error("Informe a URL do app: node scripts/smoke-cloud.mjs https://<app>");
  process.exit(2);
}
const https = base.startsWith("https://");

let problems = 0;
const report = (ok, what) => {
  console.log(`${ok ? "ok    " : "FALHOU"} ${what}`);
  if (!ok) problems += 1;
};

async function get(pathname) {
  let res;
  try {
    res = await fetch(`${base}${pathname}`, { redirect: "manual" });
  } catch {
    console.error(`FALHOU ${base}${pathname} não respondeu (o app está no ar? a URL está certa?)`);
    process.exit(1);
  }
  const headers = Object.fromEntries(res.headers.entries());
  const body = res.status >= 300 && res.status < 400 ? "" : await res.text();
  return { status: res.status, headers, body };
}

// Inclui a página de erro do próprio app (src/app/error.tsx mostra o "Código do erro"), que pode
// sair com 200 depois do streaming (revisão de segurança da 10b, B2).
const ERROR_PAGE =
  /Internal Server Error|Application error: a server-side exception|Código do erro/i;

for (const pathname of ["/login", "/"]) {
  const res = await get(pathname);
  report(res.status === 200, `${pathname} responde 200 (recebeu ${res.status})`);
  report(!ERROR_PAGE.test(res.body), `${pathname} sem página de erro`);
  for (const { name, ok } of checkSecurityHeaders(res.headers, { https })) {
    report(ok, `${pathname}: ${name}`);
  }
}

// O nonce muda a cada pedido: a página é montada na hora, com a CSP nova.
const nonceOf = (headers) => /'nonce-([^']+)'/.exec(headers["content-security-policy"] ?? "")?.[1];
const [first, second] = [await get("/login"), await get("/login")];
report(
  Boolean(nonceOf(first.headers)) && nonceOf(first.headers) !== nonceOf(second.headers),
  "o nonce da CSP muda a cada pedido",
);

// /app sem sessão vai para o login.
const app = await get("/app");
report(
  [302, 303, 307, 308].includes(app.status) && (app.headers.location ?? "").includes("/login"),
  `/app sem sessão manda para o login (recebeu ${app.status})`,
);

// Site público: o que não existe é 404 (não 500); o publicado, 200 e no-store.
const missing = await get("/a/nao-existe-smoke-10b");
report(missing.status === 404, `site inexistente responde 404 (recebeu ${missing.status})`);
report(!ERROR_PAGE.test(missing.body), "site inexistente sem página de erro");
if (site) {
  const published = await get(`/a/${encodeURIComponent(site)}`);
  report(published.status === 200, `site ${site} responde 200 (recebeu ${published.status})`);
  report(
    /no-store/.test(published.headers["cache-control"] ?? ""),
    `site ${site} sem cache (no-store)`,
  );
  report(!ERROR_PAGE.test(published.body), `site ${site} sem página de erro`);
  for (const { name, ok } of checkSecurityHeaders(published.headers, { https })) {
    report(ok, `site ${site}: ${name}`);
  }
}

console.log(`\n${problems === 0 ? "Produção conferida." : `${problems} problema(s).`}`);
if (problems > 0) process.exitCode = 1;
