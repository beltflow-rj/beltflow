// Sprint 10b (P3 e P4): conferências puras do cloud-preflight e do smoke-cloud. Nenhuma função daqui
// devolve ou imprime o VALOR de uma variável: só o nome e se passou. Testadas em
// tests/unit/cloud-checks.test.ts.

import { createHash } from "node:crypto";

/**
 * SHA-256 da chave secreta padrão do Supabase LOCAL, que nunca vale na nuvem. Só o hash fica no
 * repositório: a proteção do GitHub barra qualquer chave secreta escrita por extenso.
 */
export const LOCAL_SECRET_KEY_SHA256 =
  "c85debb55f2f204d868cc1552c42faa143b4c675f61363ab040dd50b5b5304cd";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
/** Chave publicável padrão do Supabase LOCAL. */
export const LOCAL_PUBLISHABLE_KEY = "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";

const REQUIRED = [
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "LEAD_IP_HMAC_SECRET",
];
/** Variáveis só de desenvolvimento e teste: na nuvem, nem podem existir. */
const FORBIDDEN = ["CSP_MODE", "LEAD_ALLOW_FIXED_IP"];

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

/** URL de produção da BeltFlow na Vercel (CLAUDE.md). Uma URL de prévia não passa sem --preview. */
export const PRODUCTION_SITE_URL = "https://beltflow-theta.vercel.app";

/**
 * Confere as variáveis de ambiente da nuvem. Devolve [{ name, ok, why }], com `why` sem o valor.
 * Com `projectRef` (o projeto ligado pelo `supabase link`), a URL do Supabase tem de ser a dele: as
 * chaves de outro projeto (ex.: o beltflow-dev) não passam por chaves da produção. Com `siteUrl`, a
 * URL do app tem de ser exatamente essa (a de produção, por padrão no preflight).
 * @param {Record<string, string | undefined>} env
 * @param {{ projectRef?: string, siteUrl?: string, localSecretKeySha256?: string }} [expected]
 */
export function checkCloudEnv(env, expected = {}) {
  const localSecretKeySha256 = expected.localSecretKeySha256 ?? LOCAL_SECRET_KEY_SHA256;
  const results = [];
  const add = (name, ok, why) => results.push({ name, ok, why });

  for (const name of REQUIRED) {
    const present = typeof env[name] === "string" && env[name].trim() !== "";
    if (!present) add(name, false, "não está definida");
  }
  const has = (name) => typeof env[name] === "string" && env[name].trim() !== "";

  if (has("NEXT_PUBLIC_SITE_URL")) {
    const value = env.NEXT_PUBLIC_SITE_URL.trim();
    add(
      "NEXT_PUBLIC_SITE_URL",
      isHttpsUrl(value) && !value.endsWith("/"),
      "precisa ser https, fora do localhost e sem a barra no fim",
    );
    if (expected.siteUrl) {
      add(
        "URL de produção",
        value === expected.siteUrl,
        "NEXT_PUBLIC_SITE_URL não é a URL de produção (para uma prévia, use --preview)",
      );
    }
  }
  if (has("NEXT_PUBLIC_SUPABASE_URL")) {
    let ok = false;
    try {
      const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL.trim());
      ok = url.protocol === "https:" && /^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname);
    } catch {
      ok = false;
    }
    add(
      "NEXT_PUBLIC_SUPABASE_URL",
      ok,
      "precisa ser https://<ref>.supabase.co do projeto na nuvem",
    );
    if (ok && expected.projectRef) {
      const ref = new URL(env.NEXT_PUBLIC_SUPABASE_URL.trim()).hostname.split(".")[0];
      add(
        "projeto ligado",
        ref === expected.projectRef,
        "a URL do Supabase é de outro projeto, não do ligado pelo supabase link",
      );
    }
  }
  if (has("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")) {
    const value = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim();
    add(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      value.startsWith("sb_publishable_") && value !== LOCAL_PUBLISHABLE_KEY,
      "precisa ser a chave publicável (sb_publishable_) do projeto na nuvem, não a do local",
    );
  }
  if (has("SUPABASE_SECRET_KEY")) {
    const value = env.SUPABASE_SECRET_KEY.trim();
    add(
      "SUPABASE_SECRET_KEY",
      value.startsWith("sb_secret_") && sha256(value) !== localSecretKeySha256,
      "precisa ser a chave secreta (sb_secret_) do projeto na nuvem, não a do local",
    );
  }
  if (has("LEAD_IP_HMAC_SECRET")) {
    const value = env.LEAD_IP_HMAC_SECRET;
    add(
      "LEAD_IP_HMAC_SECRET",
      value.length >= 32 && new Set(value).size >= 10,
      "precisa de pelo menos 32 caracteres aleatórios",
    );
  }
  if (has("SUPABASE_SECRET_KEY") && has("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")) {
    add(
      "chaves diferentes",
      env.SUPABASE_SECRET_KEY.trim() !== env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim(),
      "a chave secreta não pode ser igual à publicável",
    );
  }
  for (const name of FORBIDDEN) {
    if (name in env && env[name] !== undefined) {
      add(name, false, "é só de desenvolvimento e teste: não pode existir na nuvem");
    }
  }
  for (const name of Object.keys(env)) {
    if (name.startsWith("NEXT_PUBLIC_") && /SECRET|SERVICE_ROLE|HMAC/i.test(name)) {
      add(name, false, "segredo com prefixo NEXT_PUBLIC_ iria para o navegador");
    }
  }
  return results;
}

/**
 * Compara as migrations do repositório com as do banco (saída JSON de `supabase migration list`).
 * @param {{ migrations: { local?: string, remote?: string }[] }} listed
 * @param {string[]} repoVersions versões dos arquivos em supabase/migrations
 */
export function checkMigrations(listed, repoVersions) {
  const remote = new Set(
    (listed.migrations ?? []).map((m) => (m.remote ?? "").trim()).filter(Boolean),
  );
  const repo = new Set(repoVersions);
  const missing = [...repo].filter((v) => !remote.has(v)).sort();
  const unknown = [...remote].filter((v) => !repo.has(v)).sort();
  return { ok: missing.length === 0 && unknown.length === 0, missing, unknown };
}

/**
 * Lê a saída de `supabase migration list`: o JSON (quando a saída não é um terminal) ou a tabela
 * (colunas Local | Remote | Time). Devolve { migrations: [{ local, remote }] }.
 * @param {string} output
 */
export function parseMigrationList(output) {
  const start = output.indexOf("{");
  if (start >= 0) {
    try {
      const parsed = JSON.parse(output.slice(start));
      if (Array.isArray(parsed.migrations)) return parsed;
    } catch {
      // segue para a tabela
    }
  }
  // Tabela: as colunas são achadas pelo cabeçalho (Local e Remote), nunca pela posição, para uma
  // barra no começo da linha não trocar uma coluna pela outra (revisão de segurança da 10b, B1).
  const rows = output
    .split(/\r?\n/)
    .filter((line) => line.includes("|"))
    .map((line) => line.split("|").map((cell) => cell.replace(/`/g, "").trim()));
  const header = rows.find((cells) => cells.some((c) => /^remote$/i.test(c)));
  const localAt = header ? header.findIndex((c) => /^local$/i.test(c)) : -1;
  const remoteAt = header ? header.findIndex((c) => /^remote$/i.test(c)) : -1;
  if (localAt < 0 || remoteAt < 0) throw new Error("Lista de migrations ilegível.");
  const migrations = [];
  for (const cells of rows) {
    const local = cells[localAt] ?? "";
    const remote = cells[remoteAt] ?? "";
    if (/^\d{14}$/.test(local) || /^\d{14}$/.test(remote)) migrations.push({ local, remote });
  }
  if (migrations.length === 0) throw new Error("Lista de migrations ilegível.");
  return { migrations };
}

/** Versão (os 14 dígitos) de cada arquivo de migration. */
export function migrationVersions(fileNames) {
  return fileNames
    .map((name) => /^(\d{14})_.+\.sql$/.exec(name)?.[1])
    .filter(Boolean)
    .sort();
}

/**
 * Confere os cabeçalhos de segurança de uma resposta do app (smoke-cloud). `headers` com os nomes
 * em minúsculas. Em produção (https), exige também o HSTS.
 * @param {Record<string, string>} headers
 * @param {{ https: boolean }} opts
 */
export function checkSecurityHeaders(headers, { https }) {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const csp = h["content-security-policy"] ?? "";
  const results = [
    {
      name: "CSP ativa (não só relatório)",
      ok: csp !== "" && !("content-security-policy-report-only" in h),
    },
    {
      name: "CSP com nonce no script-src",
      ok: /script-src[^;]*'nonce-[A-Za-z0-9+/=_-]+'/.test(csp),
    },
    { name: "CSP sem unsafe-eval", ok: csp !== "" && !csp.includes("'unsafe-eval'") },
    { name: "CSP com frame-ancestors 'none'", ok: /frame-ancestors 'none'/.test(csp) },
    { name: "X-Frame-Options DENY", ok: h["x-frame-options"] === "DENY" },
    { name: "X-Content-Type-Options nosniff", ok: h["x-content-type-options"] === "nosniff" },
    { name: "Referrer-Policy", ok: Boolean(h["referrer-policy"]) },
  ];
  if (https) {
    results.push({
      name: "Strict-Transport-Security",
      ok: /max-age=\d{7,}/.test(h["strict-transport-security"] ?? ""),
    });
  }
  return results;
}
