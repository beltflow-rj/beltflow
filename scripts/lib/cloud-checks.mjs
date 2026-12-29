// Sprint 10b (P3 e P4): conferências do cloud-preflight, do smoke-cloud e do backup-cloud. Nenhuma
// função daqui devolve ou imprime o VALOR de uma variável: só o nome e se passou. Testadas em
// tests/unit/cloud-checks.test.ts.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
  "NEXT_SERVER_ACTIONS_ENCRYPTION_KEY",
];
/** Variáveis só de desenvolvimento e teste: na nuvem, nem podem existir. */
const FORBIDDEN = ["CSP_MODE", "LEAD_ALLOW_FIXED_IP"];
/** O texto do modelo (docs/CLOUD_RUNBOOK.md, seção 1) no lugar do valor: `<...>`, espaço ou reticências. */
const MODEL = /[<>\s…]|\.{3}/;
/** As chaves do Supabase têm 31 caracteres depois do começo fixo. Com menos de 20, é uma cortada. */
const isKey = (value, prefix) =>
  value.startsWith(prefix) && /^[\w-]{20,}$/.test(value.slice(prefix.length));

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

/** URL de produção da BeltFlow (CLAUDE.md). Uma URL de prévia não passa sem --preview. */
export const PRODUCTION_SITE_URL = "https://beltflowjj.com.br";

/** Todo endereço que abre a produção: o www e o que a Vercel deu ao projeto levam ao principal. */
const PRODUCTION_HOSTS = [
  "beltflowjj.com.br",
  "www.beltflowjj.com.br",
  "beltflow-wheat.vercel.app",
];

/** Só o endereço de uma URL, em minúsculas e sem porta nem caminho; undefined se não é uma URL. */
function hostOf(value) {
  try {
    return new URL(value).hostname.replace(/\.$/, "");
  } catch {
    return undefined;
  }
}

/** O ref de um projeto do Supabase: o nome dele no endereço https://<ref>.supabase.co. */
export const isProjectRef = (value) => /^[a-z0-9]{20}$/.test(value ?? "");

/**
 * O projeto ligado pelo `supabase link` (o CLI guarda o ref, que não é segredo, neste arquivo), ou
 * undefined se a pasta não está ligada a nenhum.
 */
export function linkedProjectRef() {
  try {
    const file = join("supabase", ".temp", "project-ref");
    const ref = readFileSync(file, "utf8").trim();
    return isProjectRef(ref) ? ref : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Confere as variáveis de ambiente da nuvem. Devolve [{ name, ok, why }], com `why` sem o valor.
 * Com `projectRef`, a URL do Supabase tem de ser a desse projeto (na produção, o ligado pelo
 * `supabase link`): as chaves do beltflow-dev não passam por chaves da produção. Com `siteUrl`, a
 * URL do app tem de ser exatamente essa (a de produção). Com `preview`, é o contrário: as variáveis
 * são das prévias, `projectRef` é o beltflow-dev e a URL do app não pode abrir a produção.
 * `privacyDraft` diz se a política de privacidade ainda é rascunho; só pesa com a página de vendas ligada.
 * @param {Record<string, string | undefined>} env
 * @param {{ projectRef?: string, siteUrl?: string, preview?: boolean, localSecretKeySha256?: string, privacyDraft?: boolean }} [expected]
 */
export function checkCloudEnv(env, expected = {}) {
  const localSecretKeySha256 = expected.localSecretKeySha256 ?? LOCAL_SECRET_KEY_SHA256;
  const results = [];
  const add = (name, ok, why) => results.push({ name, ok, why });

  const present = (name) => typeof env[name] === "string" && env[name].trim() !== "";
  const has = (name) => present(name) && !MODEL.test(env[name].trim());
  for (const name of REQUIRED) {
    if (!present(name)) add(name, false, "não está definida");
    else if (!has(name)) add(name, false, "ainda está com o texto do modelo");
  }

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
    if (expected.preview) {
      add(
        "URL da prévia",
        !PRODUCTION_HOSTS.includes(hostOf(value)),
        "NEXT_PUBLIC_SITE_URL é a de produção: os links dos e-mails da prévia abririam o app de verdade",
      );
    }
  }
  // A página de vendas (src/lib/sales/gate.ts): sem SALES_PAGE, desligada. O número é o de src/lib/sales/contact.ts.
  const salesOn = env.SALES_PAGE?.trim() === "on";
  if (present("SALES_PAGE"))
    add("SALES_PAGE", salesOn, 'só vale "on"; para desligar, apague a variável');
  if (salesOn || present("NEXT_PUBLIC_SALES_WHATSAPP")) {
    add(
      "NEXT_PUBLIC_SALES_WHATSAPP",
      /^55[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test((env.NEXT_PUBLIC_SALES_WHATSAPP ?? "").trim()),
      "precisa ser só dígitos, com 55 e DDD: sem isso, a página de vendas não aparece",
    );
  }
  // Nas prévias o rascunho aparece, para revisar, e os avisos podem estar desligados.
  if (salesOn && !expected.preview) {
    add(
      "política de privacidade pronta",
      expected.privacyDraft === false,
      'src/components/sales/privacy.ts ainda tem colchete ou a versão diz "rascunho": a página de vendas não aparece',
    );
    // A página promete os avisos no celular, e eles só saem com estas quatro (seção 6b do roteiro).
    const promise =
      "falta ou está errada, e a página de vendas promete os avisos no celular (seção 6b do roteiro)";
    add(
      "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
      /^B[\w-]{86}$/.test((env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim()),
      promise,
    );
    add("VAPID_PRIVATE_KEY", /^[\w-]{43}$/.test((env.VAPID_PRIVATE_KEY ?? "").trim()), promise);
    add(
      "VAPID_SUBJECT",
      /^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|https:\/\/\S+)$/.test((env.VAPID_SUBJECT ?? "").trim()),
      promise,
    );
    add("NOTICE_DISPATCH_SECRET", has("NOTICE_DISPATCH_SECRET"), promise);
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
        expected.preview ? "projeto das prévias" : "projeto ligado",
        ref === expected.projectRef,
        expected.preview
          ? "a URL do Supabase não é a do projeto informado em --preview"
          : "a URL do Supabase é de outro projeto, não do ligado pelo supabase link",
      );
    }
  }
  if (has("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")) {
    const value = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim();
    add(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      isKey(value, "sb_publishable_") && value !== LOCAL_PUBLISHABLE_KEY,
      "precisa ser a chave publicável (sb_publishable_) inteira, do projeto na nuvem, não a do local",
    );
  }
  if (has("SUPABASE_SECRET_KEY")) {
    const value = env.SUPABASE_SECRET_KEY.trim();
    add(
      "SUPABASE_SECRET_KEY",
      isKey(value, "sb_secret_") && sha256(value) !== localSecretKeySha256,
      "precisa ser a chave secreta (sb_secret_) inteira, do projeto na nuvem, não a do local",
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
  if (has("NEXT_SERVER_ACTIONS_ENCRYPTION_KEY")) {
    // O Next aceita qualquer texto no build e só acusa a chave torta na hora de usar.
    add(
      "NEXT_SERVER_ACTIONS_ENCRYPTION_KEY",
      /^[A-Za-z0-9+/]{43}=$/.test(env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY.trim()),
      "precisa ser de 32 bytes em base64 (44 caracteres, com = no fim), e não em hexadecimal",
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

/**
 * A causa que o CLI do Supabase dá quando um comando com `--output-format json` falha: ela sai em
 * JSON na saída PADRÃO, não na de erro (conferido na versão 3.7.0). Vazio se não vier.
 * @param {unknown} output
 */
export function cliErrorMessage(output) {
  const text = String(output ?? "");
  try {
    const { error } = JSON.parse(text.slice(text.indexOf("{")));
    return [error.message, error.suggestion].filter(Boolean).join(" ");
  } catch {
    return "";
  }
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

/**
 * O envio de teste do formulário do site (smoke-cloud, com --site): dados fictícios, mais o que a
 * página traz escondido (src/components/site/lead-form.tsx). `started_sig` vazio é a página sem a
 * assinatura do servidor.
 * @param {string} html
 */
export function leadProbeFields(html) {
  const inputs = html.match(/<input\b[^>]*>/g) ?? [];
  const hidden = (name) => {
    const input = inputs.find((tag) => tag.includes(` name="${name}"`)) ?? "";
    return / value="([^"]*)"/.exec(input)?.[1] ?? "";
  };
  return {
    full_name: "Teste automático da publicação",
    email: "teste@example.invalid",
    for_minor: "self",
    participant_age: "30",
    consent: "on",
    consent_version: hidden("consent_version"),
    started_at: hidden("started_at"),
    started_sig: hidden("started_sig"),
  };
}

/**
 * O que a resposta ao envio de teste quer dizer. Ele vai para um endereço que não existe, então o
 * certo é a recusa do BANCO, em JSON (404): prova o segredo, o IP confiável e a chave secreta, e
 * nada é gravado. A página 404 do Next, em HTML, não prova nada.
 * @param {number} status
 * @param {string} body
 */
export function checkLeadProbe(status, body) {
  let refused = false;
  try {
    refused = JSON.parse(body).ok === false;
  } catch {
    refused = false;
  }
  if (status === 404 && refused) return { ok: true, why: "" };
  const why =
    status === 503
      ? 'quem preencher o formulário recebe erro. Nos logs da Vercel, a frase que começa com "lead intake:" diz se falta o segredo, a chave secreta ou o IP'
      : status === 200
        ? "o servidor não reconheceu a assinatura da própria página, e um pedido de verdade se perderia calado"
        : `resposta inesperada (${status})`;
  return { ok: false, why };
}
